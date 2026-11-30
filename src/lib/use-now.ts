"use client";

import { useSyncExternalStore } from "react";

// One shared 30-second clock for every live time display on the page.
const listeners = new Set<() => void>();
let now = 0;
let timer: ReturnType<typeof setInterval> | undefined;

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (!timer) {
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
      listeners.forEach((l) => l());
    }, 30_000);
  }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

/**
 * Current time (ms), refreshed every 30 s. Returns `serverNow` during server
 * rendering and hydration (pass null to get null there), so markup matches.
 */
export function useNow<T extends number | null>(serverNow: T): number | T {
  return useSyncExternalStore(
    subscribe,
    () => (now === 0 ? serverNow : now),
    () => serverNow,
  );
}
