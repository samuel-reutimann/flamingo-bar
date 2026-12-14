import { assert } from '../core/assert';

export function identifierMentionSource(name: string): string {
  assert(name.length > 0, 'identifierMention: a name is not empty');
  return `(?<![\\w$])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w$])`;
}

export function identifierMention(name: string): RegExp {
  return new RegExp(identifierMentionSource(name));
}
