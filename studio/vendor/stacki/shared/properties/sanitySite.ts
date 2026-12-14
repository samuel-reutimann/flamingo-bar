
import { record, text, pathText } from '../core/boundary';
import type { RemoteOption, RemoteScalarKind, RemoteType } from './cmsRemoteSchema';

export type SanitySite =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'detected';
      readonly projectId: string | undefined;
      readonly dataset: string | undefined;
      readonly studioFolder: string | undefined;
      readonly types: readonly SanitySiteType[];
      readonly unread: readonly SanitySiteUnread[];
    };

export interface SanitySiteType {
  readonly name: string;
  readonly title: string;
  readonly icon: string | undefined;
  readonly fields: readonly SanitySiteField[];
  readonly fieldsInCode: SanityFieldsInCode;
}

export type SanityFieldsInCode = { readonly kind: 'none' } | { readonly kind: 'some'; readonly count: number } | { readonly kind: 'all' };

export interface SanitySiteField {
  readonly name: string;
  readonly title: string;
  readonly required: boolean;
  readonly type: RemoteType | undefined;
}

export type SanitySiteUnread =
  | { readonly problem: 'type-without-name'; readonly file: string; readonly count: number }
  | { readonly problem: 'no-define-type'; readonly file: string };

const NAME = /^[A-Za-z_][\w.-]*$/;
const PROJECT_ID = /^[a-z0-9]{1,64}$/;
const DATASET = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const ICON = /^[a-z][a-z0-9-]*$/;
const SCALARS: readonly RemoteScalarKind[] = ['string', 'text', 'url', 'email', 'number', 'boolean', 'date', 'datetime', 'slug'];

export function parseSanitySite(input: unknown): SanitySite {
  const value = record(input);
  const kind = value['kind'];
  if (kind === 'none') {
    return { kind: 'none' };
  }
  if (kind !== 'detected') {
    throw new Error('Sanity site: unknown kind.');
  }
  return {
    kind: 'detected',
    projectId: optionalMatch(value['projectId'], PROJECT_ID, 'project id'),
    dataset: optionalMatch(value['dataset'], DATASET, 'dataset'),
    studioFolder: value['studioFolder'] === undefined ? undefined : pathText(value['studioFolder']),
    types: anyLength(value['types']).map(parseSanitySiteType),
    unread: anyLength(value['unread']).map(parseSanitySiteUnread),
  };
}

export function parseSanitySiteType(input: unknown): SanitySiteType {
  const value = record(input);
  const icon = value['icon'];
  return {
    name: parseName(value['name']),
    title: text(value['title']),
    icon: icon === undefined ? undefined : optionalMatch(icon, ICON, 'icon'),
    fields: anyLength(value['fields']).map(parseSanitySiteField),
    fieldsInCode: parseFieldsInCode(value['fieldsInCode']),
  };
}

function parseSanitySiteField(input: unknown): SanitySiteField {
  const value = record(input);
  const required = value['required'];
  if (typeof required !== 'boolean') {
    throw new Error('Sanity site: expected whether the field is required.');
  }
  const type = value['type'];
  return {
    name: parseName(value['name']),
    title: text(value['title']),
    required,
    type: type === undefined ? undefined : parseShapeType(type),
  };
}

function parseFieldsInCode(input: unknown): SanityFieldsInCode {
  const value = record(input);
  switch (value['kind']) {
    case 'none':
      return { kind: 'none' };
    case 'all':
      return { kind: 'all' };
    case 'some': {
      const count = value['count'];
      if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1) {
        throw new Error('Sanity site: expected a count of fields in code.');
      }
      return { kind: 'some', count };
    }
    default:
      throw new Error('Sanity site: unknown fields-in-code kind.');
  }
}

function parseSanitySiteUnread(input: unknown): SanitySiteUnread {
  const value = record(input);
  const file = pathText(value['file']);
  switch (value['problem']) {
    case 'type-without-name': {
      const count = value['count'];
      if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1) {
        throw new Error('Sanity site: expected a count of unnamed types.');
      }
      return { problem: 'type-without-name', file, count };
    }
    case 'no-define-type':
      return { problem: 'no-define-type', file };
    default:
      throw new Error('Sanity site: unknown unread problem.');
  }
}

function parseShapeType(input: unknown): RemoteType {
  const value = record(input);
  if (value['kind'] === 'array') {
    return { kind: 'array', of: anyLength(value['of']).map(parseMemberType) };
  }
  return parseMemberType(input);
}

function parseMemberType(input: unknown): RemoteType {
  const value = record(input);
  const kind = value['kind'];
  const scalar = SCALARS.find((candidate) => candidate === kind);
  if (scalar !== undefined) {
    return { kind: scalar, options: anyLength(value['options']).map(parseOption) };
  }
  switch (kind) {
    case 'geopoint':
    case 'file':
    case 'richText':
      return { kind };
    case 'object':
      return { kind, name: parseName(value['name']), fields: [] };
    case 'image':
      return { kind, fields: [] };
    case 'reference':
      return { kind, to: anyLength(value['to']).map(parseName) };
    case 'array':
      return { kind, of: [] };
    default:
      throw new Error('Sanity site: unknown field type.');
  }
}

function parseOption(input: unknown): RemoteOption {
  const value = record(input);
  return { title: text(value['title']), value: text(value['value']) };
}

function parseName(input: unknown): string {
  const name = text(input);
  if (!NAME.test(name)) {
    throw new Error('Sanity site: invalid type or field name.');
  }
  return name;
}

function optionalMatch(input: unknown, pattern: RegExp, what: string): string | undefined {
  if (input === undefined) {
    return undefined;
  }
  const value = text(input);
  if (!pattern.test(value)) {
    throw new Error(`Sanity site: invalid ${what}.`);
  }
  return value;
}

function anyLength(input: unknown): readonly unknown[] {
  if (!Array.isArray(input)) {
    throw new Error('Sanity site: expected a list.');
  }
  return input;
}
