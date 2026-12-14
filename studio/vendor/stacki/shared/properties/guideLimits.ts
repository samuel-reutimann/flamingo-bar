import { PLATFORM_LIMITS } from '../core/limits';

export const GUIDE_LIMITS = {
  columnPickMax: 32,
  columnPickMin: 2,
  colorCharsMax: PLATFORM_LIMITS.stringUnitsMax,
  lengthPxMax: 100_000,
  lengthRemMax: 6_000,
  opacityMax: 0.2,
  opacityMin: 0.06,
  opacityStep: 0.01,
  rootFontPxMax: 1_000,
  variableCharsMax: PLATFORM_LIMITS.stringUnitsMax,
  variablesMax: 5,
} as const satisfies Record<string, number>;
