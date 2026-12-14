import * as YAML from 'yaml';
import { assert } from '../../../shared/core/assert';
import { err, ok, type Result } from '../../../shared/core/result';
import {
  parseRemoteValue,
  remoteList,
  remoteObject,
  type RemoteSchemaField,
  type RemoteType,
  type RemoteValue,
} from '../../../shared/properties/cmsRemoteSchema';
import type { Translator } from '../../lib/i18n/localeContext';
import { problemsOf } from './remoteValidation';

export type StructuredFormat = 'yaml' | 'json';

export type StructuredRefusal =
  { readonly kind: 'syntax' } | { readonly kind: 'shape'; readonly path: string } | { readonly kind: 'rule'; readonly message: string };

const YAML_OPTIONS = { uniqueKeys: true, version: '1.2', prettyErrors: false } as const;

export function structuredFormatOf(file: string | undefined): StructuredFormat {
  return file !== undefined && file.toLowerCase().endsWith('.json') ? 'json' : 'yaml';
}

export function structuredCodeOf(value: RemoteValue | undefined, type: RemoteType, format: StructuredFormat): string {
  const shown = value ?? (type.kind === 'array' ? [] : {});
  const text = format === 'json' ? `${JSON.stringify(shown, undefined, 2)}\n` : YAML.stringify(shown, { version: '1.2', lineWidth: 0 });
  assert(text.length > 0, 'structuredCodeOf: a value has code');
  return text;
}

export function parseStructuredCode(
  text: string,
  field: RemoteSchemaField,
  format: StructuredFormat,
  translate: Translator,
): Result<RemoteValue | undefined, StructuredRefusal> {
  if (text.trim() === '') {
    return ok(undefined);
  }
  let value: RemoteValue | undefined;
  try {
    const read: unknown = format === 'json' ? JSON.parse(text) : YAML.parse(text, YAML_OPTIONS);
    value = parseRemoteValue(read);
  } catch {
    return err({ kind: 'syntax' });
  }
  const mismatch = mismatchOf(value, field.type, field.name);
  if (mismatch !== undefined) {
    return err({ kind: 'shape', path: mismatch });
  }
  const blocking = problemsOf(field, value, translate).find((problem) => problem.level === 'error' && problem.rule !== 'required');
  if (blocking !== undefined) {
    return err({ kind: 'rule', message: blocking.message });
  }
  return ok(value);
}

interface Check {
  readonly value: RemoteValue | undefined;
  readonly type: RemoteType;
  readonly path: string;
}

type Checking = Generator<Check, string | undefined, string | undefined>;

export function mismatchOf(value: RemoteValue | undefined, type: RemoteType, path: string): string | undefined {
  const open: Checking[] = [checking({ value, type, path })];
  let found: string | undefined;
  while (open.length > 0) {
    const step = open[open.length - 1]?.next(found);
    assert(step !== undefined, 'mismatchOf: an open check can be resumed');
    if (step.done === true) {
      open.pop();
      found = step.value;
    } else {
      open.push(checking(step.value));
      found = undefined;
    }
  }
  return found;
}

function* checking({ value, type, path }: Check): Checking {
  if (value === undefined) {
    return undefined;
  }
  switch (type.kind) {
    case 'string':
    case 'text':
    case 'url':
    case 'email':
    case 'date':
    case 'datetime':
      if (typeof value !== 'string') {
        return path;
      }
      return type.options.length === 0 || type.options.some((option) => option.value === value) ? undefined : path;
    case 'number':
      return typeof value === 'number' ? undefined : path;
    case 'boolean':
      return typeof value === 'boolean' ? undefined : path;
    case 'slug':
      return typeof value === 'string' || typeof remoteObject(value)?.['current'] === 'string' ? undefined : path;
    case 'reference':
    case 'image':
    case 'file':
      return typeof value === 'string' || remoteObject(value) !== undefined ? undefined : path;
    case 'geopoint':
      return remoteObject(value) === undefined ? path : undefined;
    case 'richText':
      return remoteList(value) === undefined ? path : undefined;
    case 'object': {
      const record = remoteObject(value);
      if (record === undefined) {
        return path;
      }
      for (const [key, inner] of Object.entries(record)) {
        const field = type.fields.find((each) => each.name === key);
        if (field === undefined) {
          return `${path}.${key}`;
        }
        const deeper = yield { value: inner, type: field.type, path: `${path}.${key}` };
        if (deeper !== undefined) {
          return deeper;
        }
      }
      return undefined;
    }
    case 'array': {
      const items = remoteList(value);
      if (items === undefined) {
        return path;
      }
      for (const [index, item] of items.entries()) {
        let first: string | undefined;
        let fits = type.of.length === 0;
        const named = remoteObject(item)?.['_type'];
        const own = type.of.filter((member) => member.kind === 'object' && member.name === named);
        for (const member of own.length > 0 ? own : type.of) {
          const deeper = yield { value: item, type: member, path: `${path}[${index}]` };
          if (deeper === undefined) {
            fits = true;
            break;
          }
          first ??= deeper;
        }
        if (!fits) {
          return first;
        }
      }
      return undefined;
    }
    default: {
      const exhaustive: never = type;
      return exhaustive;
    }
  }
}
