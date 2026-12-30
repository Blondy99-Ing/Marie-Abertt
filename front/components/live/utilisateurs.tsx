"use client";

import { Copy, Link2, Mail, Plus, ShieldCheck, Smartphone, Trash2, TriangleAlert, UserPlus, Users, X } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Callout, Card, CardHeader, Field, Modal, PageHeader, Select, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { can, useSession } from "@/lib/session";
import { showToast } from "@/lib/store";
import { local, longDate } from "@/lib/time";
import { useAction, useApi } from "@/lib/use-api";
import { Failure, Loading } from "./common";
import { teacherName, type Teacher } from "./resources";

export interface Member {
  user: string;
  email: string;
  status: "active" | "revoked" | string;
  teacher: string | null;
  roles: Array<{ id: string; role: string; node: string }>;
}
export interface Invitation {
  id: string;
  email: string;
  role: string;
  expires_at: string;
  accepted_at: string | null;
}
interface Role {
  id: string;
  code: string;
  label: string;
}

/** Ce que chaque rôle fait, dans l'ordre où il intervient. */
const DUTY: Record<string, string> = {
  admin: "Configure l'établissement et gère les comptes.",
  responsable_unite: "Tient la pédagogie, les enseignants et les affectations.",
  planificateur: "Affecte les enseignants, lance le calcul, ajuste et soumet.",
  responsable: "Relit l'emploi du temps et donne la première approbation.",
  direction: "Donne la seconde approbation et publie.",
  enseignant: "Application mobile : ses cours, ses disponibilités, l'appel.",
  apprenant: "Consulte son emploi du temps publié.",
};
const ORDER = Object.keys(DUTY);

export const pending = (list: Invitation[] | null, now: number) => (list ?? []).filter((i) => !i.accepted_at && Date.parse(i.expires_at) > now);

function useRoles() {
  const roles = useApi<Role[]>("roles", true);
  const sorted = [...(roles.data ?? [])].sort((a, b) => (ORDER.indexOf(a.code) + 1 || 99) - (ORDER.indexOf(b.code) + 1 || 99));
  return { sorted, label: (c: string) => roles.data?.find((r) => r.code === c)?.label ?? c };
}

export function LiveUtilisateurs() {
  const { me } = useSession();
  const tz = me?.timezone ?? "Africa/Douala";
  const allowed = can(me, "users.manage");
  const members = useApi<Member[]>(allowed ? "members" : null);
  const invitations = useApi<Invitation[]>(allowed ? "invitations" : null);
  const teachers = useApi<Teacher[]>(allowed && can(me, "resources.read") ? "teachers" : null, true);
  const roles = useRoles();
  const act = useAction();
  const [now] = useState(() => Date.now());
  const [inviting, setInviting] = useState<{ email: string; role: string } | null>(null);
  const [granting, setGranting] = useState<Member | null>(null);
  const [linking, setLinking] = useState<Member | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const reload = () => (members.reload(), invitations.reload(), teachers.reload());
  const active = (members.data ?? []).filter((m) => m.status === "active");
  const waiting = pending(invitations.data, now);
  const held = new Set([...active.flatMap((m) => m.roles.map((r) => r.role)), ...waiting.map((i) => i.role)]);
  const gaps = members.data && invitations.data ? ["responsable", "direction"].filter((r) => !held.has(r)) : [];

  if (!allowed)
    return (
      <Callout tone="orange" icon={TriangleAlert} title="Accès refusé">
        Seul un administrateur gère les comptes.
      </Callout>
    );
  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader icon={ShieldCheck} title="Utilisateurs et accès" subtitle="Qui se connecte à l'établissement, et ce que chacun peut y faire." actions={<Button variant="primary" icon={UserPlus} onClick={() => setInviting({ email: "", role: gaps[0] ?? "planificateur" })}>Inviter une personne</Button>} />
      {members.error && <Failure error={members.error} retry={reload} />}
      {gaps.length > 0 && (
        <Callout tone="orange" icon={TriangleAlert} title="Personne ne peut encore approuver un emploi du temps">
          <p>La publication demande deux approbations. Il manque : {gaps.map(roles.label).join(" et ")}.</p>
        </Callout>
      )}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-5">
          <Card className="min-w-0">
            <CardHeader icon={Users} title={`Membres (${active.length})`} />
            {members.loading && !members.data ? (
              <Loading />
            ) : (
              <ul className="divide-y divide-line">
                {active.map((m) => {
                  const t = teachers.data?.find((x) => x.id === m.teacher);
                  const teaches = m.roles.some((r) => r.role === "enseignant");
                  return (
                    <li key={m.user} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
                      <div className="min-w-56 flex-1">
                        <p className="font-semibold text-ink">
                          {m.email} {m.user === me?.id && <span className="font-normal text-muted">(vous)</span>}
                        </p>
                        {t && <p className="text-[13px] text-muted">Fiche : {teacherName(t)}</p>}
                        {teaches && !m.teacher && (
                          <button type="button" className="cursor-pointer text-[13px] font-semibold text-amber-800 underline" onClick={() => setLinking(m)}>
                            Aucune fiche d&apos;enseignant reliée : relier
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {m.roles.map((r) => (
                          <span key={r.id} className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-0.5 pl-2.5 pr-1 text-xs font-semibold text-brand-700 ring-1 ring-inset ring-brand-100">
                            {roles.label(r.role)}
                            <button
                              type="button"
                              aria-label={`Retirer le rôle ${roles.label(r.role)} à ${m.email}`}
                              disabled={act.busy || (m.user === me?.id && r.role === "admin")}
                              onClick={() => act.run(async () => (await api(`role-assignments/${r.id}`, "DELETE"), showToast("Rôle retiré."), reload()))}
                              className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full hover:bg-brand-100 disabled:cursor-not-allowed disabled:opacity-30"
                            >
                              <X aria-hidden className="size-3" />
                            </button>
                          </span>
                        ))}
                        <Button size="sm" variant="ghost" icon={Plus} onClick={() => setGranting(m)}>
                          Rôle
                        </Button>
                        {m.user !== me?.id && (
                          <Button size="sm" variant="ghost" icon={Trash2} aria-label={`Retirer l'accès de ${m.email}`} onClick={() => setRemoving(m)} />
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          {waiting.length > 0 && (
            <Card>
              <CardHeader icon={Mail} title={`Invitations en attente (${waiting.length})`} subtitle="Le lien n'est montré qu'à sa création. Perdu ? Créez-en un nouveau." />
              <ul className="divide-y divide-line">
                {waiting.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                    <span className="min-w-48 flex-1 font-semibold text-ink">{i.email}</span>
                    <Badge>{roles.label(i.role)}</Badge>
                    <span className="text-[13px] text-muted">jusqu&apos;au {longDate(local(i.expires_at, tz).date)}</span>
                    <Button size="sm" icon={Link2} onClick={() => setInviting({ email: i.email, role: i.role })}>
                      Nouveau lien
                    </Button>
                    <Button size="sm" variant="danger" disabled={act.busy} onClick={() => act.run(async () => (await api(`invitations/${i.id}`, "DELETE"), showToast("Invitation annulée."), reload()))}>
                      Annuler
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
        <Card>
          <CardHeader icon={ShieldCheck} title="Qui fait quoi" subtitle="Dans l'ordre où chacun intervient." />
          <ol className="divide-y divide-line">
            {roles.sorted.map((r) => (
              <li key={r.id} className="px-5 py-3">
                <p className="flex items-center justify-between gap-2 text-sm font-semibold text-ink">
                  {r.label}
                  <Badge tone={held.has(r.code) ? "green" : "gray"}>{active.filter((m) => m.roles.some((x) => x.role === r.code)).length}</Badge>
                </p>
                <p className="text-[13px] text-muted">{DUTY[r.code] ?? "Rôle propre à l'établissement."}</p>
              </li>
            ))}
          </ol>
        </Card>
      </div>
      {inviting && <InviteDialog {...inviting} onClose={() => setInviting(null)} onDone={reload} />}
      {granting && <GrantDialog m={granting} onClose={() => setGranting(null)} onDone={() => (setGranting(null), reload())} />}
      {linking && <LinkDialog m={linking} teachers={(teachers.data ?? []).filter((t) => !t.global_user_id)} onClose={() => setLinking(null)} onDone={() => (setLinking(null), reload())} />}
      <Modal
        open={!!removing}
        onClose={() => setRemoving(null)}
        size="sm"
        title={`Retirer l'accès de ${removing?.email ?? ""} ?`}
        footer={
          <>
            <Button onClick={() => setRemoving(null)}>Annuler</Button>
            <Button variant="danger" disabled={act.busy} onClick={() => act.run(async () => (await api(`members/${removing!.user}/revoke`, "POST", {}), setRemoving(null), showToast("Accès retiré."), reload()))}>
              Retirer l&apos;accès
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">Cette personne est déconnectée aussitôt et perd ses rôles. Ce qu&apos;elle a saisi est conservé.</p>
      </Modal>
    </div>
  );
}

function RoleField({ value, onChange, exclude = [] }: { value: string; onChange: (r: string) => void; exclude?: string[] }) {
  const roles = useRoles();
  return (
    <Field label="Rôle" htmlFor="ur" required hint={DUTY[value]}>
      <Select id="ur" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choisir…</option>
        {roles.sorted.filter((r) => !exclude.includes(r.code)).map((r) => (
          <option key={r.id} value={r.code}>
            {r.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/** Crée l'invitation, puis montre son lien une seule fois. */
export function InviteDialog({ email: startEmail, role: startRole, fixed = false, onClose, onDone }: { email: string; role: string; fixed?: boolean; onClose: () => void; onDone: () => void }) {
  const act = useAction();
  const [email, setEmail] = useState(startEmail);
  const [role, setRole] = useState(startRole);
  const [link, setLink] = useState("");
  return (
    <Modal
      open
      onClose={onClose}
      title={fixed ? "Donner accès à l'application mobile" : "Inviter une personne"}
      footer={
        link ? (
          <Button variant="primary" onClick={onClose}>
            Terminé
          </Button>
        ) : (
          <>
            <Button onClick={onClose}>Annuler</Button>
            <Button
              variant="primary"
              disabled={act.busy || !/^\S+@\S+\.\S+$/.test(email) || !role}
              onClick={() =>
                act.run(async () => {
                  const r = await api<{ token: string }>("invitations", "POST", { email: email.trim(), role });
                  setLink(`${window.location.origin}/invitation/#${r.token}`);
                  onDone();
                })
              }
            >
              Créer le lien
            </Button>
          </>
        )
      }
    >
      {link ? (
        <Callout tone="green" icon={Mail} title="Lien d'invitation prêt">
          <p>
            Envoyez-le à <b>{email}</b>. Il est valable 7 jours et ne sera plus affiché.
          </p>
          <div className="mt-2 flex gap-2">
            <input readOnly aria-label="Lien d'invitation" className={cn(inputClass, "min-w-0 flex-1 font-mono text-[12px]")} value={link} onFocus={(e) => e.currentTarget.select()} />
            <Button size="sm" icon={Copy} onClick={() => navigator.clipboard.writeText(link).then(() => showToast("Lien copié."), () => showToast("Copie impossible : sélectionnez le lien.", "warning"))}>
              Copier
            </Button>
          </div>
          <p className="mt-2">La personne choisit son mot de passe{role === "enseignant" ? ", puis se connecte dans l'application mobile avec ce courriel. Son compte est relié à la fiche qui porte ce même courriel." : " et arrive dans son espace."}</p>
        </Callout>
      ) : (
        <div className="space-y-4">
          <Field label="Courriel" htmlFor="ue" required>
            <input id="ue" type="email" className={inputClass} value={email} readOnly={fixed} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          {fixed ? (
            <p className="flex items-start gap-2 text-sm text-muted">
              <Smartphone aria-hidden className="mt-0.5 size-4 shrink-0" /> {DUTY.enseignant}
            </p>
          ) : (
            <RoleField value={role} onChange={setRole} />
          )}
        </div>
      )}
    </Modal>
  );
}

function GrantDialog({ m, onClose, onDone }: { m: Member; onClose: () => void; onDone: () => void }) {
  const act = useAction();
  const [role, setRole] = useState("");
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Ajouter un rôle"
      description={m.email}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" disabled={act.busy || !role} onClick={() => act.run(async () => (await api("role-assignments", "POST", { user: m.user, role }), showToast("Rôle ajouté."), onDone()))}>
            Ajouter
          </Button>
        </>
      }
    >
      <RoleField value={role} onChange={setRole} exclude={m.roles.map((r) => r.role)} />
    </Modal>
  );
}

function LinkDialog({ m, teachers, onClose, onDone }: { m: Member; teachers: Teacher[]; onClose: () => void; onDone: () => void }) {
  const act = useAction();
  const [id, setId] = useState(() => teachers.find((t) => t.email?.toLowerCase() === m.email.toLowerCase())?.id ?? "");
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Relier à une fiche d'enseignant"
      description={m.email}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" disabled={act.busy || !id} onClick={() => act.run(async () => (await api(`teachers/${id}`, "PATCH", { global_user_id: m.user }), showToast("Compte relié."), onDone()))}>
            Relier
          </Button>
        </>
      }
    >
      <Field label="Enseignant" htmlFor="ut" required hint="Seules les fiches sans compte sont proposées.">
        <Select id="ut" value={id} onChange={(e) => setId(e.target.value)}>
          <option value="">Choisir…</option>
          {[...teachers].sort((a, b) => teacherName(a).localeCompare(teacherName(b))).map((t) => (
            <option key={t.id} value={t.id}>
              {teacherName(t)}
            </option>
          ))}
        </Select>
      </Field>
    </Modal>
  );
}
