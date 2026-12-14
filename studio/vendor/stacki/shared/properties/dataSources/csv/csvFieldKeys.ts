
import { assert } from '../../../core/assert';

export function csvFieldKeyOf(name: string): string {
  const words = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '');
  const key = words.map((word, index) => (index === 0 ? word.toLowerCase() : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())).join('');
  if (key === '') {
    return 'column';
  }
  return /^\p{N}/u.test(key) ? `column${key}` : key;
}

export function csvFieldKeys(names: readonly string[]): readonly string[] {
  const taken = new Set<string>();
  const reached = new Map<string, number>();
  const keys = names.map((name) => {
    const base = csvFieldKeyOf(name);
    let key = base;
    for (let suffix = reached.get(base) ?? 2; taken.has(key) && suffix <= names.length + 1; suffix += 1) {
      key = `${base}${suffix}`;
      reached.set(base, suffix);
    }
    taken.add(key);
    return key;
  });
  assert(taken.size === keys.length, 'csvFieldKeys: every key is unique');
  return keys;
}

export function csvSlugOf(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}
