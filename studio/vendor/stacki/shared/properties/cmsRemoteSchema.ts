
import { record, text } from '../core/boundary';
import { assert } from '../core/assert';
import { LIMITS } from '../core/limits';
import { parseOptionalMessageRef, type MessageRef } from '../core/i18n/messageReference';
import { rebuildRemoteValue, type RemoteNode } from './cmsRemoteTree';


export interface RemoteVideo {
  readonly file: string;
}

export function parseVideoFile(input: unknown): string {
  if (typeof input !== 'string' || !/^[a-z0-9_]+\.[a-z0-9]+$/.test(input)) {
    throw new Error('Invalid video file.');
  }
  return input;
}

export type RemoteScalarKind = 'string' | 'text' | 'url' | 'email' | 'number' | 'boolean' | 'date' | 'datetime' | 'slug';

export type RemoteType =
  | {
      readonly kind: RemoteScalarKind;
      readonly options: readonly RemoteOption[];
      readonly asset?: 'image';
      readonly video?: RemoteVideo;
      readonly format?: 'markdown';
    }
  | { readonly kind: 'geopoint' }
  | {
      readonly kind: 'object';
      readonly name: string;
      readonly fields: readonly RemoteSchemaField[];
      readonly typeTitle?: string;
      readonly typeIcon?: string;
      readonly preview?: RemoteRowPreview;
      readonly columns?: number;
    }
  | { readonly kind: 'image'; readonly fields: readonly RemoteSchemaField[] }
  | { readonly kind: 'file' }
  | { readonly kind: 'reference'; readonly to: readonly string[] }
  | { readonly kind: 'array'; readonly of: readonly RemoteType[] }
  | { readonly kind: 'richText' };

export interface RemoteRowPreview {
  readonly title: string | undefined;
  readonly parts: readonly string[];
}

export interface RemoteOption {
  readonly title: string;
  readonly value: string;
  readonly imageFile?: string;
}

export interface RemoteSchemaField {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly titleRef?: MessageRef | undefined;
  readonly descriptionRef?: MessageRef | undefined;
  readonly required: boolean;
  readonly rules: readonly RemoteRule[];
  readonly type: RemoteType;
  readonly readOnly?: RemoteReadOnly;
}

export type RemoteReadOnly = 'always' | 'when-set';

const READ_ONLY = ['always', 'when-set'] as const;

export function isLocked(field: Pick<RemoteSchemaField, 'readOnly'>, value: RemoteValue | undefined): boolean {
  switch (field.readOnly) {
    case undefined:
      return false;
    case 'always':
      return true;
    case 'when-set':
      return value !== undefined;
    default: {
      const exhaustive: never = field.readOnly;
      return exhaustive;
    }
  }
}

export type RemoteRule = { readonly level: 'error' | 'warning' } & (
  | { readonly kind: 'required' | 'email' | 'unique' | 'integer' | 'positive' }
  | { readonly kind: 'min' | 'max' | 'length'; readonly limit: number }
  | { readonly kind: 'uri'; readonly schemes: readonly string[]; readonly relative: boolean }
);

const RULE_KINDS = ['required', 'email', 'unique', 'integer', 'positive'] as const;
const LIMIT_KINDS = ['min', 'max', 'length'] as const;

export function parseRemoteRule(input: unknown): RemoteRule {
  const value = record(input);
  const level = value['level'];
  if (level !== 'error' && level !== 'warning') {
    throw new Error('Invalid rule level.');
  }
  const kind = value['kind'];
  const plain = RULE_KINDS.find((candidate) => candidate === kind);
  if (plain !== undefined) {
    return { level, kind: plain };
  }
  const limited = LIMIT_KINDS.find((candidate) => candidate === kind);
  if (limited !== undefined) {
    const limit = value['limit'];
    if (typeof limit !== 'number' || !Number.isFinite(limit)) {
      throw new Error('Invalid rule limit.');
    }
    return { level, kind: limited, limit };
  }
  if (kind !== 'uri') {
    throw new Error('Unknown rule.');
  }
  const schemes = list(value['schemes']).map((scheme) => text(scheme));
  const relative = value['relative'];
  if (typeof relative !== 'boolean') {
    throw new Error('Invalid rule option.');
  }
  return { level, kind, schemes, relative };
}

export type RemoteValue = string | number | boolean | readonly RemoteValue[] | { readonly [key: string]: RemoteValue };

const SCALARS: readonly RemoteScalarKind[] = ['string', 'text', 'url', 'email', 'number', 'boolean', 'date', 'datetime', 'slug'];

const NAME = /^[A-Za-z0-9_][\w.-]*$/;

export function parseRemoteType(input: unknown, table?: unknown): RemoteType {
  return remoteTypeReader(table).type(input);
}

export function parseRemoteSchemaField(input: unknown): RemoteSchemaField {
  return remoteTypeReader(undefined).field(input);
}

export interface RemoteTypeReader {
  readonly type: (input: unknown) => RemoteType;
  readonly field: (input: unknown) => RemoteSchemaField;
}

type OpenField = Omit<RemoteSchemaField, 'type'> & { type: RemoteType };

interface Reading {
  readonly input: unknown;
  readonly place: (type: RemoteType) => void;
}

const UNREAD: RemoteType = { kind: 'string', options: [] };

export function remoteTypeReader(table: unknown): RemoteTypeReader {
  const entries: readonly unknown[] = table === undefined ? [] : list(table);
  const read = new Map<unknown, RemoteType>();
  const pending: Reading[] = [];
  const open = (input: unknown): RemoteType => {
    const target = referenced(input, entries);
    const known = read.get(target);
    if (known !== undefined) {
      return known;
    }
    const type = openType(record(target), pending);
    read.set(target, type);
    return type;
  };
  const drain = () => {
    for (let at = 0; at < pending.length; at++) {
      const next = pending[at];
      assert(next !== undefined, 'A queued type is in bounds');
      next.place(open(next.input));
    }
    pending.length = 0;
  };
  return {
    type: (input) => {
      const type = open(input);
      drain();
      return type;
    },
    field: (input) => {
      const field = openField(input, pending);
      drain();
      return field;
    },
  };
}

function referenced(input: unknown, table: readonly unknown[]): unknown {
  const value = record(input);
  if (value['kind'] !== 'ref') {
    return input;
  }
  const index = value['ref'];
  const entry = typeof index === 'number' && Number.isSafeInteger(index) ? table[index] : undefined;
  if (entry === undefined || record(entry)['kind'] === 'ref') {
    throw new Error('Unknown field type.');
  }
  return entry;
}

function openType(value: Readonly<Record<string, unknown>>, pending: Reading[]): RemoteType {
  const kind = value['kind'];
  const scalar = SCALARS.find((candidate) => candidate === kind);
  if (scalar !== undefined) {
    return { kind: scalar, options: parseOptions(value['options']), ...parseAsset(value, scalar), ...parseVideo(value, scalar), ...parseFormat(value, scalar) };
  }
  switch (kind) {
    case 'geopoint':
    case 'file':
    case 'richText':
      return { kind };
    case 'object': {
      const preview = value['preview'];
      return {
        kind,
        name: name(value['name']),
        fields: openFields(value['fields'], pending),
        ...parseTypeTitle(value['typeTitle']),
        ...parseTypeIcon(value['typeIcon']),
        ...(preview === undefined ? {} : { preview: parseRowPreview(preview) }),
        ...parseColumns(value['columns']),
      };
    }
    case 'image':
      return { kind, fields: openFields(value['fields'], pending) };
    case 'reference':
      return { kind, to: list(value['to']).map(name) };
    case 'array': {
      const of: RemoteType[] = [];
      for (const [index, member] of list(value['of']).entries()) {
        of.push(UNREAD);
        pending.push({ input: member, place: (type) => (of[index] = type) });
      }
      return { kind, of };
    }
    default:
      throw new Error('Unknown field type.');
  }
}

function openField(input: unknown, pending: Reading[]): RemoteSchemaField {
  const value = record(input);
  const required = value['required'];
  if (typeof required !== 'boolean') {
    throw new Error('Expected whether the field is required.');
  }
  const titleRef = parseOptionalMessageRef(value['titleRef']);
  const descriptionRef = parseOptionalMessageRef(value['descriptionRef']);
  const field: OpenField = {
    name: name(value['name']),
    required,
    rules: list(value['rules']).map(parseRemoteRule),
    title: text(value['title']),
    description: text(value['description']),
    type: UNREAD,
    ...parseReadOnly(value['readOnly']),
    ...(titleRef === undefined ? {} : { titleRef }),
    ...(descriptionRef === undefined ? {} : { descriptionRef }),
  };
  pending.push({ input: value['type'], place: (type) => (field.type = type) });
  assert(field.name.length > 0, 'A field has a name');
  return field;
}

export function parseRemoteValue(input: unknown): RemoteValue | undefined {
  return rebuildRemoteValue(input, remoteNode);
}

export function remoteNode(input: unknown): RemoteNode {
  if (input === null || input === undefined) {
    return { kind: 'leaf', value: undefined };
  }
  if (typeof input === 'string') {
    return { kind: 'leaf', value: input };
  }
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) {
      throw new Error('Expected a finite number.');
    }
    return { kind: 'leaf', value: input };
  }
  if (typeof input === 'boolean') {
    return { kind: 'leaf', value: input };
  }
  if (Array.isArray(input)) {
    return { kind: 'list', items: input };
  }
  const entries = Object.entries(record(input));
  if (entries.some(([key]) => !/^[A-Za-z0-9_$][\w$-]*$/.test(key))) {
    throw new Error('Invalid key in a value.');
  }
  return { kind: 'record', entries };
}

function parseReadOnly(input: unknown): { readonly readOnly?: RemoteReadOnly } {
  if (input === undefined) {
    return {};
  }
  const readOnly = READ_ONLY.find((candidate) => candidate === input);
  if (readOnly === undefined) {
    throw new Error('Invalid read-only rule.');
  }
  assert(READ_ONLY.includes(readOnly), 'A read-only rule is a known one');
  return { readOnly };
}

function parseAsset(value: Readonly<Record<string, unknown>>, kind: RemoteScalarKind): { readonly asset?: 'image' } {
  const asset = value['asset'];
  if (asset === undefined) {
    return {};
  }
  if (asset !== 'image' || kind !== 'string') {
    throw new Error('Invalid asset field.');
  }
  assert(kind === 'string', 'Only a string field names an asset');
  return { asset };
}

function parseVideo(value: Readonly<Record<string, unknown>>, kind: RemoteScalarKind): { readonly video?: RemoteVideo } {
  const video = value['video'];
  if (video === undefined) {
    return {};
  }
  if (kind !== 'string' || typeof video !== 'object' || video === null) {
    throw new Error('Invalid video field.');
  }
  return { video: { file: parseVideoFile(Reflect.get(video, 'file')) } };
}

function parseFormat(value: Readonly<Record<string, unknown>>, kind: RemoteScalarKind): { readonly format?: 'markdown' } {
  const format = value['format'];
  if (format === undefined) {
    return {};
  }
  if (format !== 'markdown' || kind !== 'text') {
    throw new Error('Invalid text format.');
  }
  assert(kind === 'text', 'Only a text field is written in a language');
  return { format };
}

const PREVIEW_PATH = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/;

function parseTypeTitle(input: unknown): { readonly typeTitle?: string } {
  return input === undefined ? {} : { typeTitle: text(input) };
}

function parseTypeIcon(input: unknown): { readonly typeIcon?: string } {
  if (input === undefined) {
    return {};
  }
  const typeIcon = text(input);
  if (!typeIcon.startsWith('<svg') || !typeIcon.endsWith('</svg>')) {
    throw new Error('Invalid type icon.');
  }
  return { typeIcon };
}

function parseColumns(input: unknown): { readonly columns?: number } {
  if (input === undefined) {
    return {};
  }
  if (input !== 2 && input !== 3 && input !== 4) {
    throw new Error('Invalid column count.');
  }
  assert(Number.isSafeInteger(input), 'A column count is whole');
  return { columns: input };
}

function parseRowPreview(input: unknown): RemoteRowPreview {
  const value = record(input);
  const path = (entry: unknown): string => {
    const written = text(entry);
    if (!PREVIEW_PATH.test(written)) {
      throw new Error('Invalid preview path.');
    }
    assert(!written.includes('..'), 'A preview path has no empty steps');
    return written;
  };
  const parts = list(value['parts']).map(path);
  return { title: value['title'] === undefined ? undefined : path(value['title']), parts };
}

function openFields(input: unknown, pending: Reading[]): RemoteSchemaField[] {
  const fields = list(input).map((field) => openField(field, pending));
  if (new Set(fields.map((field) => field.name)).size !== fields.length) {
    throw new Error('A field is named twice.');
  }
  return fields;
}

function parseOptions(input: unknown): RemoteOption[] {
  return list(input).map((option) => {
    const value = record(option);
    return {
      title: text(value['title']),
      value: text(value['value']),
      ...(value['imageFile'] === undefined ? {} : { imageFile: parseProjectFile(value['imageFile']) }),
    };
  });
}

export function parseProjectFile(input: unknown): string {
  const file = text(input);
  if (file.length === 0 || file.length > LIMITS.ipcPathCharsMax || file.startsWith('/') || file.includes('\\')) {
    throw new Error('Invalid document file.');
  }
  if (file.split('/').some((part) => part === '..' || part === '' || part.includes('\0'))) {
    throw new Error('Invalid document file.');
  }
  assert(!file.startsWith('/'), 'A document file is relative to its project');
  return file;
}

function name(input: unknown): string {
  const value = text(input);
  if (!NAME.test(value)) {
    throw new Error('Invalid field or type name.');
  }
  assert(value.length > 0, 'A name is never empty');
  return value;
}

function list(input: unknown): unknown[] {
  if (!Array.isArray(input)) {
    throw new Error('Expected a list.');
  }
  return input;
}

export function remoteObject(value: RemoteValue | undefined): { readonly [key: string]: RemoteValue } | undefined {
  if (value === undefined || typeof value !== 'object' || isRemoteList(value)) {
    return undefined;
  }
  return value;
}

export function remoteList(value: RemoteValue | undefined): readonly RemoteValue[] | undefined {
  return value !== undefined && isRemoteList(value) ? value : undefined;
}

function isRemoteList(value: RemoteValue): value is readonly RemoteValue[] {
  return Array.isArray(value);
}
