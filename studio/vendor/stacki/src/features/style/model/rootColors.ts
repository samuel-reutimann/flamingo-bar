import { assert } from '../../../../shared/core/assert';
import type { ProjectVariable } from './webflow';


export const ROOT_COLOR_BATCH_MAX = 256;

const COMPUTED_COLOR = /^(?:(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^;{}<>()]*\)|#[0-9a-f]{3,8}|transparent)$/i;
const REFERENCE = /^var\(\s*(--[A-Za-z0-9_-]+)\s*(?:,\s*([\s\S]*))?\)$/i;

type Reply = Readonly<Record<string, unknown>> | undefined;

export interface RootColorQuery {
  readonly setScope: (next: readonly unknown[]) => void;
  readonly read: (path: string, key: string) => { readonly kind: 'pending' } | { readonly kind: 'settled'; readonly answer: string | undefined };
  readonly request: (path: string, key: string) => Promise<string | undefined>;
  readonly subscribe: (listener: () => void) => () => void;
}

export function rootColorQuery(ask: (values: string[]) => Promise<Reply>): (path: string, values: string[]) => Promise<Reply> {
  return async (_path, values) => {
    const merged: Record<string, unknown> = {};
    const batches = Math.ceil(values.length / ROOT_COLOR_BATCH_MAX);
    for (let batch = 0; batch < batches; batch++) {
      const slice = values.slice(batch * ROOT_COLOR_BATCH_MAX, (batch + 1) * ROOT_COLOR_BATCH_MAX);
      const reply = await ask(slice);
      for (const value of slice) {
        merged[value] = reply?.[value];
      }
    }
    return merged;
  };
}

export function parseComputedColor(answer: unknown): string | undefined {
  if (typeof answer !== 'string') {
    return undefined;
  }
  const trimmed = answer.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  return COMPUTED_COLOR.test(trimmed) ? trimmed : undefined;
}

export function declaredValues(variables: readonly ProjectVariable[]): ReadonlyMap<string, string> {
  const values = new Map<string, string>();
  for (const variable of variables) {
    const name = /--[A-Za-z0-9_-]+/.exec(variable.binding)?.[0];
    if (name !== undefined && !values.has(name)) {
      values.set(name, variable.value);
    }
  }
  return values;
}

export function literalColorOf(value: string, declared: ReadonlyMap<string, string>): string | undefined {
  let current = value.trim();
  if (current.startsWith('--')) {
    current = `var(${current})`;
  }
  const followed = new Set<string>();
  for (let match = REFERENCE.exec(current); match !== null; match = REFERENCE.exec(current)) {
    const name = match[1];
    assert(name !== undefined, 'literalColorOf: a reference has a name');
    const target = declared.get(name);
    if (target !== undefined) {
      if (followed.has(name)) {
        return undefined;
      }
      followed.add(name);
    }
    const next = target ?? match[2];
    if (next === undefined) {
      return undefined;
    }
    current = next.trim();
  }
  return current === '' ? undefined : current;
}
