import { assert } from '../../shared/core/assert';
import { shortcutOfPress, type KeyPress } from '../../shared/properties/keyPress';
import { shortcutLabel } from '../lib/shortcutLabel';
import type { WrapperTag } from './wrapRules';

export const WRAP_SHORTCUTS = {
  'Mod+Alt+G': 'div',
  'Mod+Alt+A': 'a',
} as const satisfies Record<string, WrapperTag>;
export type WrapShortcut = keyof typeof WRAP_SHORTCUTS;

const WRAP_PREFIX = 'Mod+Alt+';

export function isWrapShortcut(text: string): text is WrapShortcut {
  return Object.keys(WRAP_SHORTCUTS).includes(text);
}

export function wrapTagOfPress(press: KeyPress): WrapperTag | undefined {
  const shortcut = shortcutOfPress(press);
  if (shortcut === undefined) {
    return undefined;
  }
  if (isWrapShortcut(shortcut)) {
    assert(press.altKey, 'wrapTagOfPress: a wrap chord holds Alt');
    assert(press.metaKey || press.ctrlKey, 'wrapTagOfPress: a wrap chord holds ⌘ or Ctrl');
    return WRAP_SHORTCUTS[shortcut];
  }
  return undefined;
}

export function wrapShortcutLabel(tag: WrapperTag, platform: NodeJS.Platform): string {
  const entry = Object.entries(WRAP_SHORTCUTS).find(([, wrapper]) => wrapper === tag);
  assert(entry !== undefined, `wrapShortcutLabel: ${tag} has a chord`);
  const letter = wrapLetter(entry[0]);
  return shortcutLabel(letter, 'primary-alt', platform);
}

export function wrapShortcutPress(shortcut: WrapShortcut, platform: NodeJS.Platform): KeyPress {
  const letter = wrapLetter(shortcut);
  const mac = platform === 'darwin';
  const press = { key: letter.toLowerCase(), code: `Key${letter}`, metaKey: mac, ctrlKey: !mac, altKey: true, shiftKey: false };
  assert(wrapTagOfPress(press) === WRAP_SHORTCUTS[shortcut], 'wrapShortcutPress: the replayed press reads back as its own chord');
  return press;
}

function wrapLetter(shortcut: string): string {
  assert(shortcut.startsWith(WRAP_PREFIX), `wrapLetter: ${shortcut} starts with ${WRAP_PREFIX}`);
  const letter = shortcut.slice(WRAP_PREFIX.length);
  assert(/^[A-Z]$/.test(letter), `wrapLetter: ${shortcut} ends in one capital letter`);
  return letter;
}
