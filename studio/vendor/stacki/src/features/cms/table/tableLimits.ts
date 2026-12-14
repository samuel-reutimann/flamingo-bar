
export const TABLE_LIMITS = {
  overscanRows: 8,
  drawnRowsMax: 160,
  widthPxMin: 72,
  widthPxMax: 800,
  rowHeightPx: 36,
  rowHeightTouchPx: 48,
  rowHeightMediumPx: 60,
  rowHeightTallPx: 100,
  fitCellsMax: 400,
  readsInFlightMax: 4,
  readsQueuedMax: 160,
  previewCharsMax: 160,
  previewSourceCharsMax: 2_000,
  previewChipsMax: 3,
} as const satisfies Record<string, number>;
