"use client";

import { GraduationCap, KeyRound, LogIn, ShieldCheck, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button, Field, inputClass } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { accept, login, loginWithKeycloak, useSession } from "@/lib/session";

function Frame({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  const { brand } = useSession();
  return (
    <main className="grid min-h-dvh place-items-center bg-surface px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-line bg-white p-7 shadow-card">
        <div className="flex items-center gap-3">
          <span className="inline-flex size-11 items-center justify-center rounded-xl bg-brand-600 text-white">
            <GraduationCap aria-hidden className="size-6" />
          </span>
          <div>
            <p className="text-lg font-extrabold leading-tight text-ink">{brand}</p>
            <p className="text-xs text-muted">EduPlan</p>
          </div>
        </div>
        <h1 className="mt-6 text-xl font-extrabold text-ink">{title}</h1>
        <p className="mt-1 text-sm text-muted">{text}</p>
        {children}
      </div>
    </main>
  );
}

function Problem({ text }: { text: string }) {
  return (
    <p role="alert" className="flex gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm font-medium text-red-800">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> {text}
    </p>
  );
}

export function Login() {
  const { mode, problem, console: platform } = useSession();
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState(false);
  if (mode === "local") return <PasswordLogin />;
  return (
    <Frame title="Connexion" text={platform ? "Réservé aux administrateurs de la plateforme." : "Utilisez le compte fourni par votre établissement."}>
      <div className="mt-5 space-y-4">
        {problem && <Problem text={problem} />}
        <Button
          variant="primary"
          icon={LogIn}
          className="w-full"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await loginWithKeycloak();
          }}
        >
          {busy ? "Redirection…" : problem ? "Se connecter avec un autre compte" : "Se connecter"}
        </Button>
        <p className="flex items-center justify-center gap-1.5 text-xs text-muted">
          <ShieldCheck aria-hidden className="size-4 text-emerald-600" /> Connexion sécurisée par Keycloak
        </p>
        {mode === "hybrid" && !local && (
          <button type="button" className="mx-auto flex cursor-pointer items-center gap-1.5 text-[13px] font-semibold text-brand-600 hover:underline" onClick={() => setLocal(true)}>
            <KeyRound aria-hidden className="size-4" /> Utiliser un mot de passe EduPlan
          </button>
        )}
      </div>
      {mode === "hybrid" && local && <PasswordForm />}
    </Frame>
  );
}

function PasswordLogin() {
  return (
    <Frame title="Connexion" text="Utilisez le compte de votre établissement.">
      <PasswordForm />
    </Frame>
  );
}

function PasswordForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <>
      <form
        className="mt-5 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await login(email.trim(), password);
          } catch (x) {
            setError(x instanceof ApiError ? (x.status === 429 ? "Trop de tentatives. Patientez une minute." : x.message) : "Erreur inattendue.");
            setBusy(false);
          }
        }}
      >
        <Field label="Courriel" htmlFor="email" required>
          <input id="email" type="email" autoComplete="username" required className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Mot de passe" htmlFor="password" required>
          <input id="password" type="password" autoComplete="current-password" required className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <Problem text={error} />}
        <Button type="submit" variant="primary" icon={LogIn} className="w-full" disabled={busy}>
          {busy ? "Connexion…" : "Se connecter"}
        </Button>
      </form>
    </>
  );
}

/** Lien d'invitation : /invitation/#<jeton>. Le jeton est dans le fragment, il n'est donc jamais envoyé au serveur de fichiers. */
export function AcceptInvitation() {
  const router = useRouter();
  const [token, setToken] = useState(() => (typeof window === "undefined" ? "" : window.location.hash.slice(1)));
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Frame title="Rejoindre l'espace" text="Choisissez un mot de passe d'au moins 10 caractères. Si vous avez déjà un compte EduPlan, saisissez son mot de passe.">
      <form
        className="mt-5 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (password !== again) return setError("Les deux mots de passe diffèrent.");
          setBusy(true);
          setError("");
          try {
            await accept(token.trim(), password);
            router.replace("/");
          } catch (x) {
            setError(x instanceof ApiError ? x.message : "Erreur inattendue.");
            setBusy(false);
          }
        }}
      >
        <Field label="Code d'invitation" htmlFor="token" required>
          <input id="token" required autoComplete="off" className={inputClass} value={token} onChange={(e) => setToken(e.target.value)} />
        </Field>
        <Field label="Mot de passe" htmlFor="np" required>
          <input id="np" type="password" autoComplete="new-password" required className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="Confirmation" htmlFor="np2" required>
          <input id="np2" type="password" autoComplete="new-password" required className={inputClass} value={again} onChange={(e) => setAgain(e.target.value)} />
        </Field>
        {error && <Problem text={error} />}
        <Button type="submit" variant="primary" className="w-full" disabled={busy}>
          {busy ? "Vérification…" : "Rejoindre"}
        </Button>
      </form>
    </Frame>
  );
}

export function Notice({ title, text }: { title: string; text: string }) {
  return (
    <Frame title={title} text={text}>
      <Button className="mt-5" onClick={() => window.location.reload()}>
        Réessayer
      </Button>
    </Frame>
  );
}
