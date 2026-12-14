
export function prefixSections(names: readonly string[]): {
  loose: string[];
  sections: Map<string, string[]>;
} {
  const nameSet = new Set(names);
  const counts = new Map<string, number>();
  for (const name of names) {
    const body = name.replace(/^--/, '');
    const parts = body.split('-');
    for (let at = 1; at < parts.length; at++) {
      const prefix = parts.slice(0, at).join('-');
      if (nameSet.has(`--${prefix}`)) {
        continue;
      }
      counts.set(prefix, (counts.get(prefix) || 0) + 1);
    }
  }

  const qualifies = (prefix: string): boolean => (counts.get(prefix) || 0) >= 2;
  const assigned = new Map<string, string[]>();
  const loose: string[] = [];
  for (const name of names) {
    const body = name.replace(/^--/, '');
    const parts = body.split('-');
    let chosen: string | undefined = undefined;
    for (let at = 1; at < parts.length; at++) {
      const prefix = parts.slice(0, at).join('-');
      if (qualifies(prefix)) {
        chosen = prefix;
      }
    }
    if (!chosen) {
      loose.push(name);
      continue;
    }
    const group = assigned.get(chosen);
    if (group) {
      group.push(name);
    } else {
      assigned.set(chosen, [name]);
    }
  }

  const sections = new Map<string, string[]>();
  const orphans = new Set<string>();
  for (const [prefix, group] of assigned) {
    if (group.length >= 2) {
      sections.set(prefix, group);
    } else {
      group.forEach((name) => orphans.add(name));
    }
  }
  const mainList = names.filter((name) => loose.includes(name) || orphans.has(name));
  return { loose: mainList, sections };
}

export const shortLabel = (name: string, prefix?: string): string => {
  const body = name.replace(/^--/, '');
  return prefix && body.startsWith(`${prefix}-`) ? body.slice(prefix.length + 1) : body;
};

export interface NameBlock {
  readonly title: string | undefined;
  readonly names: readonly string[];
}

export function arrangeNames(names: readonly string[], shown: ReadonlySet<string>): readonly NameBlock[] {
  const { loose, sections } = prefixSections(names);
  if (sections.size === 0) {
    return [{ title: undefined, names: names.filter((name) => shown.has(name)) }].filter((block) => block.names.length > 0);
  }
  const blocks: NameBlock[] = [{ title: undefined, names: loose.filter((name) => shown.has(name)) }];
  for (const [prefix, members] of sections) {
    blocks.push({ title: prefix, names: members.filter((name) => shown.has(name)) });
  }
  return blocks.filter((block) => block.names.length > 0);
}

const VARIABLE_REFERENCE = /var\(\s*(--[\w-]+)\s*(?:,([^()]*(?:\([^()]*\)[^()]*)*))?\)/g;
const REFERENCED_NAME = /var\(\s*(--[\w-]+)/g;
const SUBSTITUTION_CHARS_MAX = 2 * 1024 * 1024;

export function substituteVariables(value: string, lookup: (name: string) => string | undefined): string {
  const resolved = new Map<string, string>();
  const open = new Set<string>();
  const waiting = [...referencedNames(value)];
  for (let name = waiting.at(-1); name !== undefined; name = waiting.at(-1)) {
    const own = lookup(name);
    if (own === undefined || resolved.has(name)) {
      waiting.pop();
      continue;
    }
    if (!open.has(name)) {
      open.add(name);
      const unread = referencedNames(own).filter((next) => !resolved.has(next) && !open.has(next) && lookup(next) !== undefined);
      if (unread.length > 0) {
        for (const next of unread) {
          waiting.push(next);
        }
        continue;
      }
    }
    waiting.pop();
    open.delete(name);
    resolved.set(name, expandReferences(own, resolved, lookup));
  }
  return expandReferences(value, resolved, lookup);
}

function referencedNames(value: string): readonly string[] {
  return Array.from(value.matchAll(REFERENCED_NAME), (match) => match[1] ?? '');
}

function expandReferences(value: string, resolved: ReadonlyMap<string, string>, lookup: (name: string) => string | undefined): string {
  let current = value;
  for (let pass = referencedNames(value).length; pass > 0; pass -= 1) {
    let size = current.length;
    const next = current.replace(VARIABLE_REFERENCE, (whole: string, name: string, fallback: string | undefined) => {
      const replacement = lookup(name) === undefined ? (fallback?.trim() ?? whole) : (resolved.get(name) ?? whole);
      size += replacement.length - whole.length;
      return size > SUBSTITUTION_CHARS_MAX ? whole : replacement;
    });
    if (next === current) {
      break;
    }
    current = next;
  }
  return current;
}
