
import { assert } from '../../shared/core/assert';
import type { RemoteDocumentField } from '../../shared/properties/cmsRemote';
import {
  parseRemoteValue,
  remoteList,
  remoteObject,
  type RemoteScalarKind,
  type RemoteSchemaField,
  type RemoteType,
  type RemoteValue,
} from '../../shared/properties/cmsRemoteSchema';
import type { SanityDocumentSchema } from './sanitySchema';

const ORDER_RANK = 'orderRank';
const FIELD_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;

export function documentFields(document: object, schema: SanityDocumentSchema | undefined): RemoteDocumentField[] {
  const values = new Map<string, unknown>(Object.entries(document).filter(([key]) => key !== ORDER_RANK));
  const named = new Set(schema?.fields.map((field) => field.name) ?? []);
  const declared = (schema?.fields ?? [])
    .filter((field) => field.name !== ORDER_RANK)
    .map(({ groups, ...field }): RemoteDocumentField => {
      const value = parseRemoteValue(values.get(field.name));
      return { ...field, type: field.type ?? inferType(value), value, ...(groups.length === 0 ? {} : { groups }) };
    });
  const extra = [...values.keys()]
    .filter((key) => FIELD_NAME.test(key) && !named.has(key) && !schema?.hidden.has(key))
    .map((name): RemoteDocumentField => {
      const value = parseRemoteValue(values.get(name));
      return {
        name,
        title: '',
        description: '',
        required: false,
        rules: [],
        type: inferType(value),
        value,
      };
    });
  const fields = [...declared, ...extra];
  assert(
    fields.every((field) => !field.name.startsWith('_')),
    'System keys are not fields',
  );
  return fields;
}

interface Inferring {
  readonly values: readonly (RemoteValue | undefined)[];
  readonly place: (type: RemoteType) => void;
}

const UNREAD: RemoteType = { kind: 'string', options: [] };

export function inferType(value: RemoteValue | undefined): RemoteType {
  let result = UNREAD;
  const pending: Inferring[] = [{ values: [value], place: (type) => (result = type) }];
  for (let at = 0; at < pending.length; at++) {
    const next = pending[at];
    assert(next !== undefined, 'A queued value is in bounds');
    next.place(shapeOfValues(next.values, pending));
  }
  return result;
}

function shapeOfValues(values: readonly (RemoteValue | undefined)[], pending: Inferring[]): RemoteType {
  const value = values.find((each) => each !== undefined);
  if (typeof value === 'boolean') {
    return { kind: 'boolean', options: [] };
  }
  if (typeof value === 'number') {
    return { kind: 'number', options: [] };
  }
  if (typeof value === 'string' || value === undefined) {
    return { kind: textKind(value ?? ''), options: [] };
  }
  if (remoteList(value) !== undefined) {
    const items: RemoteValue[] = [];
    for (const each of values) {
      for (const item of remoteList(each) ?? []) {
        items.push(item);
      }
    }
    return listType(items, pending);
  }
  const objects = values.flatMap((each) => {
    const object = remoteObject(each);
    return object === undefined ? [] : [object];
  });
  return objectType(objects, pending);
}

function listType(items: readonly RemoteValue[], pending: Inferring[]): RemoteType {
  if (items.length > 0 && items.every((item) => typeOfItem(item) === 'block')) {
    return { kind: 'richText' };
  }
  const kinds = new Map<string, RemoteValue[]>();
  for (const item of items) {
    const key = shapeKey(item);
    const group = kinds.get(key);
    if (group === undefined) {
      kinds.set(key, [item]);
    } else {
      group.push(item);
    }
  }
  const of: RemoteType[] = [];
  for (const [index, group] of [...kinds.values()].entries()) {
    of.push(UNREAD);
    pending.push({ values: group, place: (type) => (of[index] = type) });
  }
  return { kind: 'array', of: of.length > 0 ? of : [UNREAD] };
}

type RemoteRecord = { readonly [key: string]: RemoteValue };

function objectType(objects: readonly RemoteRecord[], pending: Inferring[]): RemoteType {
  const typeName = objects[0]?.['_type'];
  switch (typeof typeName === 'string' ? typeName : '') {
    case 'slug':
      return { kind: 'slug', options: [] };
    case 'reference':
      return { kind: 'reference', to: [] };
    case 'geopoint':
      return { kind: 'geopoint' };
    case 'file':
      return { kind: 'file' };
    case 'image':
      return { kind: 'image', fields: fieldsInferred(objects, ['asset', 'crop', 'hotspot'], pending) };
    default: {
      const name = typeof typeName === 'string' ? typeName : 'object';
      const named = name === 'object' ? {} : { typeTitle: '' };
      return { kind: 'object', name, fields: fieldsInferred(objects, [], pending), ...named };
    }
  }
}

function fieldsInferred(objects: readonly RemoteRecord[], skipped: readonly string[], pending: Inferring[]): RemoteSchemaField[] {
  const found = new Map<string, RemoteValue[]>();
  for (const object of objects) {
    for (const [key, entry] of Object.entries(object)) {
      if (!FIELD_NAME.test(key) || skipped.includes(key)) {
        continue;
      }
      const values = found.get(key);
      if (values === undefined) {
        found.set(key, [entry]);
      } else {
        values.push(entry);
      }
    }
  }
  return [...found].map(([name, values]) => {
    const field = { name, title: '', description: '', required: false, rules: [], type: UNREAD };
    pending.push({ values, place: (type) => (field.type = type) });
    return field;
  });
}

function textKind(value: string): RemoteScalarKind {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return 'date';
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) {
    return 'datetime';
  }
  if (/^https?:\/\/\S+$/.test(value)) {
    return 'url';
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return 'email';
  }
  return value.includes('\n') || value.length > 120 ? 'text' : 'string';
}

function typeOfItem(item: RemoteValue): string | undefined {
  const type = remoteObject(item)?.['_type'];
  return typeof type === 'string' ? type : undefined;
}

function shapeKey(item: RemoteValue): string {
  if (typeof item === 'boolean' || typeof item === 'number') {
    return typeof item;
  }
  if (typeof item === 'string') {
    return textKind(item);
  }
  if (remoteList(item) !== undefined) {
    return 'list';
  }
  const type = typeOfItem(item) ?? 'object';
  return ['slug', 'reference', 'geopoint', 'file', 'image'].includes(type) ? type : `object ${type}`;
}

export function assetRefs(value: RemoteValue | undefined): string[] {
  const out = new Set<string>();
  const queue: RemoteValue[] = value === undefined ? [] : [value];
  for (let at = 0; at < queue.length; at++) {
    const next = queue[at];
    const object = remoteObject(next);
    if (object !== undefined || remoteList(next) !== undefined) {
      for (const child of remoteList(next) ?? Object.values(object ?? {})) {
        queue.push(child);
      }
      const reference = object?.['_ref'];
      if (typeof reference === 'string' && /^(image|file)-[\w-]+$/.test(reference)) {
        out.add(reference);
      }
    }
  }
  return [...out];
}
