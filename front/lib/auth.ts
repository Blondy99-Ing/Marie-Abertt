"use client";

import { UserManager, WebStorageStateStore, type User } from "oidc-client-ts";

export const AUTH_MODE = process.env.NEXT_PUBLIC_AUTH_MODE ?? "keycloak";
export const ORGANIZATION = process.env.NEXT_PUBLIC_EDUPLAN_ORGANIZATION ?? "marie-albert";

let manager: UserManager | undefined;

export function authManager(): UserManager {
  if (manager) return manager;
  const root = `${process.env.NEXT_PUBLIC_KEYCLOAK_URL ?? "http://localhost:8080"}/realms/${process.env.NEXT_PUBLIC_KEYCLOAK_REALM ?? "eduplan"}`;
  manager = new UserManager({
    authority: root,
    client_id: process.env.NEXT_PUBLIC_KEYCLOAK_CLIENT_ID ?? "eduplan-web",
    redirect_uri: `${window.location.origin}/auth/callback/`,
    post_logout_redirect_uri: `${window.location.origin}/`,
    response_type: "code",
    scope: "openid profile email organization",
    userStore: new WebStorageStateStore({ store: window.sessionStorage }),
    automaticSilentRenew: false,
    monitorSession: false,
  });
  return manager;
}

export function signIn(): Promise<void> {
  return authManager().signinRedirect({ extraQueryParams: { organization: ORGANIZATION } });
}

export function signOut(): Promise<void> {
  return authManager().signoutRedirect();
}

export async function currentUser(): Promise<User | null> {
  if (AUTH_MODE !== "keycloak") return null;
  const user = await authManager().getUser();
  if (user?.expired) {
    await authManager().removeUser();
    return null;
  }
  return user;
}
