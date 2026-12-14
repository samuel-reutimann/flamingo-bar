
import { assert } from '../../../core/assert';
import type { CsvColumn } from './csvTypes';

const placeName = (index: number): string => `Column ${index + 1}`;

export function namedColumns(headers: readonly string[]): readonly CsvColumn[] {
  const written = new Set(headers.map((header) => header.trim()).filter((name) => name !== ''));
  const taken = new Set<string>();
  const reached = new Map<string, number>();
  const columns = headers.map((header, index): CsvColumn => {
    const trimmed = header.trim();
    const wanted = trimmed === '' ? placeName(index) : trimmed;
    const name = freeName(wanted, { taken, written, own: trimmed === wanted, reached, namesMax: headers.length });
    taken.add(name);
    return { name, header };
  });
  assert(taken.size === columns.length, 'namedColumns: every name is unique');
  return columns;
}

export function placeColumns(count: number): readonly CsvColumn[] {
  assert(Number.isSafeInteger(count), 'placeColumns: a count is an integer');
  return Array.from({ length: count }, (_, index) => ({ name: placeName(index), header: undefined }));
}

function freeName(
  wanted: string,
  context: {
    readonly taken: ReadonlySet<string>;
    readonly written: ReadonlySet<string>;
    readonly own: boolean;
    readonly reached: Map<string, number>;
    readonly namesMax: number;
  },
): string {
  const blocked = (name: string): boolean => {
    if (context.taken.has(name)) {
      return true;
    }
    return !context.own && context.written.has(name);
  };
  if (!blocked(wanted)) {
    return wanted;
  }
  const suffixMax = context.namesMax * 2 + 2;
  for (let suffix = context.reached.get(wanted) ?? 2; suffix <= suffixMax; suffix += 1) {
    const name = `${wanted} ${suffix}`;
    if (!context.taken.has(name) && !context.written.has(name)) {
      context.reached.set(wanted, suffix);
      return name;
    }
  }
  assert(false, 'freeName: a free suffix exists within the bound');
}
