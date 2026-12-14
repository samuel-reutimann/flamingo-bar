export const CONFIG_OPTIONS_LIMITS = {
  optionsMax: 256,
  pathSegmentsMax: 4,
  pathCharsMax: 128,
  undoEntriesMax: 32,
  synonymsMax: 12,
} as const satisfies Record<string, number>;
