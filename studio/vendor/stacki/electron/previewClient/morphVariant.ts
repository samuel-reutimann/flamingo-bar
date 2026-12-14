
import { assert } from '../../shared/core/assert';
import { parseVariantMessage, VARIANT_HEADER, variantHeaderValue, type VariantOverride } from '../../shared/page/variantOverride';

export const VARIANT_PREVIEW_LIMITS = {
  rendersMax: 32,
  holdMs: 2_500,
} as const;

export interface VariantPreviewHost {
  readonly paint: (html: string) => void;
  readonly restore: () => void;
  readonly supersede?: () => void;
  readonly schedule?: (delayMs: number, run: () => void) => () => void;
}

const timerSchedule = (delayMs: number, run: () => void): (() => void) => {
  const timer = setTimeout(run, delayMs);
  return () => clearTimeout(timer);
};

export function createVariantPreview(host: VariantPreviewHost) {
  const renders = new Map<string, string>();
  let generation = 0;
  let shown = false;
  let current: string | undefined;
  let endHold: (() => void) | undefined;
  const schedule = host.schedule ?? timerSchedule;
  const dropHold = (): void => {
    endHold?.();
    endHold = undefined;
  };
  let flight: { readonly header: string; readonly abort: AbortController; asked: number } | undefined;
  let waiting: string | undefined;
  let queued: string[] = [];
  let ahead: { readonly header: string; readonly abort: AbortController } | undefined;
  let edition = 0;
  const render = (header: string, abort: AbortController): Promise<string | undefined> => {
    const asked = edition;
    return fetch(location.href, { cache: 'no-store', headers: { [VARIANT_HEADER]: header }, signal: abort.signal })
      .then((response) => (response.ok ? response.text() : undefined))
      .then((html) => {
        if (html === undefined) {
          return undefined;
        }
        if (abort.signal.aborted) {
          return undefined;
        }
        if (asked === edition && renders.size < VARIANT_PREVIEW_LIMITS.rendersMax) {
          renders.set(header, html);
        }
        return html;
      })
      .catch(() => undefined);
  };
  const paint = (html: string): void => {
    shown = true;
    host.paint(html);
  };
  // eslint-disable-next-line stacki/bounded-recursion -- Event re-entry after a render lands, one at a time; the queue only shrinks.
  const renderAhead = (): void => {
    if (ahead !== undefined || flight !== undefined) {
      return;
    }
    while (queued.length > 0 && renders.size < VARIANT_PREVIEW_LIMITS.rendersMax) {
      const header = queued.shift();
      if (header === undefined || renders.has(header)) {
        continue;
      }
      const trip = { header, abort: new AbortController() };
      ahead = trip;
      void render(header, trip.abort).then((html) => {
        if (ahead !== trip) {
          return;
        }
        ahead = undefined;
        if (html !== undefined && current === header) {
          paint(html);
        }
        renderAhead();
      });
      return;
    }
  };
  const fly = (header: string, landed: () => void): void => {
    assert(flight === undefined, 'variant preview: one render on its way at most');
    const abort = new AbortController();
    const trip = { header, abort, asked: generation };
    flight = trip;
    void render(header, abort).then((html) => {
      if (flight !== trip) {
        return;
      }
      if (html !== undefined && trip.asked === generation) {
        paint(html);
      }
      flight = undefined;
      landed();
    });
  };
  const flyWaiting = (): void => {
    const next = waiting;
    waiting = undefined;
    if (next === undefined) {
      renderAhead();
      return;
    }
    assert(next === current, 'variant preview: only the option on show waits');
    fly(next, flyWaiting);
  };
  const land = (): void => {
    waiting = undefined;
    flight?.abort.abort();
    flight = undefined;
    queued = [];
    ahead?.abort.abort();
    ahead = undefined;
  };

  const end = (): void => {
    dropHold();
    land();
    generation++;
    current = undefined;
    renders.clear();
    if (shown) {
      shown = false;
      host.restore();
    }
  };

  const show = (override: VariantOverride): void => {
    dropHold();
    generation++;
    const header = variantHeaderValue(override);
    current = header;
    const cached = renders.get(header);
    if (cached !== undefined) {
      waiting = undefined;
      paint(cached);
      return;
    }
    if (ahead?.header === header) {
      waiting = undefined;
      return;
    }
    if (flight === undefined) {
      fly(header, flyWaiting);
      return;
    }
    if (flight.header === header) {
      flight.asked = generation;
      waiting = undefined;
    } else {
      waiting = header;
    }
    assert(waiting === undefined || waiting === current, 'variant preview: only the option on show waits');
  };

  return {
    receive(data: unknown): boolean {
      const message = parseVariantMessage(data);
      if (message === undefined) {
        return false;
      }
      switch (message.kind) {
        case 'prefetch':
          queued = message.overrides.map(variantHeaderValue);
          renderAhead();
          return true;
        case 'show':
          show(message.override);
          return true;
        case 'cancel':
          end();
          return true;
        case 'commit':
          assert(current !== undefined || !shown, 'a preview on show has its override');
          queued = [];
          if (current !== undefined) {
            dropHold();
            host.supersede?.();
            endHold = schedule(VARIANT_PREVIEW_LIMITS.holdMs, () => {
              endHold = undefined;
              end();
            });
          }
          return true;
        default: {
          const exhaustive: never = message;
          return exhaustive;
        }
      }
    },
    headers(): Readonly<Record<string, string>> {
      return current === undefined ? {} : { [VARIANT_HEADER]: current };
    },
    forget(): void {
      edition++;
      renders.clear();
    },
  };
}
