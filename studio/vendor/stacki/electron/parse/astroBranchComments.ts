
import { assert } from '../../shared/core/assert';
import { VOID_ELEMENTS, RAW_ELEMENTS, makeId } from './astroAttrs';
import { findMatchingParen } from './astroLexical';
import { findMatchingClose, findMatchingFragmentClose } from './astroScan';
import { scanTag } from './astroTag';
import type { ParserNode } from './astroParserTypes';

export interface BranchSource {
  readonly lead: readonly ParserNode[];
  readonly core: string;
  readonly coreAt: number;
  readonly trail: readonly ParserNode[];
}

interface CommentRun {
  readonly comments: readonly ParserNode[];
  readonly end: number;
}

function readComments(text: string, from: number, to: number, base: number | undefined): CommentRun {
  const comments: ParserNode[] = [];
  let position = from;
  while (position < to) {
    if (/\s/.test(text.charAt(position))) {
      position++;
      continue;
    }
    const opening = text.slice(position, position + 2);
    let valueEnd: number;
    let end: number;
    if (opening === '/*') {
      valueEnd = text.indexOf('*/', position + 2);
      if (valueEnd === -1 || valueEnd + 2 > to) {
        break;
      }
      end = valueEnd + 2;
    } else if (opening === '//') {
      const newline = text.slice(0, to).indexOf('\n', position + 2);
      end = newline === -1 ? to : newline;
      valueEnd = text.charAt(end - 1) === '\r' ? end - 1 : end;
      end = valueEnd;
    } else {
      break;
    }
    const node: ParserNode = { id: makeId(), kind: 'comment', value: text.slice(position + 2, valueEnd), script: opening === '/*' ? 'block' : 'line' };
    comments.push(base === undefined ? node : { ...node, start: base + position, end: base + end });
    assert(end > position, 'A comment moves the read forward');
    position = end;
  }
  return { comments, end: position };
}

function markupItemEnd(text: string, position: number): number | undefined {
  if (text.startsWith('<!--', position)) {
    const close = text.indexOf('-->', position + 4);
    return close === -1 ? undefined : close + 3;
  }
  if (text.startsWith('<>', position)) {
    const close = findMatchingFragmentClose(text, position + 2);
    return close === -1 ? undefined : close + 3;
  }
  const tag = scanTag(text, position);
  if (!tag) {
    return undefined;
  }
  if (tag.selfClose === '/' || VOID_ELEMENTS.has(tag.name)) {
    return tag.end;
  }
  const close = RAW_ELEMENTS.has(tag.name) ? text.indexOf(`</${tag.name}`, tag.end) : findMatchingClose(text, tag.end, tag.name);
  if (close === -1) {
    return undefined;
  }
  const end = text.indexOf('>', close);
  return end === -1 ? undefined : end + 1;
}

function markupRunEnd(text: string): number | undefined {
  let end: number | undefined;
  let position = 0;
  while (text.charAt(position) === '<') {
    const next = markupItemEnd(text, position);
    if (next === undefined) {
      return undefined;
    }
    assert(next > position, 'Markup moves the read forward');
    end = next;
    position = next;
    while (/\s/.test(text.charAt(position))) {
      position++;
    }
  }
  return end;
}

export function splitBranchComments(raw: string, base: number | undefined): BranchSource {
  const lead: ParserNode[] = [];
  let trail: readonly ParserNode[] = [];
  let from = 0;
  let to = raw.length;
  for (let pass = 0; pass <= raw.length; pass++) {
    const before = readComments(raw, from, to, base);
    lead.push(...before.comments);
    from = before.end;
    to = from + raw.slice(from, to).trimEnd().length;
    if (raw.charAt(from) === '(') {
      const close = findMatchingParen(raw.slice(0, to), from);
      const after = close === -1 ? undefined : readComments(raw, close + 1, to, base);
      if (after !== undefined && after.end === to) {
        trail = [...after.comments, ...trail];
        from += 1;
        to = close;
        continue;
      }
    } else if (raw.charAt(from) === '<') {
      const end = markupRunEnd(raw.slice(from, to));
      if (end !== undefined) {
        const after = readComments(raw, from + end, to, base);
        if (after.end === to) {
          trail = [...after.comments, ...trail];
          to = from + end;
        }
      }
    }
    break;
  }
  return { lead, core: raw.slice(from, to).trimEnd(), coreAt: from, trail };
}

export function hasTrailingComment(markup: string): boolean {
  return splitBranchComments(markup, undefined).trail.length > 0;
}
