
export type HeightLoop =
  | { readonly kind: 'following'; readonly viewportPx: number; readonly pagePx: number; readonly run: Run | undefined }
  | { readonly kind: 'testing'; readonly basePx: number; readonly grownPx: number }
  | { readonly kind: 'held'; readonly heightPx: number };

interface Run {
  readonly steps: number;
  readonly excessPx: number;
  readonly basePx: number;
}

export interface HeightSample {
  readonly viewportPx: number;
  readonly pagePx: number;
  readonly settled: boolean;
}

export const HEIGHT_LOOP_STEPS = 8;
const ROUNDING_PX = 1;

export const HEIGHT_LOOP_START: HeightLoop = { kind: 'following', viewportPx: 0, pagePx: 0, run: undefined };

export function heightToReport(state: HeightLoop, pagePx: number): number {
  if (state.kind === 'held') {
    return state.heightPx;
  }
  return state.kind === 'testing' ? state.basePx : pagePx;
}

export function nextHeightLoop(state: HeightLoop, sample: HeightSample): HeightLoop {
  if (state.kind === 'held') {
    return state;
  }
  if (state.kind === 'testing') {
    return judge(state, sample);
  }
  const following = { kind: 'following', viewportPx: sample.viewportPx, pagePx: sample.pagePx } as const;
  if (sample.viewportPx === state.viewportPx) {
    return { ...following, run: state.run };
  }
  const followed = Math.abs(sample.viewportPx - state.pagePx) <= ROUNDING_PX;
  const excessPx = sample.pagePx - sample.viewportPx;
  if (!followed || excessPx <= ROUNDING_PX) {
    return { ...following, run: undefined };
  }
  const previous = state.run;
  const continues = previous !== undefined && excessPx >= previous.excessPx - ROUNDING_PX;
  const run: Run = continues ? { steps: previous.steps + 1, excessPx, basePx: previous.basePx } : { steps: 1, excessPx, basePx: state.pagePx };
  if (run.steps < HEIGHT_LOOP_STEPS) {
    return { ...following, run };
  }
  return { kind: 'testing', basePx: run.basePx, grownPx: sample.pagePx };
}

function judge(state: Extract<HeightLoop, { kind: 'testing' }>, sample: HeightSample): HeightLoop {
  if (Math.abs(sample.viewportPx - state.basePx) > ROUNDING_PX) {
    return state;
  }
  if (sample.pagePx < state.grownPx - Math.floor((state.grownPx - state.basePx) / 2)) {
    return { kind: 'held', heightPx: state.basePx };
  }
  if (!sample.settled) {
    return state;
  }
  return { kind: 'following', viewportPx: sample.viewportPx, pagePx: sample.pagePx, run: undefined };
}
