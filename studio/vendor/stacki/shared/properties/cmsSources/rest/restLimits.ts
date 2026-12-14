export const REST_SOURCE_LIMITS = {
  bodyBytesMax: 8 * 1024 * 1024,
  jsonDepthMax: 64,
  previewRowsMax: 20,
  previewCellCharsMax: 200,
  fieldPathSegmentsMax: 2,
  keyNameCharsMax: 64,
  keyValueCharsMax: 4096,
  requestTimeoutMs: 15_000,
  redirectsMax: 3,
} as const satisfies Record<string, number>;

export const UNSAFE_KEYS: readonly string[] = ['__proto__', 'constructor', 'prototype'];

export function isUnsafeKey(key: string): boolean {
  return UNSAFE_KEYS.includes(key);
}
