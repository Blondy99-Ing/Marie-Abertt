"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, all, api } from "./api";
import { showToast } from "./store";

export interface Loaded<T> {
  data: T | null;
  error: ApiError | null;
  loading: boolean;
  reload: () => void;
}

/** Lit une ressource ; `path` nul = rien à lire. `list` : toutes les pages d'un référentiel. */
export function useApi<T>(path: string | null, list = false): Loaded<T> {
  const [n, setN] = useState(0);
  const [got, setGot] = useState<{ key: string; data: T | null; error: ApiError | null }>({ key: "", data: null, error: null });
  const key = `${path}#${n}`;
  useEffect(() => {
    if (!path) return;
    let live = true;
    (list ? (all(path) as Promise<T>) : api<T>(path)).then(
      (data) => live && setGot({ key, data, error: null }),
      (e: unknown) => live && setGot((g) => ({ key, data: g.key.split("#")[0] === path ? g.data : null, error: e as ApiError })),
    );
    return () => {
      live = false;
    };
  }, [path, list, key]);
  const same = got.key.split("#")[0] === String(path);
  return {
    data: path && same ? got.data : null,
    error: path && same ? got.error : null,
    loading: Boolean(path) && got.key !== key,
    reload: useCallback(() => setN((x) => x + 1), []),
  };
}

/** Exécute une action, affiche l'erreur de l'API telle qu'elle est rédigée. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      return true;
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : "Erreur inattendue.", "warning");
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, run };
}

/** Campagne choisie, gardée d'un écran à l'autre dans l'onglet. */
const CK = "eduplan-campaign";
export function rememberCampaign(id: string) {
  try {
    window.sessionStorage.setItem(CK, id);
  } catch {
    /* sans effet */
  }
}

export interface Campaign {
  id: string;
  name: string;
  period: string;
  owner_node: string;
  status: string;
  effective_from: string | null;
}

export function useCampaign() {
  const list = useApi<Campaign[]>("campaigns", true);
  const [chosen, setChosen] = useState<string | null>(() => {
    try {
      return typeof window === "undefined" ? null : window.sessionStorage.getItem(CK);
    } catch {
      return null;
    }
  });
  const campaign = list.data?.find((c) => c.id === chosen) ?? list.data?.[0] ?? null;
  return {
    campaign,
    campaigns: list.data ?? [],
    loading: list.loading && !list.data,
    error: list.error,
    reload: list.reload,
    choose: (id: string) => {
      rememberCampaign(id);
      setChosen(id);
    },
  };
}
