/* eslint-disable stacki/no-null -- React hands a ref callback null when its element unmounts, and the DOM answers null for no parent. */
import { useCallback, useEffect, useState } from 'react';
import { assert } from '../../shared/core/assert';

export const SLICE_ROOT_MARGIN_PX = 600;

export function firstSliceCount(total: number, batch: number): number {
  assert(batch >= 1, 'firstSliceCount: a batch draws at least one row');
  return Math.min(total, batch);
}

export function nextSliceCount(shown: number, total: number, batch: number): number {
  assert(Number.isSafeInteger(shown), 'nextSliceCount: a count of rows');
  assert(shown >= 0, 'nextSliceCount: a count of rows');
  assert(batch >= 1, 'nextSliceCount: a batch draws at least one row');
  const next = Math.min(shown + batch, total);
  assert(next <= total, 'nextSliceCount: never more rows than the list');
  return next;
}

export interface GrowingSlice {
  readonly shown: number;
  readonly more: boolean;
  readonly rootRef: (element: HTMLElement | null) => void;
  readonly sentinelRef: (element: HTMLElement | null) => void;
  readonly reveal: (count: number) => void;
}

export function useGrowingSlice(listKey: string, total: number, batch: number): GrowingSlice {
  const [slice, setSlice] = useState({ key: listKey, shown: batch });
  if (slice.key !== listKey) {
    setSlice({ key: listKey, shown: batch });
  }
  const wanted = slice.key === listKey ? slice.shown : batch;
  const shown = Math.min(total, Math.max(wanted, batch));
  const more = shown < total;
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const [sentinel, setSentinel] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!more || root === null || sentinel === null) {
      return undefined;
    }
    if (typeof IntersectionObserver === 'undefined') {
      setSlice({ key: listKey, shown: total });
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSlice({ key: listKey, shown: nextSliceCount(shown, total, batch) });
        }
      },
      { root, rootMargin: `0px 0px ${String(SLICE_ROOT_MARGIN_PX)}px 0px`, threshold: 0 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [more, shown, total, batch, listKey, root, sentinel]);
  const reveal = useCallback(
    (count: number) => {
      setSlice((current) => (current.key === listKey && current.shown >= count ? current : { key: listKey, shown: Math.ceil(count / batch) * batch }));
    },
    [listKey, batch],
  );
  return { shown, more, rootRef: setRoot, sentinelRef: setSentinel, reveal };
}

function scrollBoxOf(element: HTMLElement): HTMLElement {
  for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) {
    const overflow = parent.ownerDocument.defaultView?.getComputedStyle(parent).overflowY;
    if (overflow === 'auto' || overflow === 'scroll') {
      return parent;
    }
  }
  return element.ownerDocument.body;
}

export function useScrolledSlice(listKey: string, total: number, batch: number): Pick<GrowingSlice, 'shown' | 'more' | 'sentinelRef' | 'reveal'> {
  const { shown, more, rootRef, sentinelRef, reveal } = useGrowingSlice(listKey, total, batch);
  const sentinel = useCallback(
    (element: HTMLElement | null) => {
      sentinelRef(element);
      if (element !== null) {
        rootRef(scrollBoxOf(element));
      }
    },
    [rootRef, sentinelRef],
  );
  return { shown, more, sentinelRef: sentinel, reveal };
}
