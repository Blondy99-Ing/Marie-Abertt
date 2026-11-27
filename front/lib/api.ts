import { AUTH_MODE, authManager } from "@/lib/auth";

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://marie-albert.localhost:8000/api/v1").replace(/\/$/, "");

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (AUTH_MODE === "keycloak") {
    const user = await authManager().getUser();
    if (!user || user.expired) throw new Error("Session expirée");
    headers.set("Authorization", `Bearer ${user.access_token}`);
  }
  const response = await fetch(`${API_URL}/${path.replace(/^\//, "")}`, { ...init, headers });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    throw new Error(problem.message ?? `Erreur API ${response.status}`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
