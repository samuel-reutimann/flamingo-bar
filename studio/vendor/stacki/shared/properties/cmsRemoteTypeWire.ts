
import { assert } from '../core/assert';
import type { RemoteDocument } from './cmsRemote';
import type { RemoteSchemaField, RemoteType } from './cmsRemoteSchema';

const INLINE_LEVELS = 16;

export type RemoteWireDocument = Omit<RemoteDocument, 'fields'> & {
  readonly fields: readonly unknown[];
  readonly typeTable?: readonly unknown[];
};

type Composite = Extract<RemoteType, { readonly kind: 'object' | 'image' | 'array' }>;

export function wireRemoteDocument(document: RemoteDocument): RemoteWireDocument {
  const tabled = tabledTypes(document.fields.map((field) => field.type));
  if (tabled.size === 0) {
    return document;
  }
  const indexes = new Map([...tabled].map((type, index) => [type, index]));
  const field = (each: RemoteSchemaField) => ({ ...each, type: child(each.type) });
  const child = (type: RemoteType): unknown => {
    const index = isComposite(type) ? indexes.get(type) : undefined;
    return index === undefined ? written(type) : { kind: 'ref', ref: index };
  };
  const written = (type: RemoteType): unknown => {
    if (!isComposite(type)) {
      return type;
    }
    return type.kind === 'array' ? { ...type, of: type.of.map(child) } : { ...type, fields: type.fields.map(field) };
  };
  return { ...document, fields: document.fields.map(field), typeTable: [...tabled].map(written) };
}

function tabledTypes(roots: readonly RemoteType[]): ReadonlySet<Composite> {
  const tabled = new Set<Composite>();
  const seen = new Set<Composite>();
  const pending = roots.map((type) => ({ type, level: 0 }));
  for (let at = 0; at < pending.length; at++) {
    const next = pending[at];
    assert(next !== undefined, 'A pending type is in bounds');
    const { type, level } = next;
    if (!isComposite(type)) {
      continue;
    }
    if (seen.has(type)) {
      tabled.add(type);
      continue;
    }
    seen.add(type);
    if (level > 0 && level % INLINE_LEVELS === 0) {
      tabled.add(type);
    }
    for (const inner of childTypes(type)) {
      pending.push({ type: inner, level: level + 1 });
    }
  }
  return tabled;
}

function childTypes(type: Composite): readonly RemoteType[] {
  return type.kind === 'array' ? type.of : type.fields.map((field) => field.type);
}

function isComposite(type: RemoteType): type is Composite {
  return type.kind === 'object' || type.kind === 'image' || type.kind === 'array';
}
