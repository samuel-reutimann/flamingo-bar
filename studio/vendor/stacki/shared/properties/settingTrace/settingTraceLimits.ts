import { LIMITS, PLATFORM_LIMITS } from '../../core/limits';

export const SETTING_TRACE_LIMITS = {
  hopsMax: 256,
  filesReadMax: PLATFORM_LIMITS.arrayLengthMax,
  sourceCharsMax: PLATFORM_LIMITS.stringUnitsMax,
  pathSegmentsMax: PLATFORM_LIMITS.arrayLengthMax,
  keyCharsMax: PLATFORM_LIMITS.stringUnitsMax,
  labelCharsMax: PLATFORM_LIMITS.stringUnitsMax,
  filePathCharsMax: LIMITS.ipcPathCharsMax,
  valueCharsMax: PLATFORM_LIMITS.stringUnitsMax,
  literalCharsMax: PLATFORM_LIMITS.stringUnitsMax,
  summaryCharsMax: 200,
  envFilesMax: 6,
  undoEntriesMax: 32,
} as const satisfies Record<string, number>;
