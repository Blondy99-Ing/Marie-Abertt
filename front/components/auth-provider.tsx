"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { User } from "oidc-client-ts";
import { GraduationCap, LoaderCircle, LogIn, ShieldCheck } from "lucide-react";
import { AUTH_MODE, authManager, currentUser, signIn, signOut } from "@/lib/auth";

type AuthState = {
  user: User | null;
  loading: boolean;
  login: () => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({ user: null, loading: true, login: signIn, logout: signOut });

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(AUTH_MODE === "keycloak");

  useEffect(() => {
    if (AUTH_MODE !== "keycloak") return;
    const m = authManager();
    const sync = () => currentUser().then(setUser).finally(() => setLoading(false));
    void sync();
    m.events.addUserLoaded(setUser);
    m.events.addUserUnloaded(() => setUser(null));
    m.events.addAccessTokenExpired(() => void m.removeUser().then(() => setUser(null)));
    return () => {
      m.events.removeUserLoaded(setUser);
    };
  }, []);

  const value = useMemo(() => ({ user, loading, login: signIn, logout: signOut }), [user, loading]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function AuthBoundary({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, loading, login } = useAuth();
  if (AUTH_MODE !== "keycloak" || pathname.startsWith("/auth/callback")) return children;
  if (loading) {
    return <AuthPage icon={<LoaderCircle className="size-8 animate-spin" />} title="Vérification de la session" detail="Connexion sécurisée à EduPlan…" />;
  }
  if (!user) {
    return (
      <AuthPage
        icon={<GraduationCap className="size-9" />}
        title="Bienvenue sur EduPlan"
        detail="Connectez-vous avec le compte fourni par votre établissement."
        action={
          <button type="button" onClick={() => void login()} className="mt-6 inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 font-bold text-white shadow-lg shadow-brand-600/20 hover:bg-brand-700">
            <LogIn className="size-5" /> Se connecter
          </button>
        }
      />
    );
  }
  return children;
}

function AuthPage({ icon, title, detail, action }: { icon: ReactNode; title: string; detail: string; action?: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-gradient-to-br from-navy-950 via-navy-900 to-brand-950 p-6">
      <section className="w-full max-w-md rounded-3xl border border-white/10 bg-white p-8 text-center shadow-2xl">
        <div className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-brand-600 text-white">{icon}</div>
        <h1 className="mt-5 text-2xl font-extrabold text-ink">{title}</h1>
        <p className="mt-2 text-sm leading-6 text-muted">{detail}</p>
        {action}
        <p className="mt-7 flex items-center justify-center gap-1.5 text-xs text-muted"><ShieldCheck className="size-4 text-emerald-600" /> Authentification sécurisée par Keycloak</p>
      </section>
    </main>
  );
}
