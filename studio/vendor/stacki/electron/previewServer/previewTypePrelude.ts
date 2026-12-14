
import * as path from 'node:path';
import { assert } from '../../shared/core/assert';

export interface PreludeFiles {
  readonly read: (file: string) => string | undefined;
}

export interface PathAliases {
  readonly patterns: ReadonlyMap<string, readonly string[]>;
  readonly baseDirectory: string;
}

const TYPE_FILE_SUFFIXES = ['', '.ts', '.d.ts', '.tsx', '.astro', '.css', '.scss', '.json', '/index.ts', '/index.d.ts', '/index.js'] as const;
const IMPORT_SPECIFIER = /(?:^|[\s;}])(?:import|export)\s+(?:type\s+)?(?:[\w*\s{},$]*?)\s*from\s*['"]([^'"\n]+)['"]/g;

export function readPathAliases(root: string, files: PreludeFiles): PathAliases | undefined {
  const text = files.read(path.join(root, 'tsconfig.json'));
  if (text === undefined) {
    return undefined;
  }
  const json = stripJSONComments(text);
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null || !('compilerOptions' in parsed)) {
    return undefined;
  }
  const options = parsed.compilerOptions;
  if (typeof options !== 'object' || options === null) {
    return undefined;
  }
  const baseUrl = 'baseUrl' in options && typeof options.baseUrl === 'string' ? options.baseUrl : '.';
  const paths = 'paths' in options && typeof options.paths === 'object' && options.paths !== null ? options.paths : undefined;
  if (paths === undefined) {
    return undefined;
  }
  const patterns = new Map<string, readonly string[]>();
  for (const [pattern, targets] of Object.entries(paths)) {
    if (Array.isArray(targets)) {
      const list: readonly unknown[] = targets;
      patterns.set(
        pattern,
        list.filter((target): target is string => typeof target === 'string'),
      );
    }
  }
  return { patterns, baseDirectory: path.resolve(root, baseUrl) };
}

function stripJSONComments(text: string): string {
  return text.replace(/("(?:\\.|[^"\\])*")|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (match, quoted: string | undefined) => quoted ?? '').replace(/,(\s*[}\]])/g, '$1');
}

export function resolveTypeFile(specifier: string, fromFile: string, aliases: PathAliases | undefined, files: PreludeFiles): string | undefined {
  return resolveImportFile(specifier, fromFile, aliases, files, /\.(ts|tsx|mts)$/);
}

export function resolveImportFile(
  specifier: string,
  fromFile: string,
  aliases: PathAliases | undefined,
  files: PreludeFiles,
  accept: RegExp,
): string | undefined {
  const bases: string[] = [];
  if (specifier.startsWith('.')) {
    bases.push(path.resolve(path.dirname(fromFile), specifier));
  } else if (aliases !== undefined) {
    for (const [pattern, targets] of aliases.patterns) {
      const star = pattern.indexOf('*');
      const matched = star < 0 ? specifier === pattern : specifier.startsWith(pattern.slice(0, star)) && specifier.endsWith(pattern.slice(star + 1));
      if (!matched) {
        continue;
      }
      const middle = star < 0 ? '' : specifier.slice(star, specifier.length - (pattern.length - star - 1));
      for (const target of targets) {
        bases.push(path.resolve(aliases.baseDirectory, target.split('*').join(middle)));
      }
    }
  }
  for (const base of bases) {
    const stem = base.replace(/\.(js|mjs)$/, '');
    for (const suffix of TYPE_FILE_SUFFIXES) {
      const candidate = path.normalize(stem + suffix);
      if (accept.test(candidate) && files.read(candidate) !== undefined) {
        return candidate;
      }
    }
  }
  return undefined;
}

export function previewTypePrelude(componentFile: string, source: string, aliases: PathAliases | undefined, files: PreludeFiles): string {
  assert(path.isAbsolute(componentFile), 'The prelude is read from an absolute component path');
  const frontmatter = /^---\s*\n([\s\S]*?)\n---/.exec(source)?.[1] ?? '';
  const seen = new Set<string>();
  const texts: string[] = [];
  const pending: { readonly file: string; readonly specifier: string }[] = [];
  for (const specifier of specifiersOf(frontmatter)) {
    pending.push({ file: componentFile, specifier });
  }
  for (let at = 0; at < pending.length; at += 1) {
    const entry = pending[at];
    assert(entry !== undefined, 'The prelude walk stays inside its queue');
    const resolved = resolveTypeFile(entry.specifier, entry.file, aliases, files);
    if (resolved === undefined || seen.has(resolved)) {
      continue;
    }
    const text = files.read(resolved);
    if (text === undefined) {
      continue;
    }
    seen.add(resolved);
    texts.push(text);
    for (const specifier of specifiersOf(text)) {
      pending.push({ file: resolved, specifier });
    }
  }
  return texts.join('\n');
}

function specifiersOf(text: string): readonly string[] {
  const found: string[] = [];
  for (const match of text.matchAll(IMPORT_SPECIFIER)) {
    const specifier = match[1];
    if (specifier !== undefined) {
      found.push(specifier);
    }
  }
  return found;
}
