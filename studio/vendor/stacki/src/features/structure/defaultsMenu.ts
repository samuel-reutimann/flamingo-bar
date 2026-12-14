import { useSyncExternalStore } from 'react';

let offered: 'offered' | 'withheld' = 'offered';
const listeners = new Set<() => void>();

export function setDefaultsMenu(next: 'offered' | 'withheld'): void {
  offered = next;
  for (const listener of [...listeners]) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const read = (): 'offered' | 'withheld' => offered;

export function useDefaultsMenu(): 'offered' | 'withheld' {
  return useSyncExternalStore(subscribe, read, read);
}
