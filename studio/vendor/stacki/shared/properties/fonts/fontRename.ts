import { assert } from '../../core/assert';
import { err, ok, type Result } from '../../core/result';
import { isCssVariable, isFamilyName } from './fontNames';

export const RENAME_REFUSALS = ['empty', 'shape', 'unchanged', 'taken'] as const;
export type RenameRefusal = (typeof RENAME_REFUSALS)[number];

const NEW_VARIABLE = /^--[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isNewFontVariable(value: string): boolean {
  return NEW_VARIABLE.test(value) && isCssVariable(value);
}

export function variableDraft(typed: string): string {
  const trimmed = typed.trim();
  return trimmed.length === 0 || trimmed.startsWith('--') ? trimmed : `--${trimmed}`;
}

export function checkVariableRename(typed: string, current: string, taken: ReadonlySet<string>): Result<string, RenameRefusal> {
  assert(isCssVariable(current), 'A font being renamed has a CSS variable');
  const draft = variableDraft(typed);
  if (draft.length === 0 || draft === '--') {
    return err('empty');
  }
  if (draft === current) {
    return err('unchanged');
  }
  if (!isNewFontVariable(draft)) {
    return err('shape');
  }
  if (taken.has(draft)) {
    return err('taken');
  }
  assert(draft.startsWith('--'), 'A checked variable is a custom property');
  return ok(draft);
}

export function checkFamilyRename(typed: string, current: string, others: readonly string[]): Result<string, RenameRefusal> {
  const draft = typed.trim();
  if (draft.length === 0) {
    return err('empty');
  }
  if (draft === current) {
    return err('unchanged');
  }
  if (!isFamilyName(draft)) {
    return err('shape');
  }
  const lower = draft.toLowerCase();
  if (others.some((name) => name.toLowerCase() === lower)) {
    return err('taken');
  }
  return ok(draft);
}
