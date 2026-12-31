/* Accès à l'API. Jeton local (mot de passe EduPlan) ou jeton Keycloak, tous deux gardés dans l'onglet. */

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: unknown = null,
  ) {
    super(message);
  }
}

interface Tokens {
  access: string;
  refresh: string;
  /** Heure de réception, en ms. */
  at?: number;
}

const KEY = "eduplan-session";
let tokens: Tokens | null = null;
let refreshing: Promise<boolean> | null = null;
let onLost: () => void = () => {};

/** Fournisseur externe (Keycloak) : rend le jeton courant et sait le renouveler. */
export interface External {
  token: () => Promise<string | null>;
  renew: () => Promise<boolean>;
}
let external: External | null = null;

/** api/v1 pour un établissement, control/v1 pour la console de la plateforme. */
let base = "api/v1";
export function setBase(b: "api/v1" | "control/v1") {
  base = b;
}

export function setExternal(e: External | null) {
  external = e;
}

export function loadTokens(): boolean {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    tokens = raw ? (JSON.parse(raw) as Tokens) : null;
  } catch {
    tokens = null;
  }
  return tokens !== null;
}

export function setTokens(t: Tokens | null) {
  tokens = t && { access: t.access, refresh: t.refresh, at: Date.now() };
  try {
    if (tokens) window.sessionStorage.setItem(KEY, JSON.stringify(tokens));
    else window.sessionStorage.removeItem(KEY);
  } catch {
    /* stockage indisponible : la session reste en mémoire */
  }
}

/** Appelé quand la session n'est plus valable. */
export function whenLost(fn: () => void) {
  onLost = fn;
}

async function send(path: string, method: string, body: unknown, auth: boolean): Promise<Response> {
  const form = typeof FormData !== "undefined" && body instanceof FormData;
  const headers: Record<string, string> = {};
  if (body !== undefined && !form) headers["Content-Type"] = "application/json";
  const bearer = auth ? (external ? await external.token() : tokens?.access) : null;
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  try {
    return await fetch(`/${base}/${path}`, { method, headers, body: body === undefined ? undefined : form ? (body as FormData) : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "network", "Connexion au serveur impossible.");
  }
}

/** Dernier geste de la personne : les relevés automatiques ne prolongent pas une session laissée ouverte. */
let active = Date.now();
if (typeof window !== "undefined")
  for (const e of ["pointerdown", "keydown"]) window.addEventListener(e, () => (active = Date.now()), { passive: true, capture: true });

/** La session du serveur s'éteint en même temps que le jeton : on renouvelle à mi-vie, sans attendre le refus. */
function aging(): boolean {
  if (!tokens || external) return false;
  try {
    const c = JSON.parse(atob(tokens.access.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as { exp: number; iat: number };
    const half = (c.exp - c.iat) * 500;
    return Date.now() - (tokens.at ?? 0) > half && Date.now() - active < half;
  } catch {
    return false;
  }
}

/** Vrai si renouvelée, faux si refusée ; erreur si le serveur est injoignable. */
async function refresh(): Promise<boolean> {
  if (!tokens) return false;
  refreshing ??= (async () => {
    try {
      const r = await send("auth/refresh", "POST", { refresh: tokens!.refresh }, false);
      if (r.status >= 500) throw await problem(r);
      if (!r.ok) return false;
      setTokens((await r.json()) as Tokens);
      return true;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

async function problem(r: Response): Promise<ApiError> {
  try {
    const b = (await r.json()) as { code?: string; message?: string; details?: unknown };
    return new ApiError(r.status, b.code ?? "error", b.message ?? "Erreur inattendue.", b.details ?? null);
  } catch {
    return new ApiError(r.status, "error", r.status >= 500 ? "Le serveur a rencontré une erreur." : "Réponse inattendue du serveur.");
  }
}

async function request(path: string, method: string, body?: unknown, auth = true): Promise<Response> {
  if (auth && aging()) await refresh().catch(() => false);
  let r = await send(path, method, body, auth);
  if (r.status === 401 && auth && (tokens || external)) {
    if (await (external ? external.renew() : refresh())) r = await send(path, method, body, auth);
    if (r.status === 401) {
      setTokens(null);
      onLost();
    }
  }
  if (!r.ok) throw await problem(r);
  return r;
}

export async function api<T>(path: string, method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE" = "GET", body?: unknown, auth = true): Promise<T> {
  const r = await request(path, method, body, auth);
  return (r.status === 204 ? undefined : await r.json()) as T;
}

export async function download(path: string, name: string) {
  const r = await request(path, "GET");
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Toutes les pages d'un référentiel. */
export async function all<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  for (;;) {
    const sep = path.includes("?") ? "&" : "?";
    const r = await api<{ count: number; results: T[] }>(`${path}${sep}limit=500&offset=${out.length}`);
    out.push(...r.results);
    if (out.length >= r.count || r.results.length === 0) return out;
  }
}
