"use client";

/* Compteurs de la cloche et de la messagerie, interrogés régulièrement par la barre supérieure. */

import { useEffect, useSyncExternalStore } from "react";
import { api } from "./api";

export interface Counts {
  notifications: number;
  messages: number;
}

const NONE: Counts = { notifications: 0, messages: 0 };
let counts = NONE;
const listeners = new Set<() => void>();

function set(next: Counts) {
  if (next.notifications === counts.notifications && next.messages === counts.messages) return;
  counts = next;
  for (const l of listeners) l();
}

export async function refreshInbox() {
  try {
    set(await api<Counts>("me/inbox"));
  } catch {
    /* repris au prochain passage */
  }
}

export function useInbox(): Counts {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => counts,
    () => NONE,
  );
}

/** Répète `fn` tant que l'onglet est visible, et dès qu'il le redevient. */
export function usePolling(fn: () => void, every: number) {
  useEffect(() => {
    const go = () => {
      if (!document.hidden) fn();
    };
    go();
    const t = window.setInterval(go, every);
    document.addEventListener("visibilitychange", go);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", go);
    };
  }, [fn, every]);
}

/** À la déconnexion : les compteurs de l'un ne s'affichent pas chez l'autre. */
export const clearInbox = () => set(NONE);
