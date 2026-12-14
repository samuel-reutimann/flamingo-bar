
import { assert } from '../../shared/core/assert';
import fs from 'node:fs';
import path from 'node:path';
import { identifierMentionSource } from '../../shared/page/identifierMention';

const SOURCE = /\.(ts|tsx|js|jsx|mjs|mts)$/;
const SKIPPED = new Set(['node_modules', 'dist', '.astro', '.git', '.stacki', 'public']);

export function sanityStructureOrder(projectRoot: string, types: readonly string[]): string[] {
  const order: string[] = [];
  for (const file of structureFiles(projectRoot)) {
    let text: string;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const name of sidebarNames(text, types)) {
      if (!order.includes(name)) {
        order.push(name);
      }
    }
  }
  return order;
}

const TOKEN = /["'`]([A-Za-z_][\w.-]*)["'`]|\b([A-Za-z_]\w*)\(\)/g;

function sidebarNames(text: string, types: readonly string[]): string[] {
  let best: string[] = [];
  for (const list of itemsLists(text)) {
    const names = namesIn(text, list).filter((name) => types.includes(name));
    if (new Set(names).size > new Set(best).size) {
      best = names;
    }
  }
  return best;
}

function namesIn(text: string, list: string): string[] {
  const out: string[] = [];
  for (const match of list.matchAll(TOKEN)) {
    const quoted = match[1];
    const helper = match[2];
    if (quoted !== undefined) {
      out.push(quoted);
    } else if (helper !== undefined) {
      out.push(...helperNames(text, helper));
    }
  }
  return out;
}


function itemsLists(text: string): string[] {
  const lists: string[] = [];
  let from = 0;
  for (let start = text.indexOf('.items([', from); start !== -1; start = text.indexOf('.items([', from)) {
    const list = bracketed(text, start);
    if (list !== undefined) {
      lists.push(list);
    }
    from = start + 1;
  }
  return lists;
}

function bracketed(text: string, start: number): string | undefined {
  let depth = 0;
  for (let index = start + '.items('.length; index < text.length; index++) {
    const char = text.charAt(index);
    if (char === '[') {
      depth += 1;
    } else if (char === ']') {
      depth -= 1;
      if (depth === 0) {
        return text.slice(start, index);
      }
    }
  }
  return undefined;
}

function helperNames(text: string, helper: string): string[] {
  const definition = new RegExp(`^([ \\t]*)(?:export\\s+)?(?:const|let|function)\\s+${identifierMentionSource(helper)}`, 'm').exec(text);
  if (!definition) {
    return [];
  }
  const indent = definition[1] ?? '';
  const start = definition.index;
  const rest = text.slice(start + definition[0].length);
  const next = new RegExp(`\\n${indent}(?=\\S)`).exec(rest);
  const body = next ? rest.slice(0, next.index) : rest;
  return [...body.matchAll(TOKEN)].flatMap((match) => (match[1] === undefined ? [] : [match[1]]));
}

export function inStructureOrder(names: readonly string[], order: readonly string[]): string[] {
  const place = (name: string) => {
    const index = order.indexOf(name);
    return index === -1 ? order.length : index;
  };
  return [...names].sort((left, right) => place(left) - place(right));
}

function structureFiles(projectRoot: string): string[] {
  return projectSourceFiles(projectRoot, (text) => /from\s+["']sanity\/structure["']/.test(text));
}

export function projectSourceFiles(projectRoot: string, test: (text: string) => boolean): string[] {
  const out: string[] = [];
  const queue: string[] = [projectRoot];
  for (let at = 0; at < queue.length; at++) {
    const directory = queue[at];
    assert(directory !== undefined, 'A queued folder is in bounds');
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(directory, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!SKIPPED.has(entry.name)) {
          queue.push(full);
        }
      } else if (entry.isFile() && SOURCE.test(entry.name)) {
        if (passes(full, test)) {
          out.push(full);
        }
      }
    }
  }
  return out;
}

function passes(file: string, test: (text: string) => boolean): boolean {
  try {
    return test(fs.readFileSync(file, 'utf8'));
  } catch {
    return false;
  }
}
