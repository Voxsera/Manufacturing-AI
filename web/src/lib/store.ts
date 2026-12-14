/** A tiny change signal over localStorage, read with useSyncExternalStore (session and sign-in). */
const listeners = new Set<() => void>();

export function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export const emit = () => listeners.forEach((l) => l());
