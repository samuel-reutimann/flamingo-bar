
export const CSV_LIMITS = {
  sniffCharsMax: 64 * 1024,
  sniffRecordsMax: 50,
  longTextCharsMin: 200,
  loaderSourceBytesMax: 16 * 1024,
} as const satisfies Record<string, number>;
