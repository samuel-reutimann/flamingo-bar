import { assert } from '../core/assert';
import { toArray, toRecord } from '../core/record';

export const AUDIT_IGNORES_FILE = '.stacki/audits.json';

export interface AuditIgnore {
  readonly id: string;
  readonly reason: string | undefined;
}

export interface AuditIgnoredPage {
  readonly file: string;
  readonly reason: string | undefined;
}

export const AUDIT_SETTING_PRIORITIES = ['high', 'medium', 'low'] as const;
export type AuditSettingPriority = (typeof AUDIT_SETTING_PRIORITIES)[number];

export interface AuditCheckSetting {
  readonly enabled: boolean;
  readonly priority: AuditSettingPriority | undefined;
}

export interface AuditFile {
  readonly version: 2;
  readonly ignored: readonly AuditIgnore[];
  readonly ignoredPages: readonly AuditIgnoredPage[];
  readonly checks: Readonly<Record<string, AuditCheckSetting>>;
  readonly retiredCustomAudits?: true;
}

export type AuditIgnores = AuditFile;

export const EMPTY_AUDIT_IGNORES: AuditFile = {
  version: 2,
  ignored: [],
  ignoredPages: [],
  checks: {},
};

export function hasRetiredCustomAudits(file: Pick<AuditFile, 'retiredCustomAudits'>): boolean {
  return file.retiredCustomAudits === true;
}

const LIVE_FIELDS = ['version', 'ignored', 'ignoredPages', 'checks'] as const;
const RETIRED_FIELDS = ['tokens', 'placeholders', 'customAudits'] as const;

function customAuditsHoldAny(raw: unknown): boolean {
  if (raw === undefined) {
    return false;
  }
  if (Array.isArray(raw)) {
    return raw.length > 0;
  }
  return true;
}

export function parseAuditIgnores(input: unknown): AuditFile {
  const value = toRecord(input);
  if (value === undefined) {
    throw new Error('Audit ignores: expected an object');
  }
  for (const key of Object.keys(value)) {
    if (LIVE_FIELDS.some((field) => field === key)) {
      continue;
    }
    if (RETIRED_FIELDS.some((field) => field === key)) {
      continue;
    }
    throw new Error(`Audit ignores: unknown field "${key}"`);
  }
  const version = value['version'];
  if (version !== 1 && version !== 2) {
    throw new Error('Audit ignores: unsupported version');
  }
  if (version === 1 && value['checks'] !== undefined) {
    throw new Error('Audit ignores: settings need version 2');
  }
  const list = toArray(value['ignored']);
  if (list === undefined) {
    throw new Error('Audit ignores.ignored: expected an array');
  }
  const ignored = list.map((entry, index) => parseAuditIgnore(entry, index));
  if (new Set(ignored.map((entry) => entry.id)).size !== ignored.length) {
    throw new Error('Audit ignores.ignored: an id is listed twice');
  }
  return {
    version: 2,
    ignored,
    ignoredPages: parseIgnoredPages(value['ignoredPages']),
    checks: value['checks'] === undefined ? {} : parseChecks(value['checks']),
    ...(customAuditsHoldAny(value['customAudits']) ? { retiredCustomAudits: true } : {}),
  };
}

function parseIgnoredPages(input: unknown): readonly AuditIgnoredPage[] {
  if (input === undefined) {
    return [];
  }
  const list = toArray(input);
  if (list === undefined) {
    throw new Error('Audit ignores.ignoredPages: expected an array');
  }
  const pages = list.map((entry, index): AuditIgnoredPage => {
    const where = `Audit ignores.ignoredPages[${index}]`;
    const value = toRecord(entry);
    if (value === undefined) {
      throw new Error(`${where}: expected an object`);
    }
    for (const key of Object.keys(value)) {
      if (key !== 'file' && key !== 'reason') {
        throw new Error(`${where}: unknown field "${key}"`);
      }
    }
    const file = value['file'];
    if (typeof file !== 'string' || file.length === 0 || file.startsWith('/')) {
      throw new Error(`${where}.file: expected a project-relative path`);
    }
    return { file, reason: parseReason(value['reason'], where) };
  });
  if (new Set(pages.map((page) => page.file)).size !== pages.length) {
    throw new Error('Audit ignores.ignoredPages: a file is listed twice');
  }
  return pages;
}

function parseAuditIgnore(input: unknown, index: number): AuditIgnore {
  assert(Number.isSafeInteger(index), 'parseAuditIgnore: an index is an integer');
  const where = `Audit ignores.ignored[${index}]`;
  const value = toRecord(input);
  if (value === undefined) {
    throw new Error(`${where}: expected an object`);
  }
  for (const key of Object.keys(value)) {
    if (key !== 'id' && key !== 'reason') {
      throw new Error(`${where}: unknown field "${key}"`);
    }
  }
  const id = value['id'];
  if (typeof id !== 'string' || id.length === 0) {
    throw new Error(`${where}.id: expected a non-empty string`);
  }
  return { id, reason: parseReason(value['reason'], where) };
}

function parseReason(input: unknown, where: string): string | undefined {
  if (input === undefined) {
    return undefined;
  }
  if (typeof input !== 'string' || input.trim().length === 0) {
    throw new Error(`${where}.reason: expected a non-empty string when present`);
  }
  return input;
}

function parseChecks(input: unknown): Readonly<Record<string, AuditCheckSetting>> {
  const value = toRecord(input);
  if (value === undefined) {
    throw new Error('Audit settings.checks: expected an object');
  }
  const entries = Object.entries(value);
  const checks: Record<string, AuditCheckSetting> = {};
  for (const [id, raw] of entries) {
    const where = `Audit settings.checks.${id}`;
    if (!/^[a-z0-9-]{1,40}$/.test(id)) {
      throw new Error(`${where}: not a check id`);
    }
    const setting = toRecord(raw);
    if (setting === undefined) {
      throw new Error(`${where}: expected an object`);
    }
    for (const key of Object.keys(setting)) {
      if (key !== 'enabled' && key !== 'priority') {
        throw new Error(`${where}: unknown field "${key}"`);
      }
    }
    const enabled = setting['enabled'] ?? true;
    if (typeof enabled !== 'boolean') {
      throw new Error(`${where}.enabled: expected a boolean`);
    }
    const priority = setting['priority'];
    const known = AUDIT_SETTING_PRIORITIES.find((candidate) => candidate === priority);
    if (priority !== undefined && known === undefined) {
      throw new Error(`${where}.priority: expected high, medium or low`);
    }
    checks[id] = { enabled, priority: known };
  }
  return checks;
}

export function parseAuditIgnoresSource(source: string | undefined): AuditFile {
  if (source === undefined) {
    return EMPTY_AUDIT_IGNORES;
  }
  const input: unknown = JSON.parse(source);
  return parseAuditIgnores(input);
}

export function serializeAuditIgnores(value: AuditFile): string {
  const body = {
    version: 2,
    ignored: value.ignored.map((entry) => ({ id: entry.id, ...reasonField(entry.reason) })),
    ...(value.ignoredPages.length === 0 ? {} : { ignoredPages: value.ignoredPages.map((page) => ({ file: page.file, ...reasonField(page.reason) })) }),
    ...(Object.keys(value.checks).length === 0 ? {} : { checks: serializedChecks(value.checks) }),
  };
  const text = `${JSON.stringify(body, undefined, 2)}\n`;
  assert(parseAuditIgnoresSource(text).ignored.length === value.ignored.length, 'serializeAuditIgnores: what is written reads back');
  return text;
}

function reasonField(reason: string | undefined): { readonly reason?: string } {
  return reason === undefined ? {} : { reason };
}

function serializedChecks(checks: Readonly<Record<string, AuditCheckSetting>>): Record<string, { enabled?: boolean; priority?: AuditSettingPriority }> {
  const out: Record<string, { enabled?: boolean; priority?: AuditSettingPriority }> = {};
  for (const [id, setting] of Object.entries(checks)) {
    out[id] = { ...(setting.enabled ? {} : { enabled: false }), ...(setting.priority === undefined ? {} : { priority: setting.priority }) };
  }
  return out;
}

export function withIgnore(value: AuditFile, entry: AuditIgnore): AuditFile {
  assert(entry.id.length > 0, 'withIgnore: an entry has an id');
  const kept = value.ignored.filter((existing) => existing.id !== entry.id);
  const next = { ...value, ignored: [...kept, { id: entry.id, reason: cleanReason(entry.reason) }] };
  assert(next.ignored.length <= value.ignored.length + 1, 'withIgnore: adds at most one entry');
  return next;
}

export function withIgnoredPage(value: AuditFile, entry: AuditIgnoredPage): AuditFile {
  assert(entry.file.length > 0, 'withIgnoredPage: an entry has a file');
  const kept = value.ignoredPages.filter((existing) => existing.file !== entry.file);
  const next = { ...value, ignoredPages: [...kept, { file: entry.file, reason: cleanReason(entry.reason) }] };
  assert(next.ignoredPages.length <= value.ignoredPages.length + 1, 'withIgnoredPage: adds at most one entry');
  return next;
}

function cleanReason(reason: string | undefined): string | undefined {
  const trimmed = reason?.trim() ?? '';
  return trimmed.length === 0 ? undefined : trimmed;
}

export function withoutIgnoredPage(value: AuditFile, file: string): AuditFile {
  const ignoredPages = value.ignoredPages.filter((entry) => entry.file !== file);
  assert(ignoredPages.length >= value.ignoredPages.length - 1, 'withoutIgnoredPage: removes at most one entry');
  return { ...value, ignoredPages };
}

export function withoutAnyIgnores(value: AuditFile): AuditFile {
  return { ...value, ignored: [], ignoredPages: [] };
}

export function withoutIgnore(value: AuditFile, id: string): AuditFile {
  const ignored = value.ignored.filter((entry) => entry.id !== id);
  assert(ignored.length >= value.ignored.length - 1, 'withoutIgnore: removes at most one entry');
  return { ...value, ignored };
}

export function withCheckSetting(value: AuditFile, id: string, setting: AuditCheckSetting): AuditFile {
  assert(/^[a-z0-9-]{1,40}$/.test(id), 'withCheckSetting: a check id');
  const checks = { ...value.checks };
  if (setting.enabled && setting.priority === undefined) {
    delete checks[id];
  } else {
    checks[id] = setting;
  }
  return { ...value, checks };
}
