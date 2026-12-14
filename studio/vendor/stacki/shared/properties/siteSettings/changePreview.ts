import { assert } from '../../core/assert';
import { count, list, record, text } from '../../core/boundary';

export interface ChangePreview {
  readonly file: string;
  readonly line: number;
  readonly removed: readonly string[];
  readonly added: readonly string[];
  readonly created: boolean;
}

export function previewOf(file: string, before: string | undefined, after: string): ChangePreview {
  const old = before === undefined ? [] : before.split(/\r?\n/);
  const next = after.split(/\r?\n/);
  let start = 0;
  for (; start < old.length && start < next.length && old[start] === next[start]; start += 1) {
  }
  let end = 0;
  for (; end < old.length - start && end < next.length - start && old[old.length - 1 - end] === next[next.length - 1 - end]; end += 1) {
  }
  const removed = old.slice(start, old.length - end);
  const added = next.slice(start, next.length - end);
  assert(start + removed.length + end === old.length, 'The removed lines are the middle of the old text');
  assert(start + added.length + end === next.length, 'The added lines are the middle of the new text');
  return { file, line: start + 1, removed, added, created: before === undefined };
}

export function parseChangePreview(input: unknown, parseFile: (value: unknown) => string): ChangePreview {
  const value = record(input);
  const line = count(value['line']);
  if (line < 1) {
    throw new Error('A preview line is 1-based');
  }
  const created = value['created'];
  if (typeof created !== 'boolean') {
    throw new Error('A preview says whether it makes the file');
  }
  return { file: parseFile(value['file']), line, removed: list(text)(value['removed']), added: list(text)(value['added']), created };
}
