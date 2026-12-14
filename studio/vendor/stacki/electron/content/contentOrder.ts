import { assert } from '../../shared/core/assert';
import type { RemoteMove } from '../../shared/properties/cmsRemote';
import type { RemoteSchemaField } from '../../shared/properties/cmsRemoteSchema';

export const ORDER_FIELD = 'order';

export interface OrderedItem {
  readonly id: string;
  readonly value: number | undefined;
}

export interface OrderChange {
  readonly id: string;
  readonly value: number;
}

export function orderFieldOf(fields: readonly RemoteSchemaField[]): string | undefined {
  const field = fields.find((each) => each.name === ORDER_FIELD);
  if (field === undefined) {
    return undefined;
  }
  return field.type.kind === 'number' ? field.name : undefined;
}

export function orderValueOf(data: unknown, field: string): number | undefined {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return undefined;
  }
  const value: unknown = Object.getOwnPropertyDescriptor(data, field)?.value;
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function sortByOrder<T>(items: readonly T[], valueOf: (item: T) => number | undefined): readonly T[] {
  const ranked = items.map((item, index) => ({ item, index, value: valueOf(item) }));
  ranked.sort((left, right) => {
    if (left.value !== undefined) {
      if (right.value !== undefined) {
        return left.value - right.value || left.index - right.index;
      }
      return -1;
    }
    if (right.value !== undefined) {
      return 1;
    }
    return left.index - right.index;
  });
  assert(ranked.length === items.length, 'Sorting keeps every item');
  return ranked.map(({ item }) => item);
}

export function planOrderMove(items: readonly OrderedItem[], move: Pick<RemoteMove, 'id' | 'after' | 'before'>): readonly OrderChange[] {
  const moved = items.find((item) => item.id === move.id);
  if (moved === undefined) {
    throw new Error('This entry is no longer in the collection. Reload the list and drag it again.');
  }
  const rest = items.filter((item) => item.id !== move.id);
  const at = landingIndex(rest, move);
  if (at === items.indexOf(moved)) {
    return [];
  }
  const between = valueBetween(rest[at - 1]?.value, rest[at]?.value, { first: at === 0, last: at === rest.length });
  if (between !== undefined && strictlyRising(items)) {
    return [{ id: moved.id, value: between }];
  }
  const order = [...rest.slice(0, at), moved, ...rest.slice(at)];
  assert(order.length === items.length, 'A move keeps every entry');
  const slots = slotValues(items);
  const changes: OrderChange[] = [];
  for (const [index, item] of order.entries()) {
    const value = slots[index];
    assert(value !== undefined, 'Every position has a value');
    if (item.value !== value) {
      changes.push({ id: item.id, value });
    }
  }
  return changes;
}

function landingIndex(rest: readonly OrderedItem[], move: Pick<RemoteMove, 'after' | 'before'>): number {
  if (move.after !== undefined) {
    const index = rest.findIndex((item) => item.id === move.after);
    if (index < 0) {
      throw new Error('The entry it was dropped next to is no longer in the collection. Reload the list and drag it again.');
    }
    return index + 1;
  }
  if (move.before !== undefined) {
    const index = rest.findIndex((item) => item.id === move.before);
    if (index < 0) {
      throw new Error('The entry it was dropped next to is no longer in the collection. Reload the list and drag it again.');
    }
    return index;
  }
  return 0;
}

export function nextOrderValue(values: readonly (number | undefined)[]): number {
  let highest: number | undefined = undefined;
  for (const value of values) {
    if (value !== undefined && (highest === undefined || value > highest)) {
      highest = value;
    }
  }
  return highest === undefined ? 1 : Math.floor(highest) + 1;
}

function valueBetween(previous: number | undefined, next: number | undefined, at: { readonly first: boolean; readonly last: boolean }): number | undefined {
  if (at.last) {
    return previous === undefined ? undefined : Math.floor(previous) + 1;
  }
  if (next === undefined) {
    return undefined;
  }
  const lower = at.first ? 0 : previous;
  if (lower === undefined) {
    return undefined;
  }
  const value = Math.floor((lower + next) / 2);
  if (value > lower) {
    if (value < next) {
      return value >= 1 ? value : undefined;
    }
  }
  return undefined;
}

function strictlyRising(items: readonly OrderedItem[]): boolean {
  let previous: number | undefined = undefined;
  for (const item of items) {
    if (item.value === undefined) {
      return false;
    }
    if (previous !== undefined && item.value <= previous) {
      return false;
    }
    previous = item.value;
  }
  return true;
}

function slotValues(items: readonly OrderedItem[]): readonly number[] {
  const kept: number[] = [];
  for (const item of items) {
    const previous = kept.at(-1);
    if (item.value === undefined) {
      return items.map((_, index) => index + 1);
    }
    if (previous !== undefined && item.value <= previous) {
      return items.map((_, index) => index + 1);
    }
    kept.push(item.value);
  }
  return kept;
}
