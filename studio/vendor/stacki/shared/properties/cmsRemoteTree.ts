
import { assert } from '../core/assert';
import type { RemoteValue } from './cmsRemoteSchema';

export type RemoteNode =
  | { readonly kind: 'leaf'; readonly value: RemoteValue | undefined }
  | { readonly kind: 'list'; readonly items: readonly unknown[] }
  | { readonly kind: 'record'; readonly entries: readonly (readonly [string, unknown])[] };

type Step =
  { readonly kind: 'read'; readonly input: unknown; readonly attach: (value: RemoteValue) => void } | { readonly kind: 'leave'; readonly input: unknown };

export function rebuildRemoteValue(input: unknown, read: (node: unknown) => RemoteNode): RemoteValue | undefined {
  let result: RemoteValue | undefined;
  const open = new Set<unknown>();
  const pending: Step[] = [{ kind: 'read', input, attach: (value) => (result = value) }];
  while (pending.length > 0) {
    const step = pending.pop();
    assert(step !== undefined, 'A pending step is there to take');
    if (step.kind === 'leave') {
      open.delete(step.input);
      continue;
    }
    const node = read(step.input);
    if (node.kind === 'leaf') {
      if (node.value !== undefined) {
        step.attach(node.value);
      }
      continue;
    }
    if (open.has(step.input)) {
      throw new Error('The value contains itself.');
    }
    open.add(step.input);
    pending.push({ kind: 'leave', input: step.input });
    if (node.kind === 'list') {
      const items: RemoteValue[] = [];
      step.attach(items);
      for (let index = node.items.length - 1; index >= 0; index--) {
        pending.push({ kind: 'read', input: node.items[index], attach: (value) => items.push(value) });
      }
    } else {
      const record: Record<string, RemoteValue> = {};
      step.attach(record);
      for (let index = node.entries.length - 1; index >= 0; index--) {
        const entry = node.entries[index];
        assert(entry !== undefined, 'An entry is in bounds');
        const [key, child] = entry;
        pending.push({ kind: 'read', input: child, attach: (value) => (record[key] = value) });
      }
    }
  }
  return result;
}
