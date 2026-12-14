import { PLATFORM_LIMITS } from '../../core/limits';

export const SITE_SETTINGS_LIMITS = {
  examplesMax: 4,
  filesScannedMax: PLATFORM_LIMITS.arrayLengthMax,
  undoEntriesMax: 32,
  sourceCharsMax: PLATFORM_LIMITS.stringUnitsMax,
} as const satisfies Record<string, number>;
