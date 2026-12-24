import { useSyncExternalStore } from 'react';

const STORAGE_KEY = 'wr_wishlist';
const NONE: string[] = [];

// One list for the whole page. With a copy in each card, marking a second product erased the first one.
let current: string[] | null = null;
const listeners = new Set<() => void>();

function readStorage(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : NONE;
  } catch {
    return NONE;
  }
}

const getItems = () => (current ??= readStorage());

function notifyAll() {
  for (const notify of listeners) notify();
}

function onOtherTab(event: StorageEvent) {
  if (event.key !== null && event.key !== STORAGE_KEY) return;
  current = null;
  notifyAll();
}

function subscribe(notify: () => void) {
  if (listeners.size === 0) window.addEventListener('storage', onOtherTab);
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
    if (listeners.size === 0) window.removeEventListener('storage', onOtherTab);
  };
}

export function toggleFavorite(productId: string) {
  const saved = readStorage();
  current = saved.includes(productId) ? saved.filter((id) => id !== productId) : [...saved, productId];
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // ignore quota errors
  }
  notifyAll();
}

/** For cards: only the card whose heart changes draws itself again. */
export function useIsFavorite(productId: string) {
  return useSyncExternalStore(subscribe, () => getItems().includes(productId), () => false);
}

export function useWishlist() {
  return { items: useSyncExternalStore(subscribe, getItems, () => NONE), toggle: toggleFavorite };
}
