
import { assert } from '../../../shared/core/assert';
import { PLATFORM_LIMITS } from '../../../shared/core/limits';
import { MEDIA_ORDER_FILE, mediaKeyOf } from '../../../shared/properties/mediaHosting';
import type { MediaStore } from './mediaStore';

const ORDER_VERSION = 1;

export async function readOrder(store: MediaStore, folder: string): Promise<readonly string[]> {
  const bytes = await store.read(mediaKeyOf(folder, MEDIA_ORDER_FILE), PLATFORM_LIMITS.stringUnitsMax);
  if (bytes === undefined) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return parseOrderManifest(parsed);
  } catch {
    return [];
  }
}

export async function writeOrder(store: MediaStore, folder: string, names: readonly string[]): Promise<void> {
  assert(new Set(names).size === names.length, 'An order names each file once');
  const key = mediaKeyOf(folder, MEDIA_ORDER_FILE);
  if (names.length === 0) {
    await store.remove(key);
    return;
  }
  const body = new TextEncoder().encode(JSON.stringify({ version: ORDER_VERSION, order: names }));
  await store.write(key, body, 'application/json');
}

export function parseOrderManifest(input: unknown): readonly string[] {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new Error('Order manifest: expected an object');
  }
  if (Reflect.get(input, 'version') !== ORDER_VERSION) {
    throw new Error('Order manifest: unknown version');
  }
  const order: unknown = Reflect.get(input, 'order');
  if (!Array.isArray(order)) {
    throw new Error('Order manifest: expected a list');
  }
  const names = order.filter((name): name is string => typeof name === 'string');
  return [...new Set(names)];
}

export function applyOrder<T extends { readonly name: string }>(entries: readonly T[], order: readonly string[]): readonly T[] {
  const rank = new Map(order.map((name, index) => [name, index]));
  const sorted = [...entries].sort((left, right) => {
    const leftRank = rank.get(left.name);
    const rightRank = rank.get(right.name);
    if (leftRank !== undefined && rightRank !== undefined) {
      return leftRank - rightRank;
    }
    if (leftRank !== undefined) {
      return -1;
    }
    if (rightRank !== undefined) {
      return 1;
    }
    return left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: 'base' });
  });
  assert(sorted.length === entries.length, 'Ordering keeps every entry');
  return sorted;
}

export function orderAfter(order: readonly string[], change: { readonly from: string; readonly to: string | undefined }): readonly string[] {
  const next =
    change.to === undefined ? order.filter((name) => name !== change.from) : order.map((name) => (name === change.from ? (change.to ?? name) : name));
  assert(next.length <= order.length, 'A change never lengthens an order');
  return next;
}
