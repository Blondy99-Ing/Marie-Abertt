"use client";

import { Eye, EyeOff, GraduationCap, Headphones, LockKeyhole, LogIn, Mail, ShieldCheck, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties, type ReactNode } from "react";
import { Button, Field, inputClass } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { accept, login, useSession } from "@/lib/session";

function Frame({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  const { brand, branding, console: platform } = useSession();
  const primary = branding.primary_color ?? "#6d35e8";
  const accent = branding.accent_color ?? "#10275e";
  const logo = branding.logo && (/^https:\/\//i.test(branding.logo) || branding.logo.startsWith("/")) ? branding.logo : null;
  const configuredBackground = branding.login_background && (/^https:\/\//i.test(branding.login_background) || branding.login_background.startsWith("/")) ? branding.login_background : null;
  const background = configuredBackground ?? "/login-campus-default.png";
  return (
    <main className="relative grid min-h-dvh overflow-hidden bg-[#f7f7fb] lg:h-dvh lg:grid-cols-[minmax(0,1.08fr)_minmax(0,.92fr)]" style={{ "--login-primary": primary, "--login-accent": accent } as CSSProperties}>
      <section className="login-visual relative hidden h-dvh min-w-0 overflow-hidden bg-cover bg-center px-9 py-7 text-white lg:flex lg:flex-col xl:px-12 xl:py-9" style={{ backgroundImage: `url("${background}")` }} aria-label={`Présentation ${brand}`}>
        <div className="absolute inset-0 bg-gradient-to-b from-[#071534]/75 via-[#071534]/15 to-[#071534]/90" />
        <p className="login-kicker relative flex items-center gap-3 text-xs font-bold tracking-[.12em] text-white/85 xl:text-sm"><span className="h-0.5 w-10 bg-white/60" /> ESPACE NUMÉRIQUE DE L&apos;ÉTABLISSEMENT</p>
        <h1 className="login-visual-title relative mt-3 max-w-3xl text-4xl font-black leading-[1.02] xl:text-5xl">Bienvenue sur l’espace de <span className="text-white/80">{brand}</span></h1>
        <p className="login-visual-copy relative mt-3 max-w-2xl text-sm leading-6 text-white/90 xl:text-base">Planification académique, emplois du temps, organisation, campus, enseignants et analyses — tout dans une seule plateforme.</p>
        <div className="relative mt-auto max-w-xl rounded-2xl border border-white/25 bg-[#071534]/60 p-5 shadow-2xl backdrop-blur-md">
          <p className="text-xs font-bold uppercase tracking-[.16em] text-white/70">Votre établissement, votre identité</p>
          <p className="mt-2 text-xl font-extrabold">{brand}</p>
          <p className="mt-1 text-sm leading-5 text-white/80">Un espace sécurisé et personnalisé pour piloter l’ensemble de votre organisation académique.</p>
        </div>
      </section>

      <section className="relative grid min-h-dvh min-w-0 place-items-center overflow-y-auto overflow-x-hidden px-5 py-6 sm:px-9 lg:h-dvh lg:min-h-0 lg:px-8 lg:py-4">
        <div className="absolute -right-24 -top-24 size-72 rounded-full bg-violet-200/60 blur-2xl" />
        <div className="login-card relative w-full max-w-[540px] rounded-[26px] border border-white/80 bg-white/95 p-6 shadow-[0_24px_65px_rgba(50,35,115,.16)] sm:p-8">
          <div className="flex flex-col items-center text-center">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt={`Logo ${brand}`} className="max-h-20 max-w-[260px] object-contain" />
            ) : (
              <span className="grid size-16 place-items-center rounded-2xl text-white shadow-lg" style={{ background: primary }}><GraduationCap aria-hidden className="size-10" /></span>
            )}
            <span className="login-brand mt-3 text-2xl font-black tracking-tight text-[#11183a]">{brand}</span>
            <span className="login-brand-tag mt-2 rounded-full px-4 py-1 text-xs font-semibold" style={{ color: primary, background: `${primary}12` }}>{platform ? "Administration de la plateforme" : "Espace de gestion académique"}</span>
          </div>
          <h2 className="login-title mt-6 text-3xl font-black text-ink">{title}</h2>
          <p className="login-copy mt-1.5 text-sm leading-5 text-muted">{text}</p>
          <p className="sr-only">Espace : {brand}</p>
          {children}
          <div className="login-security mt-4 flex items-center justify-center gap-2 text-[11px] font-medium text-muted"><ShieldCheck className="size-3.5 text-emerald-600" /> Identité sécurisée par Keycloak, sans redirection</div>
        </div>
      </section>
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
  const { problem, console: platform } = useSession();
  return (
    <Frame title="Connexion" text={platform ? "Accédez à la console d’administration de la plateforme." : "Accédez à votre espace EduPlan pour gérer votre établissement."}>
      {problem && <div className="mt-5"><Problem text={problem} /></div>}
      <PasswordForm />
    </Frame>
  );
}

function PasswordForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  return (
    <>
      <form
        className="login-form mt-4 space-y-3"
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
        <Field label="Adresse e-mail" htmlFor="email" required>
          <div className="relative"><Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><input id="email" type="email" autoComplete="username" required placeholder="Entrez votre adresse e-mail" className={`${inputClass} pl-10`} value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        </Field>
        <Field label="Mot de passe" htmlFor="password" required>
          <div className="relative"><LockKeyhole className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><input id="password" type={visible ? "text" : "password"} autoComplete="current-password" required placeholder="Entrez votre mot de passe" className={`${inputClass} px-10`} value={password} onChange={(e) => setPassword(e.target.value)} /><button type="button" aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"} onClick={() => setVisible(!visible)} className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-muted hover:bg-violet-50 hover:text-violet-700">{visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></div>
        </Field>
        {error && <Problem text={error} />}
        <Button type="submit" variant="primary" icon={LogIn} className="min-h-11 w-full border-0 text-base shadow-lg brightness-100 hover:brightness-90" style={{ background: "linear-gradient(110deg, var(--login-primary), var(--login-accent))" }} disabled={busy}>
          {busy ? "Connexion…" : "Se connecter"}
        </Button>
        <div className="flex items-center gap-3 pt-1 text-xs text-muted"><span className="h-px flex-1 bg-line" />ou<span className="h-px flex-1 bg-line" /></div>
        <div className="login-help flex items-center gap-3 rounded-xl bg-violet-50/80 px-3 py-2.5 text-sm"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-white text-violet-700"><Headphones className="size-4" /></span><span><strong className="block text-ink">Besoin d’aide ?</strong><span className="text-[11px]">Contactez l’administrateur de votre établissement.</span></span></div>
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
