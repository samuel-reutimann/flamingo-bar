import * as path from 'node:path';
import { assert } from '../../shared/core/assert';

export interface FlowText {
  readonly rel: string;
  readonly text: string;
}

const IMPORT = /^\s*import\b[^;'"]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]/gm;
const CODE_EXTENSIONS = new Set(['js', 'mjs', 'cjs', 'ts', 'mts', 'cts', 'tsx', 'jsx', 'astro', 'vue', 'svelte', 'mdx']);
const EXTENSIONS = ['', '.ts', '.js', '.mjs', '.cjs', '.tsx', '.jsx', '.mts', '.cts', '.astro', '.vue', '.svelte', '.mdx', '/index.ts', '/index.js'];

export function linkedSites(
  texts: readonly FlowText[],
  from: readonly string[],
  to: readonly string[],
): { readonly from: string; readonly to: string } | undefined {
  if (from.length === 0 || to.length === 0) {
    return undefined;
  }
  const graph = importGraph(texts);
  const importers = importersOf(graph);
  const everything = [...graph].filter(([, targets]) => targets === 'everything').map(([rel]) => rel);
  const unknown = reachers(everything, importers);
  const sources = reachers(from, importers);
  const targets = reachers(to, importers);
  for (const text of texts) {
    if (unknown.has(text.rel)) {
      return { from: from[0] ?? '', to: to[0] ?? '' };
    }
    const source = sources.get(text.rel);
    const target = targets.get(text.rel);
    if (source !== undefined) {
      if (target !== undefined) {
        return { from: source, to: target };
      }
    }
  }
  return undefined;
}

type ImportGraph = ReadonlyMap<string, readonly string[] | 'everything'>;

function importGraph(texts: readonly FlowText[]): ImportGraph {
  const files = new Set(texts.map((text) => text.rel));
  const graph = new Map<string, readonly string[] | 'everything'>();
  for (const text of texts) {
    const targets: string[] = [];
    let unresolved = false;
    IMPORT.lastIndex = 0;
    for (let match = IMPORT.exec(text.text); match !== null; match = IMPORT.exec(text.text)) {
      const specifier = match[1] ?? match[2] ?? match[3] ?? '';
      const resolved = resolveImport(text.rel, specifier, files);
      if (resolved === 'package') {
        continue;
      }
      if (resolved === undefined) {
        unresolved = true;
      } else {
        targets.push(resolved);
      }
    }
    graph.set(text.rel, unresolved ? 'everything' : targets);
  }
  return graph;
}

function resolveImport(from: string, specifier: string, files: ReadonlySet<string>): string | 'package' | undefined {
  let base: string;
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    base = path.posix.join(path.posix.dirname(from), specifier);
  } else if (specifier.startsWith('@/') || specifier.startsWith('~/')) {
    base = `src/${specifier.slice(2)}`;
  } else if (specifier.startsWith('/')) {
    base = specifier.slice(1);
  } else {
    return 'package';
  }
  if (/\?(?:url|raw|inline)\b/.test(base)) {
    return 'package';
  }
  const clean = base.replace(/\?.*$/, '');
  for (const extension of EXTENSIONS) {
    if (files.has(clean + extension)) {
      return clean + extension;
    }
  }
  const extension = /\.([A-Za-z0-9]+)$/.exec(path.posix.basename(clean))?.[1]?.toLowerCase();
  if (extension !== undefined && !CODE_EXTENSIONS.has(extension)) {
    return 'package';
  }
  return undefined;
}

function importersOf(graph: ImportGraph): ReadonlyMap<string, readonly string[]> {
  const importers = new Map<string, string[]>();
  for (const [rel, targets] of graph) {
    for (const target of targets === 'everything' ? [] : targets) {
      const known = importers.get(target);
      if (known === undefined) {
        importers.set(target, [rel]);
      } else {
        known.push(rel);
      }
    }
  }
  return importers;
}

function reachers(sites: readonly string[], importers: ReadonlyMap<string, readonly string[]>): ReadonlyMap<string, string> {
  const found = new Map<string, string>(sites.map((site) => [site, site]));
  const queue = [...found.keys()];
  for (let index = 0; index < queue.length; index += 1) {
    const next = queue[index];
    assert(next !== undefined, 'reachers: a queued file exists');
    const site = found.get(next);
    assert(site !== undefined, 'reachers: a queued file leads to a site');
    for (const importer of importers.get(next) ?? []) {
      if (!found.has(importer)) {
        found.set(importer, site);
        queue.push(importer);
      }
    }
  }
  assert(found.size === queue.length, 'reachers: a walk visits each file once');
  return found;
}
