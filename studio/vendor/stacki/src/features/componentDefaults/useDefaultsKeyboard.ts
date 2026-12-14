import { useEffect } from 'react';
import type { KeyPress } from '../../../shared/properties/keyPress';
import { wrapTagOfPress } from '../../editor/wrapShortcuts';
import type { useDefaultsCanvas } from './useDefaultsCanvas';

export function useDefaultsKeyboard(
  canvas: ReturnType<typeof useDefaultsCanvas>,
  selection: { readonly selected: string | undefined; readonly root: string | undefined },
): void {
  useEffect(() => {
    if (canvas.state.kind === 'idle') {
      return;
    }
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) {
        return;
      }
      if (document.querySelector('[role="dialog"], dialog[open], [role="menu"], [role="listbox"]')) {
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        void canvas.run('done');
        return;
      }
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable=true], .cm-editor')) {
        return;
      }
      if (selection.root === undefined || selection.selected !== selection.root) {
        return;
      }
      if (isRootStructureKey(event)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [canvas, selection]);
}

export function isRootStructureKey(press: KeyPress): boolean {
  if (press.key === 'Delete' || press.key === 'Backspace') {
    return true;
  }
  if (wrapTagOfPress(press) !== undefined) {
    return true;
  }
  return (press.metaKey || press.ctrlKey) && ['d', 'x'].includes(press.key.toLowerCase());
}
