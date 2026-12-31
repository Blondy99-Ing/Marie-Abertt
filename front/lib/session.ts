"use client";

/*
 * Deux modes, choisis au chargement selon l'adresse :
 *  - connecté : l'hôte est celui d'un client connu de l'API ;
 *  - démonstration : pas d'API ou hôte inconnu, l'application simule tout dans le navigateur.
 */

import { useSyncExternalStore } from "react";
import { ApiError, api, loadTokens, setBase, setTokens, setExternal, whenLost } from "./api";
import type { AuthConfig } from "./auth";

export interface Me {
  id: string;
  email: string;
  tenant: string;
  tenant_name: string;
  timezone: string;
  teacher: string | null;
  /** ouverture de l'appel, en minutes avant le début et après la fin du cours */
  attendance?: { opens: number; closes: number };
  permissions: Record<string, string[]>;
}

export interface Session {
  status: "loading" | "demo" | "anonymous" | "ready" | "suspended" | "down";
  brand: string;
  branding: Branding;
  me: Me | null;
  /** local : mot de passe EduPlan ; keycloak : Keycloak seul ; hybrid : les deux, pendant la migration */
  mode: AuthConfig["mode"];
  /** refus de la dernière tentative (compte non provisionné, organisation…) */
  problem: string | null;
  /** hôte de contrôle : console de la plateforme au lieu d'un établissement */
  console: boolean;
}

export interface Branding {
  name: string;
  primary_color: string | null;
  accent_color: string | null;
  logo: string | null;
  login_background: string | null;
  version: number;
}

const DEFAULT_BRANDING: Branding = { name: "EduPlan", primary_color: null, accent_color: null, logo: null, login_background: null, version: 0 };
const START: Session = { status: "loading", brand: "EduPlan", branding: DEFAULT_BRANDING, me: null, mode: "local", problem: null, console: false };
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
  // la console renvoie seulement id et courriel : ni établissement ni droits locaux
  const me = await api<Partial<Me> & Pick<Me, "id" | "email">>("me");
  const neutral: Me = { tenant: "", tenant_name: "Console", timezone: "Africa/Douala", teacher: null, permissions: {}, ...me };
  set({ me: state.console ? neutral : (me as Me), status: "ready", problem: null });
}

/** L'hôte est-il celui de la console ? L'API de contrôle n'y répond qu'à cet endroit. */
async function controlHost(): Promise<boolean> {
  setBase("control/v1");
  try {
    await api("auth/config", "GET", undefined, false);
    return true;
  } catch {
    setBase("api/v1");
    return false;
  }
}

export async function initSession() {
  whenLost(() => set({ status: "anonymous", me: null }));
  try {
    const b = await api<Branding>("branding", "GET", undefined, false);
    if (!b?.name) throw new ApiError(404, "unknown_host", "");
    set({ brand: b.name, branding: b });
  } catch (e) {
    const err = e as ApiError;
    if (err.code === "suspended") return set({ status: "suspended" });
    // API configurée mais muette : on le dit, plutôt que d'afficher des données fictives
    if (err.code === "unavailable") return set({ status: "down" });
    if (!(await controlHost())) return set({ status: "demo" });
    set({ console: true, brand: "Console EduPlan", branding: { ...DEFAULT_BRANDING, name: "Console EduPlan" } });
  }
  let cfg: AuthConfig = { mode: "local", issuer: null, client_id: null, organization: null };
  try {
    cfg = await api<AuthConfig>("auth/config", "GET", undefined, false);
  } catch {
    /* API antérieure à Keycloak : mot de passe EduPlan */
  }
  set({ mode: cfg.mode });
  // Le formulaire intégré reçoit des jetons Keycloak via l'API EduPlan. Il n'y a donc ni
  // redirection OIDC, ni session externe à restaurer : le renouvellement passe par auth/refresh.
  setExternal(null);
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
  const r = await api<{ access: string; refresh: string; auth_mode?: AuthConfig["mode"] }>("auth/accept", "POST", { token, password }, false);
  setTokens(r);
  await enter();
}

export async function logout() {
  setTokens(null);
  set({ status: "anonymous", me: null, problem: null });
  setExternal(null);
}

export function can(me: Me | null, perm: string): boolean {
  return Boolean(me && me.permissions[perm]);
}
