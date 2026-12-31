"use client";

/* Console Super Admin : établissements (organisations) de la plateforme. Servie sur l'hôte de contrôle. */

import { Building2, CircleAlert, Copy, ExternalLink, GraduationCap, LogOut, Mail, Pause, Play, Plus, RefreshCw, RotateCcw, Search, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Callout, Card, CardHeader, Checkbox, EmptyState, Field, Kpi, Modal, PageHeader, Select, inputClass, type Tone } from "@/components/ui";
import { createdSummary } from "@/components/live/organisation";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { logout, useSession } from "@/lib/session";
import { showToast } from "@/lib/store";
import { local, longDate } from "@/lib/time";
import { useAction, useApi } from "@/lib/use-api";
import { Failure, Loading } from "@/components/live/common";

interface Invitation {
  email: string;
  role: string;
  expires_at: string;
  accepted_at: string | null;
}
interface Tenant {
  id: string;
  name: string;
  slug: string;
  status: "pending" | "provisioning" | "ready" | "suspended" | "closed";
  timezone: string;
  created_at: string;
  hosts: string[];
  members: number;
  invitations: Invitation[];
  job: { state: string; step: string | null; attempts: number; failure: string | null } | null;
  admin_invitation?: { email: string; token: string; expires_in_days: number };
  identity_synced?: boolean;
}

const STATUS: Record<Tenant["status"], [string, Tone]> = {
  pending: ["En attente", "gray"],
  provisioning: ["Création en cours", "orange"],
  ready: ["Actif", "green"],
  suspended: ["Suspendu", "red"],
  closed: ["Fermé", "navy"],
};
const STEP: Record<string, string> = {
  database: "Base de données",
  role: "Compte SQL",
  migrate: "Schéma",
  seed: "Données initiales",
  check: "Vérification",
  identity: "Organisation Keycloak",
  activate: "Activation",
};
// tous les fuseaux connus du navigateur ; quelques-uns en secours
const ZONES: string[] = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["Africa/Douala", "Africa/Lagos", "Africa/Abidjan", "Europe/Paris", "UTC"];

const busy = (t: Tenant) => t.status === "pending" || t.status === "provisioning" || t.job?.state === "running" || t.job?.state === "queued";

/** Adresse du front d'un établissement, sur le même port que la console. */
function siteUrl(host: string) {
  const { protocol, port } = window.location;
  return `${protocol}//${host}${port ? `:${port}` : ""}`;
}

function slugify(name: string) {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63);
}

export function ConsoleApp() {
  const { me } = useSession();
  const list = useApi<Tenant[]>("tenants");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const { reload } = list;
  const running = (list.data ?? []).some(busy);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(reload, 2000);
    return () => clearInterval(t);
  }, [running, reload]);
  const tenants = useMemo(() => {
    const q = slugify(query);
    return (list.data ?? []).filter((t) => !q || slugify(t.name).includes(q) || t.slug.includes(q));
  }, [list.data, query]);
  const current = list.data?.find((t) => t.id === picked) ?? null;
  const count = (s: Tenant["status"]) => (list.data ?? []).filter((t) => t.status === s).length;

  return (
    <div className="min-h-dvh bg-surface">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-white/10 bg-linear-to-r from-navy-950 to-navy-800 px-4 py-3 text-white shadow-[0_10px_30px_-18px_rgb(7_21_52/0.8)] md:px-8">
        <span className="inline-flex size-9 items-center justify-center rounded-lg bg-brand-600">
          <GraduationCap aria-hidden className="size-5" />
        </span>
        <div className="leading-tight">
          <p className="font-extrabold">EduPlan</p>
          <p className="text-xs text-navy-200">Console de la plateforme</p>
        </div>
        <div className="ml-auto flex items-center gap-3">
          <span className="hidden max-w-56 truncate text-sm text-navy-100 sm:block" title={me?.email}>
            {me?.email}
          </span>
          <button type="button" onClick={() => void logout()} aria-label="Se déconnecter" className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-white/20 px-3 text-sm font-semibold hover:bg-white/10">
            <LogOut aria-hidden className="size-4" />
            <span className="hidden sm:inline">Déconnexion</span>
          </button>
        </div>
      </header>

      <main id="contenu" className="mx-auto max-w-[1400px] space-y-5 px-4 py-6 md:px-8">
        <PageHeader
          icon={Building2}
          title="Établissements"
          subtitle="Chaque établissement a sa base de données, son adresse et son organisation Keycloak."
          actions={
            <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
              Nouvel établissement
            </Button>
          }
        />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi icon={Building2} tone="blue" value={String(list.data?.length ?? "–")} label="Établissements" />
          <Kpi icon={ShieldCheck} tone="green" value={String(count("ready"))} label="Actifs" />
          <Kpi icon={Pause} tone="red" value={String(count("suspended"))} label="Suspendus" />
          <Kpi icon={RefreshCw} tone="orange" value={String(count("pending") + count("provisioning"))} label="En création" />
        </div>

        {list.error && <Failure error={list.error} retry={reload} />}
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
          <Card className="min-w-0">
            <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
              <label className="relative min-w-0 flex-1">
                <span className="sr-only">Rechercher un établissement</span>
                <Search aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                <input className={cn(inputClass, "pl-9")} placeholder="Rechercher par nom ou identifiant" value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
              <Button size="sm" icon={RefreshCw} onClick={reload} disabled={list.loading}>
                Actualiser
              </Button>
            </div>
            {list.loading && !list.data ? (
              <Loading />
            ) : tenants.length === 0 ? (
              <div className="p-5">
                <EmptyState icon={Building2} title={query ? "Aucun résultat" : "Aucun établissement"} text={query ? "Modifiez la recherche." : "Créez le premier établissement de la plateforme."} />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="border-b border-line bg-surface/60 text-[12px] uppercase tracking-wide text-muted">
                    <tr>
                      <th scope="col" className="px-5 py-2.5 font-semibold">Établissement</th>
                      <th scope="col" className="px-3 py-2.5 font-semibold">Adresse</th>
                      <th scope="col" className="px-3 py-2.5 font-semibold">État</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-semibold">Membres</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {tenants.map((t) => (
                      <tr key={t.id} className={cn("cursor-pointer hover:bg-brand-50/50", picked === t.id && "bg-brand-50")} onClick={() => setPicked(t.id)}>
                        <td className="px-5 py-3">
                          <button type="button" className="cursor-pointer text-left font-semibold text-ink hover:underline" aria-pressed={picked === t.id} onClick={() => setPicked(t.id)}>
                            {t.name}
                          </button>
                          <p className="text-[12px] text-muted">{t.slug}</p>
                        </td>
                        <td className="px-3 py-3 text-muted">{t.hosts[0] ?? "—"}</td>
                        <td className="px-3 py-3">
                          <Badge tone={STATUS[t.status][1]}>{STATUS[t.status][0]}</Badge>
                          {t.job?.state === "retryable" && <span className="ml-2 text-[12px] font-semibold text-red-700">à reprendre</span>}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">{t.members}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          {current ? (
            <Detail key={current.id} t={current} onChanged={reload} onClose={() => setPicked(null)} />
          ) : (
            <Card className="hidden p-5 text-sm text-muted xl:block">Sélectionnez un établissement pour voir son état, ses invitations et ses actions.</Card>
          )}
        </div>
      </main>

      {creating && (
        <Create
          onClose={() => setCreating(false)}
          onCreated={(t) => {
            reload();
            setPicked(t.id);
          }}
        />
      )}
    </div>
  );
}

function Detail({ t, onChanged, onClose }: { t: Tenant; onChanged: () => void; onClose: () => void }) {
  const act = useAction();
  const [confirm, setConfirm] = useState<"suspend" | "resume" | null>(null);
  const [inviting, setInviting] = useState(false);
  // heure figée à l'ouverture de la fiche : suffit pour dire si une invitation a expiré
  const [now] = useState(() => Date.now());
  const run = (action: string, msg: string) =>
    act.run(async () => {
      const r = await api<Tenant>(`tenants/${t.id}/${action}`, "POST", {});
      showToast(r.identity_synced === false ? `${msg} Keycloak n'a pas suivi : utilisez « Resynchroniser ».` : msg, r.identity_synced === false ? "warning" : "success");
      setConfirm(null);
      onChanged();
    });
  const url = t.hosts[0] ? siteUrl(t.hosts[0]) : null;
  return (
    <Card>
      <CardHeader
        icon={Building2}
        title={t.name}
        subtitle={`${t.slug} · créé le ${longDate(local(t.created_at, t.timezone).date)}`}
        right={
          <button type="button" onClick={onClose} className="cursor-pointer rounded-md px-2 py-1 text-[13px] font-semibold text-muted hover:bg-surface xl:hidden">
            Fermer
          </button>
        }
      />
      <div className="space-y-5 p-5">
        <dl className="grid grid-cols-[110px_1fr] gap-y-2 text-sm">
          <dt className="text-muted">État</dt>
          <dd>
            <Badge tone={STATUS[t.status][1]}>{STATUS[t.status][0]}</Badge>
          </dd>
          <dt className="text-muted">Adresse</dt>
          <dd className="min-w-0">
            {url ? (
              <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:underline">
                {t.hosts[0]} <ExternalLink aria-hidden className="size-3.5" />
              </a>
            ) : (
              "—"
            )}
          </dd>
          <dt className="text-muted">Fuseau</dt>
          <dd className="text-ink">{t.timezone}</dd>
          <dt className="text-muted">Membres</dt>
          <dd className="text-ink">{t.members}</dd>
        </dl>

        {t.job && t.job.state !== "done" && (
          <Callout tone={t.job.state === "retryable" || t.job.state === "failed" ? "red" : "orange"} icon={t.job.state === "retryable" ? CircleAlert : RefreshCw} title={t.job.state === "retryable" ? "Création interrompue" : "Création en cours"}>
            <p>
              Étape : {STEP[t.job.step ?? ""] ?? t.job.step ?? "—"} · tentative {t.job.attempts}
              {t.job.failure ? ` · ${t.job.failure}` : ""}
            </p>
            {t.job.state === "retryable" && (
              <Button size="sm" icon={RotateCcw} className="mt-2" disabled={act.busy} onClick={() => run("retry", "Création relancée.")}>
                Reprendre la création
              </Button>
            )}
          </Callout>
        )}

        <section aria-labelledby={`inv-${t.id}`}>
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 id={`inv-${t.id}`} className="text-sm font-bold text-ink">
              Invitations
            </h3>
            <Button size="sm" variant="soft" icon={Mail} disabled={t.status !== "ready"} onClick={() => setInviting(true)}>
              Inviter un administrateur
            </Button>
          </div>
          {t.invitations.length === 0 ? (
            <p className="text-sm text-muted">Aucune invitation.</p>
          ) : (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {t.invitations.map((i) => {
                const expired = !i.accepted_at && Date.parse(i.expires_at) < now;
                return (
                  <li key={i.email + i.expires_at} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[13px]">
                    <span className="min-w-0 truncate text-ink">{i.email}</span>
                    <Badge tone={i.accepted_at ? "green" : expired ? "gray" : "orange"}>{i.accepted_at ? "Acceptée" : expired ? "Expirée" : "En attente"}</Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          {t.status === "ready" && (
            <Button variant="danger" icon={Pause} disabled={act.busy} onClick={() => setConfirm("suspend")}>
              Suspendre
            </Button>
          )}
          {t.status === "suspended" && (
            <Button variant="success" icon={Play} disabled={act.busy} onClick={() => setConfirm("resume")}>
              Rétablir
            </Button>
          )}
          {t.status === "ready" && (
            <Button icon={Plus} disabled={act.busy} onClick={() => act.run(async () => { const r = await api<{ created: Record<string, number> }>(`tenants/${t.id}/apply-defaults`, "POST", {}); showToast(createdSummary(r.created)); onChanged(); })}>
              Règles par défaut
            </Button>
          )}
          {(t.status === "ready" || t.status === "suspended") && (
            <Button icon={ShieldCheck} disabled={act.busy} onClick={() => run("sync-identity", "Organisation Keycloak à jour.")}>
              Resynchroniser Keycloak
            </Button>
          )}
        </div>
      </div>

      <Modal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        size="sm"
        title={confirm === "suspend" ? `Suspendre ${t.name} ?` : `Rétablir ${t.name} ?`}
        footer={
          <>
            <Button onClick={() => setConfirm(null)}>Annuler</Button>
            <Button variant={confirm === "suspend" ? "danger" : "success"} disabled={act.busy} onClick={() => confirm && run(confirm, confirm === "suspend" ? "Établissement suspendu." : "Établissement rétabli.")}>
              {confirm === "suspend" ? "Suspendre" : "Rétablir"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          {confirm === "suspend"
            ? "Plus personne ne pourra s'y connecter ni utiliser son API, et son organisation Keycloak sera désactivée. Les données sont conservées ; vous pourrez le rétablir."
            : "Ses membres pourront de nouveau se connecter."}
        </p>
      </Modal>
      {inviting && <Invite t={t} onClose={() => setInviting(false)} onDone={onChanged} />}
    </Card>
  );
}

function InvitationLink({ t, email, token, days }: { t: Pick<Tenant, "hosts">; email: string; token: string; days: number }) {
  const link = `${siteUrl(t.hosts[0])}/invitation/#${token}`;
  return (
    <Callout tone="green" icon={Mail} title="Lien d'invitation">
      <p>
        À transmettre à <b>{email}</b>, valable {days} jours. Il ne sera plus affiché : copiez-le maintenant.
      </p>
      <div className="mt-2 flex gap-2">
        <input readOnly aria-label="Lien d'invitation" className={cn(inputClass, "min-w-0 flex-1 bg-white font-mono text-[12px]")} value={link} onFocus={(e) => e.currentTarget.select()} />
        <Button
          size="sm"
          icon={Copy}
          onClick={() =>
            navigator.clipboard.writeText(link).then(
              () => showToast("Lien copié."),
              () => showToast("Copie impossible : sélectionnez le lien.", "warning"),
            )
          }
        >
          Copier
        </Button>
      </div>
    </Callout>
  );
}

function Invite({ t, onClose, onDone }: { t: Tenant; onClose: () => void; onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<{ email: string; token: string; expires_in_days: number } | null>(null);
  const act = useAction();
  return (
    <Modal
      open
      onClose={onClose}
      title="Inviter un administrateur"
      description={`Il pourra gérer ${t.name} : organisation, ressources et comptes.`}
      footer={
        sent ? (
          <Button variant="primary" onClick={onClose}>
            Terminé
          </Button>
        ) : (
          <>
            <Button onClick={onClose}>Annuler</Button>
            <Button
              variant="primary"
              disabled={act.busy || !/^\S+@\S+\.\S+$/.test(email)}
              onClick={() =>
                act.run(async () => {
                  setSent(await api(`tenants/${t.id}/invite-admin`, "POST", { email: email.trim() }));
                  onDone();
                })
              }
            >
              Créer l&apos;invitation
            </Button>
          </>
        )
      }
    >
      {sent ? (
        <InvitationLink t={t} email={sent.email} token={sent.token} days={sent.expires_in_days} />
      ) : (
        <Field label="Courriel" htmlFor="ie" required hint="Aucun courriel n'est envoyé pour l'instant : vous transmettez le lien vous-même.">
          <input id="ie" type="email" autoComplete="off" className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
      )}
    </Modal>
  );
}

function Create({ onClose, onCreated }: { onClose: () => void; onCreated: (t: Tenant) => void }) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [touched, setTouched] = useState(false);
  const [zone, setZone] = useState("Africa/Douala");
  const [email, setEmail] = useState("");
  // une clé par formulaire : renvoyer après une coupure ne crée pas un second établissement
  const [key] = useState(() => `console-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const [made, setMade] = useState<Tenant | null>(null);
  const [defaults, setDefaults] = useState(false);
  const [applied, setApplied] = useState<string | null>(null);
  const act = useAction();
  const id = touched ? slug : slugify(name);
  const slugError = id && !/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(id) ? "Lettres minuscules, chiffres et tirets ; ni au début ni à la fin." : "";
  const host = window.location.hostname.replace(/^control\./, "");
  const live = useApi<Tenant>(made && busy(made) ? `tenants/${made.id}` : null);
  const { reload } = live;
  const state = live.data ?? made;
  // règles par défaut dès que l'établissement est prêt (une seule fois)
  useEffect(() => {
    if (!made || !defaults || applied !== null || state?.status !== "ready") return;
    let live = true;
    api<{ created: Record<string, number> }>(`tenants/${made.id}/apply-defaults`, "POST", {}).then(
      (r) => live && setApplied(createdSummary(r.created)),
      () => live && setApplied("Les règles par défaut n'ont pas pu être appliquées : relancez-les depuis la fiche."),
    );
    return () => {
      live = false;
    };
  }, [made, defaults, applied, state?.status]);
  useEffect(() => {
    if (!made || !state || !busy(state)) return;
    const t = setInterval(reload, 1500);
    return () => clearInterval(t);
  }, [made, state, reload]);
  return (
    <Modal
      open
      onClose={onClose}
      title={made ? made.name : "Nouvel établissement"}
      description={made ? undefined : "Crée sa base de données, son adresse et son organisation Keycloak, puis invite son administrateur."}
      footer={
        made ? (
          <Button variant="primary" onClick={onClose}>
            Fermer
          </Button>
        ) : (
          <>
            <Button onClick={onClose}>Annuler</Button>
            <Button
              variant="primary"
              disabled={act.busy || !name.trim() || !id || !!slugError || !/^\S+@\S+\.\S+$/.test(email)}
              onClick={() =>
                act.run(async () => {
                  const t = await api<Tenant>("tenants", "POST", { name: name.trim(), slug: id, timezone: zone, admin_email: email.trim(), idempotency_key: key });
                  setMade(t);
                  onCreated(t);
                })
              }
            >
              {act.busy ? "Création…" : "Créer"}
            </Button>
          </>
        )
      }
    >
      {made && state ? (
        <div className="space-y-4" aria-live="polite">
          {busy(state) ? (
            <Loading label={`Création : ${STEP[state.job?.step ?? ""] ?? "préparation"}…`} />
          ) : state.status === "ready" ? (
            <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
              <ShieldCheck aria-hidden className="size-5" /> Établissement prêt : {state.hosts[0]}
            </p>
          ) : (
            <Callout tone="red" icon={CircleAlert} title="Création interrompue">
              Étape {STEP[state.job?.step ?? ""] ?? state.job?.step}. Reprenez-la depuis la fiche de l&apos;établissement.
            </Callout>
          )}
          {defaults && state.status === "ready" && <p className="text-[13px] text-muted">{applied ?? "Application des règles par défaut…"}</p>}
          {made.admin_invitation && <InvitationLink t={made} email={made.admin_invitation.email} token={made.admin_invitation.token} days={made.admin_invitation.expires_in_days} />}
        </div>
      ) : (
        <div className="space-y-4">
          <Field label="Nom" htmlFor="tn" required>
            <input id="tn" className={inputClass} maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Identifiant" htmlFor="ts" required hint={id ? `Adresse : ${id}.${host}` : "Déduit du nom ; il fixe l'adresse et ne change plus."} error={slugError}>
            <input
              id="ts"
              className={inputClass}
              maxLength={63}
              value={id}
              onChange={(e) => {
                setTouched(true);
                setSlug(e.target.value.toLowerCase());
              }}
            />
          </Field>
          <Field label="Fuseau horaire" htmlFor="tz">
            <Select id="tz" value={zone} onChange={(e) => setZone(e.target.value)}>
              {ZONES.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </Select>
          </Field>
          <Checkbox label="Règles par défaut classiques (modifiables ensuite)" checked={defaults} onChange={setDefaults} />
          <Field label="Courriel de l'administrateur" htmlFor="ta" required>
            <input id="ta" type="email" autoComplete="off" className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
        </div>
      )}
    </Modal>
  );
}
