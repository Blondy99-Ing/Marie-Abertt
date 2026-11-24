"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building,
  Building2,
  CalendarClock,
  CalendarDays,
  CircleCheck,
  CircleHelp,
  Clock,
  Eye,
  Info,
  ListChecks,
  Network,
  Pencil,
  Plus,
  Save,
  SlidersHorizontal,
  Star,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { BUILDINGS, DAYS_SHORT, FLOORS } from "@/lib/data";
import { typeCount } from "@/lib/org";
import { markStep, selectFloor, showToast, usePersisted, useStore } from "@/lib/store";
import { DEFAULT_DAYS, DEFAULT_SLOTS, type Slot } from "@/lib/defaults";
import { ActionBar, Badge, Button, ButtonLink, Callout, Card, Checkbox, CheckList, Field, Modal, PageHeader, SectionNumber, Select, Toggle, inputClass } from "@/components/ui";
import { ConfigStepper } from "./steppers";

const TIMES = Array.from({ length: 57 }, (_, i) => {
  const m = 6 * 60 + i * 15;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const fmtDur = (min: number) => (min % 60 === 0 ? `${min / 60} h` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`);


const SECTIONS = [
  { id: "horaires", label: "Horaires", sub: "Jours et créneaux", icon: CalendarClock },
  { id: "calendrier", label: "Calendrier académique", icon: CalendarDays },
  { id: "contraintes", label: "Contraintes de planification", icon: SlidersHorizontal },
  { id: "affectation", label: "Règles d'affectation", icon: ListChecks },
  { id: "preferences", label: "Préférences", icon: Star },
];

const DEFAULT_TOGGLES: Record<string, boolean> = { a: true, b: true, c: true, d: false, e: true, f: false };

export function ReglesScreen() {
  const router = useRouter();
  const org = useStore((s) => s.org);
  const pedagogy = useStore((s) => s.pedagogy);
  const rooms = useStore((s) => s.rooms);

  const [section, setSection] = useState("horaires");
  const [days, setDays] = usePersisted("regles.days", DEFAULT_DAYS);
  const [slots, setSlots] = usePersisted("regles.slots", DEFAULT_SLOTS);
  const [lesson, setLesson] = usePersisted("regles.lesson", "2 heures");
  const [pause, setPause] = usePersisted("regles.pause", "15 minutes");
  const [saturday, setSaturday] = usePersisted("regles.saturday", true);
  const [evening, setEvening] = usePersisted("regles.evening", false);
  const [overview, setOverview] = useState(false);
  const [help, setHelp] = useState(false);
  const [campus, setCampus] = usePersisted("regles.campus", "Tous les campus");

  const sorted = [...slots].sort((a, b) => toMin(a.start) - toMin(b.start));
  const slotErrors = new Map<number, string>();
  sorted.forEach((s, i) => {
    if (toMin(s.end) <= toMin(s.start)) slotErrors.set(s.id, "La fin doit suivre le début.");
    else if (i > 0 && toMin(s.start) < toMin(sorted[i - 1].end)) slotErrors.set(s.id, `Chevauche ${sorted[i - 1].label || "le créneau précédent"}.`);
  });
  const dayCount = days.filter(Boolean).length;
  const minutesPerDay = slots.reduce((n, s) => n + Math.max(0, toMin(s.end) - toMin(s.start)), 0);
  const weekly = (minutesPerDay * dayCount) / 60;
  const range = sorted.length ? `${sorted[0].start} – ${sorted[sorted.length - 1].end}` : "—";

  // Vérification : lue dans l'état réel des écrans précédents.
  const root = org.find((n) => n.parentId === null)!;
  const fil = Object.values(pedagogy);
  const levels = fil.reduce((n, f) => n + f.levels.length, 0);
  const classes = fil.reduce((n, f) => n + f.classes.length, 0);
  const groups = fil.reduce((n, f) => n + f.classes.reduce((m, c) => m + c.groups.length, 0), 0);
  const usedFloors = new Set(rooms.map((r) => r.floorId));
  const bare = rooms.filter((r) => r.equipments.length === 0);
  const checks = [
    { icon: Building, label: "Établissement", detail: "Informations complètes", ok: !!root.name && !!root.code, href: "/configuration/identite/" },
    { icon: Network, label: "Organisation", detail: `${typeCount(org, "Campus")} campus, ${typeCount(org, "Département")} départements, ${typeCount(org, "Filière")} filières`, ok: typeCount(org, "Filière") > 0, href: "/configuration/organisation/" },
    { icon: BookOpen, label: "Pédagogie", detail: `${levels} niveaux, ${classes} classes, ${groups} groupes`, ok: classes > 0, href: "/configuration/pedagogie/" },
    { icon: Building2, label: "Infrastructures", detail: `${rooms.length} salles, ${usedFloors.size} étages occupés, ${BUILDINGS.length} bâtiments`, ok: rooms.length > 0, href: "/configuration/infrastructures/" },
    { icon: SlidersHorizontal, label: "Règles & contraintes", detail: `${dayCount} jours, ${slots.length} créneaux`, ok: dayCount > 0 && slots.length > 0 && slotErrors.size === 0, href: "#horaires" },
  ];
  const ready = checks.every((c) => c.ok);
  const todo = checks.filter((c) => !c.ok).length;

  const addSlot = () => {
    const last = sorted[sorted.length - 1];
    const startM = last ? toMin(last.end) + 15 : 8 * 60;
    const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    const s = fmt(Math.min(startM, 20 * 60));
    const e = fmt(Math.min(startM + 120, 20 * 60 + 15));
    const id = Math.max(0, ...slots.map((x) => x.id)) + 1;
    setSlots([...slots, { id, start: s, end: e, label: `Créneau ${slots.length + 1}` }]);
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader
        icon={SlidersHorizontal}
        title="Règles de fonctionnement et validation"
        subtitle="Définissez vos horaires, contraintes et règles de planification, puis vérifiez que tout est prêt."
        actions={
          <>
            <Button icon={Eye} variant="soft" onClick={() => setOverview(true)}>
              Voir l&apos;aperçu global
            </Button>
            <Button icon={CircleHelp} onClick={() => setHelp(true)}>
              Aide
            </Button>
          </>
        }
      />
      <ConfigStepper current={4} />

      <div className="grid gap-5 xl:grid-cols-[230px_minmax(0,1fr)] 2xl:grid-cols-[230px_minmax(0,1fr)_400px]">
        <nav aria-label="Sections des règles" className="grid gap-2 self-start sm:grid-cols-5 xl:grid-cols-1">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-current={section === s.id ? "true" : undefined}
              onClick={() => setSection(s.id)}
              className={cn(
                "flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-left",
                section === s.id ? "border-brand-200 bg-brand-50 text-brand-700" : "border-line bg-white text-ink hover:border-brand-200",
              )}
            >
              <s.icon aria-hidden className="size-5 shrink-0" />
              <span>
                <span className="block text-sm font-bold">{s.label}</span>
                {s.sub && <span className="block text-xs">{s.sub}</span>}
              </span>
            </button>
          ))}
        </nav>

        <Card id="horaires" className="min-w-0">
          {section === "horaires" && (
            <div className="space-y-6 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex gap-3">
                  <CalendarClock aria-hidden className="mt-0.5 size-6 text-brand-600" />
                  <div>
                    <h2 className="text-lg font-bold text-ink">Horaires d&apos;enseignement</h2>
                    <p className="text-sm text-muted">Définissez les jours de cours et les créneaux horaires par défaut.</p>
                  </div>
                </div>
                <Field label="Campus concerné" htmlFor="rg-campus" className="w-52">
                  <Select id="rg-campus" value={campus} onChange={(e) => setCampus(e.target.value)}>
                    <option>Tous les campus</option>
                    <option>Campus Douala</option>
                    <option>Campus Yaoundé</option>
                    <option>Campus Bafoussam</option>
                  </Select>
                </Field>
              </div>

              <section aria-labelledby="jours">
                <h3 id="jours" className="flex items-center gap-2.5 font-bold text-ink">
                  <SectionNumber n={1} /> Jours de cours
                </h3>
                <div className="mt-3 flex flex-wrap gap-2">
                  {[...DAYS_SHORT, "Dim"].map((d, i) => (
                    <label
                      key={d}
                      className={cn(
                        "flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-4 text-sm font-semibold",
                        days[i] ? "border-brand-200 bg-brand-50 text-brand-700" : "border-line text-ink",
                      )}
                    >
                      <input type="checkbox" className="size-4 accent-brand-600" checked={days[i]} onChange={(e) => setDays(days.map((x, j) => (j === i ? e.target.checked : x)))} />
                      {d}
                    </label>
                  ))}
                </div>
                {dayCount === 0 && <p className="mt-2 text-[13px] font-medium text-red-700">Cochez au moins un jour de cours.</p>}
              </section>

              <section aria-labelledby="creneaux">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 id="creneaux" className="flex items-center gap-2.5 font-bold text-ink">
                    <SectionNumber n={2} /> Créneaux horaires par jour
                  </h3>
                  <Button size="sm" variant="soft" icon={Plus} onClick={addSlot}>
                    Ajouter un créneau
                  </Button>
                </div>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[620px] text-sm">
                    <thead className="bg-surface text-left text-xs uppercase tracking-wide text-muted">
                      <tr>
                        <th scope="col" className="px-3 py-2.5 font-semibold">#</th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">Début</th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">Fin</th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">Durée</th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">Libellé (optionnel)</th>
                        <th scope="col" className="px-3 py-2.5 text-right font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {sorted.map((s, i) => {
                        const err = slotErrors.get(s.id);
                        const upd = (patch: Partial<Slot>) => setSlots(slots.map((x) => (x.id === s.id ? { ...x, ...patch } : x)));
                        return (
                          <tr key={s.id} className={err ? "bg-red-50/50" : undefined}>
                            <td className="px-3 py-2 font-semibold text-ink">{i + 1}</td>
                            <td className="px-3 py-2">
                              <Select aria-label={`Début du créneau ${i + 1}`} value={s.start} onChange={(e) => upd({ start: e.target.value })} className="py-2">
                                {TIMES.map((t) => (
                                  <option key={t}>{t}</option>
                                ))}
                              </Select>
                            </td>
                            <td className="px-3 py-2">
                              <Select aria-label={`Fin du créneau ${i + 1}`} value={s.end} onChange={(e) => upd({ end: e.target.value })} className="py-2">
                                {TIMES.map((t) => (
                                  <option key={t}>{t}</option>
                                ))}
                              </Select>
                            </td>
                            <td className="px-3 py-2">
                              {err ? <span className="text-[13px] font-medium text-red-700">{err}</span> : <span className="text-ink">{fmtDur(toMin(s.end) - toMin(s.start))}</span>}
                            </td>
                            <td className="px-3 py-2">
                              <input aria-label={`Libellé du créneau ${i + 1}`} className={cn(inputClass, "py-2")} value={s.label} onChange={(e) => upd({ label: e.target.value })} />
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex justify-end gap-1">
                                <button type="button" aria-label={`Renommer le créneau ${i + 1}`} onClick={() => document.querySelector<HTMLInputElement>(`[aria-label="Libellé du créneau ${i + 1}"]`)?.focus()} className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-brand-600 hover:bg-brand-50">
                                  <Pencil aria-hidden className="size-4" />
                                </button>
                                <button type="button" aria-label={`Supprimer le créneau ${i + 1}`} onClick={() => setSlots(slots.filter((x) => x.id !== s.id))} className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-red-600 hover:bg-red-50">
                                  <Trash2 aria-hidden className="size-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <Callout tone="blue" icon={Info} className="mt-3">
                  {slots.length} créneau{slots.length > 1 ? "x" : ""} configuré{slots.length > 1 ? "s" : ""} ({weekly.toLocaleString("fr-FR")} h / semaine sur {dayCount} jour{dayCount > 1 ? "s" : ""}).
                </Callout>
              </section>

              <section aria-labelledby="complementaires">
                <h3 id="complementaires" className="flex items-center gap-2.5 font-bold text-ink">
                  <SectionNumber n={3} /> Temps et règles complémentaires
                </h3>
                <div className="mt-3 grid gap-4 md:grid-cols-3">
                  <Field label="Durée d'un cours" htmlFor="rg-lesson">
                    <Select id="rg-lesson" value={lesson} onChange={(e) => setLesson(e.target.value)}>
                      <option>1 heure</option>
                      <option>1 h 30</option>
                      <option>2 heures</option>
                    </Select>
                  </Field>
                  <Field label="Pause entre deux cours" htmlFor="rg-pause">
                    <Select id="rg-pause" value={pause} onChange={(e) => setPause(e.target.value)}>
                      <option>Aucune</option>
                      <option>10 minutes</option>
                      <option>15 minutes</option>
                      <option>30 minutes</option>
                    </Select>
                  </Field>
                  <div>
                    <p className="mb-1.5 text-[13px] font-semibold text-ink">Plage horaire globale</p>
                    <p className="flex min-h-11 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm text-ink">
                      <Clock aria-hidden className="size-4 text-muted" />
                      {range}
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
                  <Checkbox checked={saturday} onChange={setSaturday} label="Autoriser les cours le samedi (cas particuliers)" />
                  <Checkbox checked={evening} onChange={setEvening} label="Autoriser les cours le soir (après 18h15)" />
                </div>
              </section>
            </div>
          )}

          {section !== "horaires" && <OtherSection id={section} />}
        </Card>

        <aside className="space-y-4 xl:col-span-2 2xl:col-span-1">
          <Card className="p-5">
            <div className="flex items-start gap-3">
              <CircleCheck aria-hidden className={cn("size-7 shrink-0", ready ? "text-emerald-600" : "text-amber-500")} />
              <div>
                <h2 className="text-lg font-bold text-ink">Vérification de la configuration</h2>
                <p className="text-sm text-muted">Nous avons analysé votre configuration.</p>
              </div>
            </div>
            <div className={cn("mt-4 rounded-xl px-4 py-5 text-center", ready ? "bg-emerald-50" : "bg-amber-50")} role="status">
              {ready ? (
                <>
                  <CircleCheck aria-hidden className="mx-auto size-8 text-emerald-600" />
                  <p className="mt-2 text-lg font-extrabold text-ink">Configuration prête !</p>
                  <p className="text-sm text-muted">Vous pouvez maintenant générer vos emplois du temps.</p>
                </>
              ) : (
                <>
                  <TriangleAlert aria-hidden className="mx-auto size-8 text-amber-600" />
                  <p className="mt-2 text-lg font-extrabold text-ink">
                    {todo} point{todo > 1 ? "s" : ""} à revoir
                  </p>
                  <p className="text-sm text-muted">Corrigez-les pour passer à la planification.</p>
                </>
              )}
            </div>
            <ul className="mt-4 divide-y divide-line">
              {checks.map((c) => (
                <li key={c.label} className="flex items-center gap-3 py-3">
                  <c.icon aria-hidden className="size-5 shrink-0 text-ink" />
                  <div className="min-w-0 flex-1">
                    <Link href={c.href} className="text-sm font-bold text-ink hover:underline">
                      {c.label}
                    </Link>
                    <p className="text-[13px] text-muted">{c.detail}</p>
                  </div>
                  {c.ok ? <Badge tone="green" icon={CircleCheck}>OK</Badge> : <Badge tone="orange" icon={TriangleAlert}>À revoir</Badge>}
                </li>
              ))}
            </ul>
          </Card>
          {bare.length > 0 && (
            <Callout tone="orange" icon={TriangleAlert} title="1 recommandation">
              <p>
                {bare.length === 1 ? `La salle ${bare[0].name} n'a` : `${bare.length} salles n'ont`} pas d&apos;équipement renseigné.
              </p>
              <Link
                href="/configuration/infrastructures/"
                onClick={() => selectFloor(bare[0].floorId)}
                className="mt-1 inline-flex min-h-9 items-center gap-1 font-semibold text-brand-700 underline"
              >
                Voir les salles <ArrowRight aria-hidden className="size-4" />
              </Link>
            </Callout>
          )}
        </aside>
      </div>

      <ActionBar
        left={
          <ButtonLink href="/configuration/infrastructures/" icon={ArrowLeft}>
            Précédent
          </ButtonLink>
        }
        right={
          <>
            <Button
              icon={Save}
              onClick={() => {
                if (ready) markStep("regles");
                showToast(ready ? "Configuration validée et enregistrée." : "Configuration enregistrée. Il reste des points à revoir avant la planification.", ready ? "success" : "warning");
                router.push("/");
              }}
            >
              Enregistrer et quitter
            </Button>
            <Button
              variant="primary"
              icon={CalendarClock}
              iconRight={ArrowRight}
              disabled={!ready}
              onClick={() => {
                markStep("regles");
                showToast("Configuration validée : place à la planification.");
                router.push("/planification/campagne/");
              }}
            >
              Passer à la planification
            </Button>
          </>
        }
      />

      <Modal open={overview} onClose={() => setOverview(false)} title="Aperçu global de la configuration" size="md" footer={<Button variant="primary" onClick={() => setOverview(false)}>Fermer</Button>}>
        <dl className="grid gap-3 sm:grid-cols-2">
          {[
            ["Établissement", `${root.name} (${root.code})`],
            ["Campus", String(typeCount(org, "Campus"))],
            ["Filières", String(typeCount(org, "Filière"))],
            ["Niveaux / classes / groupes", `${levels} / ${classes} / ${groups}`],
            ["Salles", `${rooms.length} sur ${FLOORS.length} étages déclarés`],
            ["Jours de cours", [...DAYS_SHORT, "Dim"].filter((_, i) => days[i]).join(", ") || "aucun"],
            ["Créneaux", `${slots.length} par jour, ${range}`],
            ["Volume hebdomadaire", `${weekly.toLocaleString("fr-FR")} h`],
          ].map(([k, v]) => (
            <div key={k} className="rounded-lg bg-surface px-3 py-2.5">
              <dt className="text-xs font-semibold text-muted">{k}</dt>
              <dd className="mt-0.5 text-sm font-semibold text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      </Modal>

      <Modal open={help} onClose={() => setHelp(false)} title="Aide — règles et validation" size="sm" footer={<Button variant="primary" onClick={() => setHelp(false)}>J&apos;ai compris</Button>}>
        <CheckList
          items={[
            "Les créneaux définissent la grille de base que le moteur de planification remplit.",
            "Un créneau qui chevauche le précédent est signalé en rouge et bloque la validation.",
            "Le panneau de droite relit les écrans précédents : une correction y est visible immédiatement.",
          ]}
        />
      </Modal>
    </div>
  );
}

/** Sections secondaires : contenu déduit (la maquette ne montre que « Horaires »). */
function OtherSection({ id }: { id: string }) {
  const [toggles, setToggles] = usePersisted("regles.toggles", DEFAULT_TOGGLES);
  const t = (k: string, label: string, description?: string) => (
    <Toggle key={k} checked={toggles[k]} onChange={(v) => setToggles({ ...toggles, [k]: v })} label={label} description={description} />
  );
  const content: Record<string, { title: string; body: React.ReactNode }> = {
    calendrier: {
      title: "Calendrier académique",
      body: (
        <ul className="divide-y divide-line rounded-xl border border-line text-sm">
          {[
            ["Semestre 1", "04 nov. 2026 → 28 févr. 2027", "blue"],
            ["Vacances de fin d'année", "21 déc. 2026 → 03 janv. 2027", "orange"],
            ["Semestre 2", "08 mars 2027 → 30 juin 2027", "blue"],
            ["Session de rattrapage", "05 juil. 2027 → 23 juil. 2027", "violet"],
          ].map(([a, b, tone]) => (
            <li key={a} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <span className="font-semibold text-ink">{a}</span>
              <Badge tone={tone as "blue"}>{b}</Badge>
            </li>
          ))}
        </ul>
      ),
    },
    contraintes: {
      title: "Contraintes de planification",
      body: (
        <div className="space-y-4">
          {t("a", "Aucune double réservation de salle", "Contrainte forte : jamais deux séances dans la même salle au même moment.")}
          {t("b", "Respect strict des disponibilités", "Contrainte forte : aucune séance hors des plages déclarées par l'enseignant.")}
          {t("c", "Capacité de salle suffisante", "La salle doit accueillir l'effectif du groupe.")}
          {t("d", "Limiter à 4 h de cours consécutives", "Contrainte souple : le moteur l'évite autant que possible.")}
        </div>
      ),
    },
    affectation: {
      title: "Règles d'affectation",
      body: (
        <div className="space-y-4">
          {t("e", "Prioriser les salles du département", "Une salle réservée à un département lui est proposée en premier.")}
          {t("f", "Autoriser un enseignant sur plusieurs campus le même jour", "Désactivé : évite les déplacements entre Douala, Yaoundé et Bafoussam.")}
        </div>
      ),
    },
    preferences: {
      title: "Préférences",
      body: (
        <div className="space-y-4">
          {t("a", "Regrouper les CM en matinée")}
          {t("c", "Éviter les créneaux isolés dans la journée")}
          {t("d", "Laisser le vendredi après-midi libre")}
        </div>
      ),
    },
  };
  const c = content[id];
  return (
    <div className="space-y-4 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold text-ink">{c.title}</h2>
        <span className="rounded-md border border-dashed border-amber-400 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">Section déduite</span>
      </div>
      {c.body}
    </div>
  );
}
