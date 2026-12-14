
import { assert } from '../core/assert';

export interface LoopHead {
  readonly source: string;
  readonly item: string;
  readonly index: string | undefined;
}

export type LoopSource = { readonly kind: 'list'; readonly path: string } | { readonly kind: 'values'; readonly path: string };

const MAP_HEAD = /^([\s\S]+?)\s*\??\.\s*map\(\s*(?:\(\s*([A-Za-z_$][\w$]*)\s*(?:,\s*([A-Za-z_$][\w$]*)\s*)?\)|([A-Za-z_$][\w$]*))\s*=>\s*\(?$/;
const VALUE_PATH = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*|\[\d+\]|\["(?:[^"\\]|\\.)*"\])*$/;
const KEEPS_ELEMENT = new Set(['filter', 'slice', 'sort', 'toSorted', 'reverse', 'toReversed', 'concat']);
const EMPTY_FALLBACK = /\s*(?:\?\?|\|\|)\s*\[\s*\]$/;
const OBJECT_VALUES = /^Object\.values\(([\s\S]*)\)$/;

export function parseLoopHead(head: string): LoopHead | undefined {
  const text = head.trim();
  const match = MAP_HEAD.exec(text);
  const source = match?.[1]?.trim();
  const item = match?.[2] ?? match?.[4];
  if (source === undefined || source === '' || item === undefined) {
    return undefined;
  }
  assert(text.includes(item), 'A loop item is named in its head');
  return { source, item, index: match?.[3] };
}

export function loopSourcePath(source: string): LoopSource | undefined {
  let text = peelAll(source.trim());
  let kind: LoopSource['kind'] = 'list';
  const values = OBJECT_VALUES.exec(text);
  if (values?.[1] !== undefined) {
    kind = 'values';
    text = peelAll(values[1].trim());
  }
  const path = text.replace(/\?\.(?=\[)/g, '').replace(/\?\./g, '.');
  if (!VALUE_PATH.test(path)) {
    return undefined;
  }
  assert(path.length <= source.length, 'A loop source path is part of its source');
  return { kind, path };
}

function peelAll(source: string): string {
  let text = source;
  for (let peeled = peelStep(text); peeled !== undefined && peeled.length < text.length; peeled = peelStep(text)) {
    text = peeled;
  }
  return text;
}

function peelStep(text: string): string | undefined {
  const fallback = text.replace(EMPTY_FALLBACK, '');
  if (fallback !== text) {
    return fallback.trim();
  }
  if (!text.endsWith(')')) {
    return undefined;
  }
  const open = matchingOpen(text, text.length - 1);
  if (open === undefined) {
    return undefined;
  }
  if (open === 0) {
    return text.slice(1, -1).trim();
  }
  const call = /\??\.\s*([A-Za-z_$][\w$]*)\s*$/.exec(text.slice(0, open));
  const method = call?.[1];
  if (call === null || method === undefined) {
    return undefined;
  }
  return KEEPS_ELEMENT.has(method) ? text.slice(0, open - call[0].length).trim() : undefined;
}

function matchingOpen(text: string, close: number): number | undefined {
  assert(close < text.length, 'A closing bracket is inside its text');
  let depth = 0;
  let quote: string | undefined = undefined;
  for (let i = close; i >= 0; i--) {
    const character = text.charAt(i);
    if (quote !== undefined) {
      if (character === quote && text.charAt(i - 1) !== '\\') {
        quote = undefined;
      }
      continue;
    }
    if (character === '"' || character === "'" || character === '`') {
      quote = character;
    } else if (character === ')' || character === ']' || character === '}') {
      depth += 1;
    } else if (character === '(' || character === '[' || character === '{') {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }
  }
  return undefined;
}
