
import { assert } from '../../../../shared/core/assert';
import type { HostNode } from './host';

export function templateRootNode(code: string): HostNode | undefined {
  let index = afterFrontmatter(code);
  while (index <= code.length) {
    index = afterWhitespace(code, index);
    const next = afterLeadingBlock(code, index);
    if (next === undefined) {
      return undefined;
    }
    if (next === index) {
      return rootTag(code, index);
    }
    assert(next > index, 'templateRootNode: a skipped block moves forward');
    index = next;
  }
  return undefined;
}

function afterFrontmatter(text: string): number {
  const start = afterWhitespace(text, 0);
  if (!text.startsWith('---', start)) {
    return 0;
  }
  const end = text.indexOf('\n---', start + 3);
  return end === -1 ? text.length : end + '\n---'.length;
}

function afterWhitespace(text: string, index: number): number {
  let at = index;
  while (at < text.length && /\s/.test(text.charAt(at))) {
    at += 1;
  }
  return at;
}

function afterLeadingBlock(text: string, index: number): number | undefined {
  if (text.startsWith('<!--', index)) {
    const end = text.indexOf('-->', index + 4);
    return end === -1 ? undefined : end + 3;
  }
  for (const name of ['style', 'script']) {
    const opening = text.slice(index, index + name.length + 2).toLowerCase();
    if (opening === `<${name}>` || opening === `<${name} ` || opening === `<${name}\n`) {
      const closing = new RegExp(`</${name}>`, 'gi');
      closing.lastIndex = index;
      const end = closing.exec(text)?.index;
      return end === undefined ? undefined : end + name.length + 3;
    }
  }
  return index;
}

function rootTag(text: string, index: number): HostNode | undefined {
  const name = matchAt(/<([a-z][a-z0-9-]*)(?=[\s/>])/y, text, index)?.[1];
  if (name === undefined || name === 'slot') {
    return undefined;
  }
  const props: Record<string, { readonly type: string; readonly value?: string }> = {};
  let at = index + 1 + name.length;
  while (at < text.length) {
    at = afterWhitespace(text, at);
    if (at >= text.length) {
      return undefined;
    }
    if (text.startsWith('>', at) || text.startsWith('/>', at)) {
      return { id: 'template-root', kind: 'element', name, props };
    }
    if (text.charAt(at) === '{') {
      const end = afterBraces(text, at);
      if (end === undefined) {
        return undefined;
      }
      at = end;
    } else {
      const attribute = matchAt(/[^\s=>/{"']+/y, text, at)?.[0];
      if (attribute === undefined) {
        return undefined;
      }
      at += attribute.length;
      const value = attributeValue(text, afterWhitespace(text, at));
      if (value === undefined) {
        props[attribute] = { type: 'string', value: '' };
      } else if (value.kind === 'broken') {
        return undefined;
      } else {
        props[attribute] = value.kind === 'string' ? { type: 'string', value: value.text } : { type: 'expr', value: value.text };
        at = value.end;
      }
    }
  }
  return undefined;
}

function matchAt(pattern: RegExp, text: string, index: number): RegExpExecArray | undefined {
  const sticky = new RegExp(pattern.source, 'y');
  sticky.lastIndex = index;
  const match = sticky.exec(text) ?? undefined;
  assert(match === undefined || match.index === index, 'matchAt: the match is where it was asked for');
  return match;
}

type AttributeValue =
  | { readonly kind: 'string'; readonly text: string; readonly end: number }
  | { readonly kind: 'expression'; readonly text: string; readonly end: number }
  | { readonly kind: 'broken' };

function attributeValue(text: string, index: number): AttributeValue | undefined {
  if (text.charAt(index) !== '=') {
    return undefined;
  }
  const start = afterWhitespace(text, index + 1);
  const quote = text.charAt(start);
  if (quote === '"' || quote === "'") {
    const end = text.indexOf(quote, start + 1);
    return end === -1 ? { kind: 'broken' } : { kind: 'string', text: text.slice(start + 1, end), end: end + 1 };
  }
  if (quote === '{') {
    const end = afterBraces(text, start);
    return end === undefined ? { kind: 'broken' } : { kind: 'expression', text: text.slice(start + 1, end - 1), end };
  }
  const bare = matchAt(/[^\s>]+/y, text, start)?.[0];
  return bare === undefined ? { kind: 'broken' } : { kind: 'string', text: bare, end: start + bare.length };
}

function afterBraces(text: string, index: number): number | undefined {
  assert(text.charAt(index) === '{', 'afterBraces: starts on a brace');
  let depth = 0;
  let quote = '';
  for (let at = index; at < text.length; at += 1) {
    const character = text.charAt(at);
    if (quote !== '') {
      if (character === '\\') {
        at += 1;
      } else if (character === quote) {
        quote = '';
      }
    } else if (character === '"' || character === "'" || character === '`') {
      quote = character;
    } else if (character === '{') {
      depth += 1;
    } else if (character === '}') {
      depth -= 1;
      if (depth === 0) {
        return at + 1;
      }
    }
  }
  return undefined;
}
