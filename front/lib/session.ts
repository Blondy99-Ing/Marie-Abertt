"use client";

/*
 * Deux modes, choisis au chargement selon l'adresse :
 *  - connecté : l'hôte est celui d'un client connu de l'API ;
 *  - démonstration : pas d'API ou hôte inconnu, l'application simule tout dans le navigateur.
 */

import { useSyncExternalStore } from "react";
import { ApiError, api, loadTokens, setTokens, whenLost } from "./api";

export interface Me {
  id: string;
  email: string;
  tenant: string;
  tenant_name: string;
  timezone: string;
  teacher: string | null;
  permissions: Record<string, string[]>;
}

export interface Session {
  status: "loading" | "demo" | "anonymous" | "ready" | "suspended" | "down";
  brand: string;
  me: Me | null;
}

const START: Session = { status: "loading", brand: "EduPlan", me: null };
let state = START;
const listeners = new Set<() => void>();

function set(patch: Partial<Session>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

export function useSession(): Session {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => START,
  );
}

async function enter() {
  set({ me: await api<Me>("me"), status: "ready" });
}

export async function initSession() {
  whenLost(() => set({ status: "anonymous", me: null }));
  try {
    const b = await api<{ name?: string }>("branding", "GET", undefined, false);
    if (!b?.name) throw new ApiError(404, "unknown_host", "");
    set({ brand: b.name });
  } catch (e) {
    const err = e as ApiError;
    if (err.code === "suspended") return set({ status: "suspended" });
    // API configurée mais muette : on le dit, plutôt que d'afficher des données fictives
    return set({ status: err.code === "unavailable" ? "down" : "demo" });
  }
  if (!loadTokens()) return set({ status: "anonymous" });
  try {
    await enter();
  } catch {
    set({ status: "anonymous" });
  }
}

export async function login(email: string, password: string) {
  setTokens(await api<{ access: string; refresh: string }>("auth/login", "POST", { email, password }, false));
  await enter();
}

export async function accept(token: string, password: string) {
  setTokens(await api<{ access: string; refresh: string }>("auth/accept", "POST", { token, password }, false));
  await enter();
}

export function logout() {
  setTokens(null);
  set({ status: "anonymous", me: null });
}

export function can(me: Me | null, perm: string): boolean {
  return Boolean(me && me.permissions[perm]);
}
