"use client";

import Image from "next/image";
import { BarChart3, Building2, CalendarDays, Eye, EyeOff, GraduationCap, Headphones, LockKeyhole, LogIn, Mail, Network, ShieldCheck, TriangleAlert, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button, Field, inputClass } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { accept, login, useSession } from "@/lib/session";

function Frame({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  const { brand } = useSession();
  return (
    <main className="relative grid min-h-dvh overflow-hidden bg-[#f5f2ff] lg:h-dvh lg:grid-cols-[minmax(0,1.08fr)_minmax(0,.92fr)]">
      <section className="login-visual relative hidden h-dvh min-w-0 overflow-hidden bg-[radial-gradient(circle_at_78%_42%,#6955ee_0,#253e91_38%,#10275e_75%,#091a43_100%)] px-9 py-7 text-white lg:flex lg:flex-col xl:px-12 xl:py-9" aria-label="Présentation EduPlan">
        <div className="absolute -left-28 top-52 size-80 rounded-full bg-sky-400/30 blur-3xl" />
        <div className="absolute -right-32 -top-24 size-96 rounded-full bg-violet-500/35 blur-3xl" />
        <p className="login-kicker relative flex items-center gap-3 text-xs font-bold tracking-[.12em] text-white/85 xl:text-sm"><span className="h-0.5 w-10 bg-violet-300" /> PLATEFORME DE GESTION DES ÉTABLISSEMENTS</p>
        <h1 className="login-visual-title relative mt-3 max-w-3xl text-4xl font-black leading-[1.02] xl:text-5xl">Gérez l’ensemble de votre <span className="bg-gradient-to-r from-violet-300 to-fuchsia-300 bg-clip-text text-transparent">institution académique</span></h1>
        <p className="login-visual-copy relative mt-3 max-w-2xl text-sm leading-6 text-white/80 xl:text-base">Planification académique, emplois du temps, organisation, campus, enseignants et analyses — tout dans une seule plateforme.</p>

        <div className="login-orbit relative mt-4 flex min-h-0 flex-1 items-center justify-center">
          <div className="absolute left-[7%] right-[7%] top-[18%] h-[58%] rounded-[50%] border border-violet-300/45 shadow-[0_0_25px_rgba(196,181,253,.28)]" />
          <div className="absolute left-1/2 top-[13%] h-[68%] w-px -translate-x-1/2 bg-gradient-to-b from-transparent via-violet-300/55 to-transparent" />
          <div className="relative z-10 w-[68%] rounded-[20px] border-[6px] border-[#152552] bg-[#152552] p-1 shadow-[0_30px_70px_rgba(3,10,38,.55)] xl:w-[64%]">
            <Image src="/maquettes/propositions.webp" alt="Aperçu du tableau de bord EduPlan" width={1672} height={941} priority className="h-auto w-full rounded-xl" />
            <div className="absolute -bottom-6 left-1/2 h-7 w-32 -translate-x-1/2 rounded-b-xl bg-[#101d45]" />
          </div>
          <Feature className="left-[1%] top-[38%]" icon={Building2} label="Campus, bâtiments & salles" />
          <Feature className="left-[17%] top-[3%]" icon={CalendarDays} label="Emplois du temps" />
          <Feature className="right-[12%] top-[1%]" icon={Network} label="Organisation hiérarchique" />
          <Feature className="right-[1%] top-[38%]" icon={Users} label="Étudiants & enseignants" />
          <Feature className="right-[8%] bottom-[4%]" icon={BarChart3} label="Analyses & rapports" />
        </div>
      </section>

      <section className="relative grid min-h-dvh min-w-0 place-items-center overflow-y-auto overflow-x-hidden px-5 py-6 sm:px-9 lg:h-dvh lg:min-h-0 lg:px-8 lg:py-4">
        <div className="absolute -right-24 -top-24 size-72 rounded-full bg-violet-200/60 blur-2xl" />
        <div className="login-card relative w-full max-w-[540px] rounded-[26px] border border-white/80 bg-white/95 p-6 shadow-[0_24px_65px_rgba(50,35,115,.16)] sm:p-8">
          <div className="flex flex-col items-center text-center">
            <span className="login-brand flex items-center gap-2 text-3xl font-black tracking-tight text-[#11183a]">
              <GraduationCap aria-hidden className="size-10 fill-violet-600 text-violet-700" /> Edu<span className="text-violet-600">Plan</span>
            </span>
            <span className="login-brand-tag mt-2 rounded-full bg-violet-50 px-4 py-1 text-xs font-semibold text-violet-700">Gestion intégrale des institutions académiques</span>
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

function Feature({ icon: Icon, label, className }: { icon: typeof CalendarDays; label: string; className: string }) {
  return <div className={`absolute z-20 hidden w-28 rounded-2xl border border-violet-200/80 bg-gradient-to-b from-white to-violet-50 px-2.5 py-3 text-center text-[11px] font-extrabold leading-tight text-[#17214b] shadow-[0_12px_30px_rgba(9,20,67,.28)] lg:block xl:w-32 xl:text-xs ${className}`}><span className="mx-auto mb-1.5 grid size-9 place-items-center rounded-xl bg-gradient-to-br from-violet-100 to-sky-100 ring-1 ring-violet-200"><Icon className="size-5 text-violet-700" /></span>{label}<span className="absolute -bottom-1 left-1/2 size-2 -translate-x-1/2 rotate-45 border-b border-r border-violet-200 bg-violet-50" /></div>;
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
        <Button type="submit" variant="primary" icon={LogIn} className="min-h-11 w-full border-0 bg-gradient-to-r from-violet-600 to-violet-800 text-base shadow-lg shadow-violet-200 hover:from-violet-700 hover:to-violet-900" disabled={busy}>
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
