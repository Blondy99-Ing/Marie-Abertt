"use client";

/*
 * Connexion Keycloak (Authorization Code + PKCE). La configuration vient de l'API
 * (/auth/config) : un seul export statique sert tous les établissements.
 */

import { UserManager, WebStorageStateStore } from "oidc-client-ts";

export interface AuthConfig {
  mode: "local" | "hybrid" | "keycloak";
  issuer: string | null;
  client_id: string | null;
  organization: string | null;
}

let manager: UserManager | null = null;
let org: string | null = null;

export function keycloak(cfg: AuthConfig): UserManager | null {
  if (cfg.mode === "local" || !cfg.issuer || !cfg.client_id) return null;
  org = cfg.organization;
  manager ??= new UserManager({
    authority: cfg.issuer,
    client_id: cfg.client_id,
    redirect_uri: `${window.location.origin}/auth/callback/`,
    post_logout_redirect_uri: `${window.location.origin}/`,
    response_type: "code",
    // l'organisation demandée est celle de l'adresse : le jeton ne vaut que pour cet établissement
    scope: `openid profile email${org ? ` organization:${org}` : ""}`,
    userStore: new WebStorageStateStore({ store: window.sessionStorage }),
    automaticSilentRenew: false,
    monitorSession: false,
  });
  return manager;
}

export function isCallback(): boolean {
  return window.location.pathname.replace(/\/$/, "") === "/auth/callback";
}

/** Retour de Keycloak : échange le code, puis revient à la page demandée. */
export async function finishSignIn(m: UserManager): Promise<string> {
  const user = await m.signinRedirectCallback();
  const back = (user.state as { back?: string } | undefined)?.back;
  return back && back.startsWith("/") && !back.startsWith("//") ? back : "/";
}

/** `other` : après un refus, Keycloak redemande les identifiants au lieu de reprendre la même session. */
export function startSignIn(m: UserManager, other = false) {
  const back = isCallback() ? "/" : window.location.pathname + window.location.search;
  return m.signinRedirect({ state: { back }, ...(other ? { prompt: "login" } : {}) });
}
