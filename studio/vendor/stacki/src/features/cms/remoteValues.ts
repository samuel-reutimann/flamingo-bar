import { remoteList, remoteObject, type RemoteSchemaField, type RemoteValue } from '../../../shared/properties/cmsRemoteSchema';
import { labelize } from './cmsSchema';

export function fieldTitle(field: Pick<RemoteSchemaField, 'name' | 'title'>): string {
  return field.title || labelize(field.name);
}

export function isEmptyValue(value: RemoteValue | undefined): boolean {
  const pending: (RemoteValue | undefined)[] = [value];
  while (pending.length > 0) {
    const next = pending.pop();
    if (next === undefined || (typeof next === 'string' && next.trim() === '')) {
      continue;
    }
    if (typeof next !== 'object') {
      return false;
    }
    const list = remoteList(next);
    if (list !== undefined) {
      if (list.length > 0) {
        return false;
      }
      continue;
    }
    const object = remoteObject(next) ?? {};
    if (typeof object['_ref'] === 'string' && object['_ref'] !== '') {
      return false;
    }
    for (const [key, entry] of Object.entries(object)) {
      if (!key.startsWith('_')) {
        pending.push(entry);
      }
    }
  }
  return true;
}

export function remoteKey(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 12);
}
