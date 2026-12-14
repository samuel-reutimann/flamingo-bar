import { PLATFORM_LIMITS } from '../core/limits';

export const TEMPLATE_CODE_LIMITS = {
  sourceCharsMax: PLATFORM_LIMITS.stringUnitsMax,
  nodesVisitedMax: PLATFORM_LIMITS.arrayLengthMax,
  statementsMax: PLATFORM_LIMITS.arrayLengthMax,
  namesMax: PLATFORM_LIMITS.arrayLengthMax,
  markupRootsMax: PLATFORM_LIMITS.arrayLengthMax,
  valueCharsMax: 200,
  cacheEntriesMax: 256,
} as const satisfies Record<string, number>;

export type TemplateCodeKind = 'text' | 'number' | 'boolean' | 'list' | 'object' | 'value';

export interface TemplateCodeName {
  readonly name: string;
  readonly kind: TemplateCodeKind;
  readonly type?: string;
  readonly value?: string;
}

export type TemplateCodeShape = 'before' | 'around';

export interface TemplateCode {
  readonly code: string;
  readonly from: number;
  readonly to: number;
  readonly names: readonly TemplateCodeName[];
  readonly shape: TemplateCodeShape;
}

export type TemplateCodeHost = 'loop' | 'guarded-loop' | 'expression';
