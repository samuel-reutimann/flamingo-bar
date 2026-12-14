import { assert } from '../../../../shared/core/assert';
import type { CssChipRange } from './cssValueChips';


export function markupCssRegions(text: string): readonly CssChipRange[] {
  const blocks = styleBlocks(text);
  const skipped = [...frontmatterRange(text), ...elementBodies(text, 'script'), ...blocks];
  const attributes = styleAttributes(text, skipped);
  const regions = [...blocks, ...attributes].sort((left, right) => left.from - right.from);
  for (let index = 1; index < regions.length; index++) {
    const previous = regions[index - 1];
    const current = regions[index];
    assert(previous !== undefined, 'markupCssRegions: a region precedes');
    assert(current !== undefined, 'markupCssRegions: a region follows');
    assert(previous.to <= current.from, 'markupCssRegions: regions never overlap');
  }
  return regions;
}

export function styleBlocks(text: string): readonly CssChipRange[] {
  return elementBodies(text, 'style');
}

function elementBodies(text: string, name: 'script' | 'style'): readonly CssChipRange[] {
  const bodies: CssChipRange[] = [];
  const lower = text.toLowerCase();
  const opening = `<${name}`;
  let cursor = 0;
  while (cursor < text.length) {
    const open = lower.indexOf(opening, cursor);
    if (open < 0) {
      break;
    }
    const nameEnd = lower.charAt(open + opening.length);
    if (nameEnd !== '>' && nameEnd !== '/' && !/\s/.test(nameEnd)) {
      cursor = open + 1;
      continue;
    }
    const openEnd = lower.indexOf('>', open);
    if (openEnd < 0) {
      break;
    }
    const close = lower.indexOf(`</${name}`, openEnd);
    const to = close < 0 ? text.length : close;
    if (to > openEnd + 1) {
      bodies.push({ from: openEnd + 1, to });
    }
    if (close < 0) {
      break;
    }
    cursor = close + 1;
  }
  return bodies;
}

function frontmatterRange(text: string): readonly CssChipRange[] {
  const open = /^\s*---[ \t]*\r?\n/.exec(text);
  if (open === null) {
    return [];
  }
  const close = text.indexOf('\n---', open[0].length - 1);
  const to = close < 0 ? text.length : close + '\n---'.length;
  assert(to >= open[0].length, 'frontmatterRange: the fence closes after it opens');
  return [{ from: 0, to }];
}

const STYLE_ATTRIBUTE = /(?<=\s)style\s*=\s*(["'])/gi;

function styleAttributes(text: string, skipped: readonly CssChipRange[]): readonly CssChipRange[] {
  const attributes: CssChipRange[] = [];
  const pattern = new RegExp(STYLE_ATTRIBUTE.source, STYLE_ATTRIBUTE.flags);
  for (let match = pattern.exec(text); match !== null; match = pattern.exec(text)) {
    const quote = match[1];
    assert(quote !== undefined, 'styleAttributes: the pattern captures the quote');
    const from = match.index + match[0].length;
    if (insideAny(skipped, match.index)) {
      continue;
    }
    const close = text.indexOf(quote, from);
    if (close < 0) {
      break;
    }
    pattern.lastIndex = close + 1;
    if (insideTag(text, match.index)) {
      attributes.push({ from, to: close });
    }
  }
  return attributes;
}

function insideAny(ranges: readonly CssChipRange[], at: number): boolean {
  return ranges.some((range) => range.from <= at && at < range.to);
}

function insideTag(text: string, at: number): boolean {
  const opened = text.lastIndexOf('<', at);
  if (opened < 0) {
    return false;
  }
  return text.lastIndexOf('>', at) < opened;
}
