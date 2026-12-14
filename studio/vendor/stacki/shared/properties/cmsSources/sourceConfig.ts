import { assert } from '../../core/assert';
import { LIMITS } from '../../core/limits';
import { err, ok, type Result } from '../../core/result';
import { FEED_LIMITS } from '../dataSources/feed/feedLimits';
import { FEED_ID_SOURCES, type FeedIdSource } from '../dataSources/feed/feedRead';
import { parseSheetLink } from './sheet/sheetLink';
import type { GeneratedSourceKind } from './sourceKinds';

export const SOURCE_CONFIG_LIMITS = {
  urlCharsMax: 2048,
  descriptorKeysMax: 16,
  feedItemsDefault: 50,
  feedItemsMax: FEED_LIMITS.itemsMax,
} as const satisfies Record<string, number>;

export const SOURCE_CONFIG_VERSION = 1;

export type TableDelimiter = 'comma' | 'semicolon' | 'tab' | 'pipe';
const DELIMITERS: readonly TableDelimiter[] = ['comma', 'semicolon', 'tab', 'pipe'];

export type TableHeader = 'first-row' | 'none';

export interface SourceHeaderSecret {
  readonly name: string;
  readonly env: string;
  readonly scheme: 'bearer' | 'plain';
}

export interface SourceParamSecret {
  readonly name: string;
  readonly env: string;
}

export type SourceConfig =
  | { readonly kind: 'csv-file'; readonly delimiter: TableDelimiter; readonly idColumn: string; readonly header: TableHeader }
  | {
      readonly kind: 'sheet-link';
      readonly url: string;
      readonly idColumn: string;
      readonly delimiter: TableDelimiter;
      readonly header: TableHeader;
      readonly snapshot: string | undefined;
    }
  | {
      readonly kind: 'rest-api';
      readonly url: string;
      readonly itemsPath: string;
      readonly idField: string;
      readonly headers: readonly SourceHeaderSecret[];
      readonly params: readonly SourceParamSecret[];
      readonly snapshot?: string;
    }
  | {
      readonly kind: 'rss-feed';
      readonly url: string;
      readonly itemsMax: number;
      readonly idFrom: FeedIdSource;
      readonly snapshot: string | undefined;
    };

export type SourceConfigProblem = 'not-stacki' | 'newer-version' | 'unknown-kind' | 'bad-field';

export function parseSourceConfig(input: unknown): Result<SourceConfig, SourceConfigProblem> {
  const value = plainRecord(input);
  if (value === undefined || value['stacki'] === undefined) {
    return err('not-stacki');
  }
  if (value['stacki'] !== SOURCE_CONFIG_VERSION) {
    return err(typeof value['stacki'] === 'number' && value['stacki'] > SOURCE_CONFIG_VERSION ? 'newer-version' : 'bad-field');
  }
  if (Object.keys(value).length > SOURCE_CONFIG_LIMITS.descriptorKeysMax) {
    return err('bad-field');
  }
  const kind = value['kind'];
  switch (kind) {
    case 'csv-file':
      return csvConfig(value);
    case 'sheet-link':
      return sheetConfig(value);
    case 'rest-api':
      return restConfig(value);
    case 'rss-feed':
      return feedConfig(value);
    default:
      return err('unknown-kind');
  }
}

export function configKind(config: SourceConfig): GeneratedSourceKind {
  return config.kind;
}

function csvConfig(value: Readonly<Record<string, unknown>>): Result<SourceConfig, SourceConfigProblem> {
  const delimiter = DELIMITERS.find((candidate) => candidate === value['delimiter']);
  const idColumn = givenText(value['idColumn']);
  const header = value['header'] ?? 'first-row';
  if (delimiter === undefined || idColumn === undefined) {
    return err('bad-field');
  }
  if (header !== 'first-row' && header !== 'none') {
    return err('bad-field');
  }
  return ok({ kind: 'csv-file', delimiter, idColumn, header });
}

function sheetConfig(value: Readonly<Record<string, unknown>>): Result<SourceConfig, SourceConfigProblem> {
  const url = httpsURL(value['url']);
  const idColumn = givenText(value['idColumn']);
  const delimiter = DELIMITERS.find((candidate) => candidate === (value['delimiter'] ?? 'comma'));
  const header = value['header'] ?? 'first-row';
  const snapshot = value['snapshot'] === undefined ? ok(undefined) : snapshotPath(value['snapshot']);
  if (url === undefined || idColumn === undefined || delimiter === undefined || !snapshot.ok) {
    return err('bad-field');
  }
  if (!parseSheetLink(url).ok) {
    return err('bad-field');
  }
  if (header !== 'first-row' && header !== 'none') {
    return err('bad-field');
  }
  return ok({ kind: 'sheet-link', url, idColumn, delimiter, header, snapshot: snapshot.value });
}

function snapshotPath(input: unknown): Result<string, 'bad-field'> {
  const path = boundedText(input, LIMITS.ipcPathCharsMax);
  if (path === undefined || !/\.csv$/i.test(path)) {
    return err('bad-field');
  }
  if (path.startsWith('/') || path.includes('\\') || path.split('/').some((part) => part === '' || part === '.' || part === '..')) {
    return err('bad-field');
  }
  return ok(path);
}

function restConfig(value: Readonly<Record<string, unknown>>): Result<SourceConfig, SourceConfigProblem> {
  const url = httpsURL(value['url']);
  const itemsPath = givenText(value['itemsPath'] ?? '', { emptyAllowed: true });
  const idField = givenText(value['idField']);
  const headers = headerList(value['headers'] ?? []);
  const params = paramList(value['params'] ?? []);
  if (url === undefined || itemsPath === undefined || idField === undefined || headers === undefined || params === undefined) {
    return err('bad-field');
  }
  const snapshot = value['snapshot'];
  if (snapshot === undefined) {
    return ok({ kind: 'rest-api', url, itemsPath, idField, headers, params });
  }
  const path = boundedText(snapshot, LIMITS.ipcPathCharsMax);
  if (path === undefined || !/^src\/data\/[A-Za-z0-9_-]{1,128}\.snapshot\.json$/.test(path)) {
    return err('bad-field');
  }
  return ok({ kind: 'rest-api', url, itemsPath, idField, headers, params, snapshot: path });
}

function paramList(input: unknown): readonly SourceParamSecret[] | undefined {
  if (!Array.isArray(input)) {
    return undefined;
  }
  const params: SourceParamSecret[] = [];
  for (const item of input) {
    const param = plainRecord(item);
    const name = givenText(param?.['name']);
    const env = givenText(param?.['env']);
    if (name === undefined || env === undefined || !/^[A-Za-z0-9_.~-]+$/.test(name)) {
      return undefined;
    }
    if (!/^[A-Z_][A-Z0-9_]*$/.test(env) || env.startsWith('PUBLIC_')) {
      return undefined;
    }
    params.push({ name, env });
  }
  assert(params.length === input.length, 'Every query key is kept');
  return params;
}

function feedConfig(value: Readonly<Record<string, unknown>>): Result<SourceConfig, SourceConfigProblem> {
  const url = httpsURL(value['url']);
  const itemsMax = value['itemsMax'] ?? SOURCE_CONFIG_LIMITS.feedItemsDefault;
  const idFrom = FEED_ID_SOURCES.find((source) => source === (value['idFrom'] ?? 'link'));
  const snapshot = value['snapshot'];
  if (url === undefined || idFrom === undefined) {
    return err('bad-field');
  }
  if (typeof itemsMax !== 'number' || !Number.isSafeInteger(itemsMax) || itemsMax < 1 || itemsMax > SOURCE_CONFIG_LIMITS.feedItemsMax) {
    return err('bad-field');
  }
  if (snapshot !== undefined && !isSnapshotPath(snapshot)) {
    return err('bad-field');
  }
  return ok({ kind: 'rss-feed', url, itemsMax, idFrom, snapshot });
}

export function isSnapshotPath(input: unknown): input is string {
  if (typeof input !== 'string' || input.length > LIMITS.ipcPathCharsMax) {
    return false;
  }
  return /^src\/(?:[\w.-]+\/)*[\w-][\w.-]*\.json$/.test(input) && !input.split('/').some((part) => part === '..' || part === '.');
}

function headerList(input: unknown): readonly SourceHeaderSecret[] | undefined {
  if (!Array.isArray(input)) {
    return undefined;
  }
  const headers: SourceHeaderSecret[] = [];
  for (const item of input) {
    const header = plainRecord(item);
    const name = givenText(header?.['name']);
    const env = givenText(header?.['env']);
    const scheme = header?.['scheme'];
    if (name === undefined || env === undefined) {
      return undefined;
    }
    if (scheme !== 'bearer' && scheme !== 'plain') {
      return undefined;
    }
    if (!/^[A-Z_][A-Z0-9_]*$/.test(env) || env.startsWith('PUBLIC_')) {
      return undefined;
    }
    headers.push({ name, env, scheme });
  }
  assert(headers.length === input.length, 'Every header is kept');
  return headers;
}

function plainRecord(input: unknown): Readonly<Record<string, unknown>> | undefined {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return undefined;
  }
  return Object.fromEntries(Object.entries(input));
}

function givenText(input: unknown, how: { readonly emptyAllowed?: boolean } = {}): string | undefined {
  if (typeof input !== 'string') {
    return undefined;
  }
  if (input.length === 0 && how.emptyAllowed !== true) {
    return undefined;
  }
  return input;
}

function boundedText(input: unknown, max: number): string | undefined {
  const value = givenText(input);
  return value === undefined || value.length > max ? undefined : value;
}

function httpsURL(input: unknown): string | undefined {
  const value = boundedText(input, SOURCE_CONFIG_LIMITS.urlCharsMax);
  if (value === undefined) {
    return undefined;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:') {
    return undefined;
  }
  if (url.username !== '' || url.password !== '') {
    return undefined;
  }
  return value;
}
