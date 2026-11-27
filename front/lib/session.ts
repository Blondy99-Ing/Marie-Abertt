"use client";

/*
 * Deux modes, choisis au chargement selon l'adresse :
 *  - connecté : l'hôte est celui d'un client connu de l'API ;
 *  - démonstration : pas d'API ou hôte inconnu, l'application simule tout dans le navigateur.
 */

import { useSyncExternalStore } from "react";
import type { UserManager } from "oidc-client-ts";
import { ApiError, api, loadTokens, setBase, setTokens, setExternal, whenLost } from "./api";
import { finishSignIn, isCallback, keycloak, startSignIn, type AuthConfig } from "./auth";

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
  /** local : mot de passe EduPlan ; keycloak : Keycloak seul ; hybrid : les deux, pendant la migration */
  mode: AuthConfig["mode"];
  /** refus de la dernière tentative (compte non provisionné, organisation…) */
  problem: string | null;
  /** hôte de contrôle : console de la plateforme au lieu d'un établissement */
  console: boolean;
}

const START: Session = { status: "loading", brand: "EduPlan", me: null, mode: "local", problem: null, console: false };
let oidc: UserManager | null = null;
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

/** Branche le jeton Keycloak sur les appels à l'API. */
function plugKeycloak(m: UserManager) {
  setExternal({
    token: async () => {
      const u = await m.getUser();
      return u && !u.expired ? u.access_token : null;
    },
    renew: async () => {
      try {
        // le jeton de rafraîchissement suffit, sans iframe ni redirection
        return Boolean(await m.signinSilent());
      } catch {
        return false;
      }
    },
  });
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
    if (err.code === "unavailable") return set({ status: "down" });
    if (!(await controlHost())) return set({ status: "demo" });
    set({ console: true, brand: "Console EduPlan" });
  }
  let cfg: AuthConfig = { mode: "local", issuer: null, client_id: null, organization: null };
  try {
    cfg = await api<AuthConfig>("auth/config", "GET", undefined, false);
  } catch {
    /* API antérieure à Keycloak : mot de passe EduPlan */
  }
  set({ mode: cfg.mode });
  oidc = keycloak(cfg);
  if (oidc) {
    if (isCallback()) {
      try {
        const back = await finishSignIn(oidc);
        window.history.replaceState(null, "", back);
        window.location.replace(back);
        return;
      } catch {
        set({ problem: "La connexion n'a pas abouti. Recommencez." });
      }
    }
    const u = await oidc.getUser();
    if (u) {
      plugKeycloak(oidc);
      try {
        return await enter();
      } catch (e) {
        await oidc.removeUser();
        setExternal(null);
        return set({ status: "anonymous", problem: e instanceof ApiError && e.status === 401 ? e.message : "Connexion impossible pour le moment." });
      }
    }
  }
  if (cfg.mode === "keycloak" || !loadTokens()) return set({ status: "anonymous" });
  try {
    await enter();
  } catch {
    set({ status: "anonymous" });
  }
}

export async function loginWithKeycloak() {
  if (oidc) await startSignIn(oidc, Boolean(state.problem));
}

export async function login(email: string, password: string) {
  setTokens(await api<{ access: string; refresh: string }>("auth/login", "POST", { email, password }, false));
  await enter();
}

export async function accept(token: string, password: string) {
  const r = await api<{ access: string; refresh: string; auth_mode?: AuthConfig["mode"] }>("auth/accept", "POST", { token, password }, false);
  // mode keycloak : le compte vient d'être créé dans Keycloak avec ce mot de passe, on s'y connecte
  if (r.auth_mode === "keycloak" && oidc) return loginWithKeycloak();
  setTokens(r);
  await enter();
}

export async function logout() {
  setTokens(null);
  set({ status: "anonymous", me: null, problem: null });
  const u = oidc ? await oidc.getUser() : null;
  setExternal(null);
  // ferme aussi la session Keycloak, sinon « Se connecter » reconnecterait sans rien demander
  if (oidc && u) await oidc.signoutRedirect({ id_token_hint: u.id_token });
}

export function can(me: Me | null, perm: string): boolean {
  return Boolean(me && me.permissions[perm]);
}
