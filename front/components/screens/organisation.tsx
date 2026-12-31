"use client";

import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  CalendarDays,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  CircleCheck,
  CircleHelp,
  Copy,
  FileText,
  Info,
  Network,
  Pencil,
  Plus,
  Search,
  Settings2,
  Trash2,
  TriangleAlert,
  UserRound,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { ALL_ORG_TYPES, ORG_TYPES } from "@/lib/data";
import { formatDate } from "@/lib/format";
import { childrenOf, descendantIds, pathTo, suggestCode, typeCount } from "@/lib/org";
import {
  addOrgNode,
  collapseAllOrg,
  deleteOrgNode,
  duplicateOrgNode,
  expandAllOrg,
  moveOrgNode,
  selectOrg,
  showToast,
  toggleArchiveOrgNode,
  markStep,
  toggleOrg,
  updateOrgNode,
  usePersisted,
  useStore,
} from "@/lib/store";
import { DEFAULT_DAYS, DEFAULT_PERIOD, DEFAULT_SLOTS } from "@/lib/defaults";
import type { OrgNode, OrgType } from "@/lib/types";
import {
  ActionBar,
  Badge,
  Button,
  ButtonLink,
  Card,
  CardHeader,
  CheckList,
  Field,
  Modal,
  PageHeader,
  Select,
  Tabs,
  Toggle,
  inputClass,
} from "@/components/ui";
import { ConfigStepper } from "./steppers";
import { OrgTree, TYPE_ICON } from "./org-tree";

export function OrganisationScreen() {
  const router = useRouter();
  const org = useStore((s) => s.org);
  const selectedId = useStore((s) => s.orgSelected);
  const expanded = useStore((s) => s.orgExpanded);
  const node = org.find((n) => n.id === selectedId) ?? org[0];

  const [query, setQuery] = useState("");
  const [addType, setAddType] = useState<OrgType | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState("info");

  // Quitte le mode édition quand on sélectionne une autre entité.
  const [prevSelected, setPrevSelected] = useState(selectedId);
  if (prevSelected !== selectedId) {
    setPrevSelected(selectedId);
    setEditing(false);
  }

  const isRoot = node.parentId === null;
  const descendants = descendantIds(org, node.id);

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader
        icon={Network}
        title="Configuration de l'établissement"
        subtitle="Mise en service · Groupe Marie-Albert"
        actions={
          <Badge tone="green" icon={CircleCheck}>
            Enregistrement automatique
          </Badge>
        }
      />
      <ConfigStepper current={1} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-ink">
            Étape 2 : Construire l&apos;organisation <span className="font-semibold text-muted">(Arborescence)</span>
          </h2>
          <p className="mt-1 text-sm text-muted">
            Définissez la structure de votre établissement : campus, facultés, écoles, départements, filières, options, etc.
          </p>
        </div>
        <Button icon={CircleHelp} onClick={() => setHelp(true)}>
          Aide
        </Button>
      </div>

      <div className="grid gap-5 xl:grid-cols-[340px_minmax(0,1fr)] 2xl:grid-cols-[360px_minmax(0,1fr)_290px]">
        {/* ── Arborescence ── */}
        <Card className="flex flex-col">
          <CardHeader icon={Network} title="Structure de l'établissement" right={<Badge tone="violet">{org.length} entités</Badge>} />
          <div className="space-y-3 px-4 pb-2 pt-4">
            <div className="relative">
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input
                className={cn(inputClass, "pl-9")}
                placeholder="Rechercher une entité…"
                aria-label="Rechercher une entité"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="flex gap-1">
              <Button size="sm" variant="ghost" icon={ChevronsUpDown} onClick={expandAllOrg}>
                Tout déployer
              </Button>
              <Button size="sm" variant="ghost" icon={ChevronsDownUp} onClick={collapseAllOrg}>
                Tout replier
              </Button>
            </div>
          </div>
          <div className="max-h-[560px] flex-1 overflow-y-auto px-3 pb-3">
            <OrgTree org={org} selected={node.id} expanded={expanded} onSelect={selectOrg} onToggle={toggleOrg} query={query} label="Structure de l'établissement" />
          </div>
          <div className="border-t border-line p-3">
            <button
              type="button"
              onClick={() => setAddType(ORG_TYPES[0])}
              className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-violet-300 bg-violet-50 text-sm font-semibold text-violet-700 hover:bg-violet-100"
            >
              <Plus aria-hidden className="size-4" />
              Ajouter une entité sous « {node.name} »
            </button>
          </div>
        </Card>

        {/* ── Détails ── */}
        <Card>
          <CardHeader
            icon={FileText}
            title="Détails de l'entité"
            right={node.status === "actif" ? <Badge tone="green" icon={CircleCheck}>Actif</Badge> : <Badge tone="gray">Archivé</Badge>}
          />
          <div className="p-5">
            <EntityHeading node={node} org={org} />
            <Tabs
              className="mt-4"
              label="Sections de l'entité"
              value={tab}
              onChange={setTab}
              tabs={[
                { id: "info", label: "Informations", icon: Info },
                { id: "herites", label: "Paramètres hérités", icon: Settings2 },
                { id: "resp", label: "Responsables", icon: Users },
                { id: "notes", label: "Notes", icon: FileText },
              ]}
            />
            <div className="pt-5">
              {tab === "info" && <InfoTab key={node.id} node={node} org={org} editing={editing} setEditing={setEditing} />}
              {tab === "herites" && <InheritedTab node={node} org={org} />}
              {tab === "resp" && <ResponsablesTab key={node.id} node={node} />}
              {tab === "notes" && <NotesTab key={node.id} node={node} />}
            </div>
          </div>
        </Card>

        {/* ── Actions + aperçu ── */}
        <div className="grid content-start gap-5 md:grid-cols-2 xl:col-span-2 2xl:col-span-1 2xl:grid-cols-1">
          <Card>
            <CardHeader icon={Settings2} title="Actions sur l'entité" />
            <div className="space-y-2 p-4">
              <AddSplitButton onPick={setAddType} />
              <Button
                className="w-full justify-start"
                icon={Pencil}
                onClick={() => {
                  setTab("info");
                  setEditing(true);
                }}
              >
                Modifier
              </Button>
              <Button className="w-full justify-start" icon={ArrowRightLeft} disabled={isRoot} onClick={() => setMoveOpen(true)}>
                Déplacer
              </Button>
              <Button
                className="w-full justify-start"
                icon={Copy}
                disabled={isRoot}
                onClick={() => {
                  duplicateOrgNode(node.id);
                  showToast(`« ${node.name} » dupliquée avec ses ${descendants.length} sous-entités.`);
                }}
              >
                Dupliquer
              </Button>
              <Button
                className="w-full justify-start"
                icon={node.status === "actif" ? Archive : ArchiveRestore}
                disabled={isRoot}
                onClick={() => {
                  toggleArchiveOrgNode(node.id);
                  showToast(node.status === "actif" ? `« ${node.name} » archivée. Elle reste consultable.` : `« ${node.name} » réactivée.`, "info");
                }}
              >
                {node.status === "actif" ? "Archiver" : "Réactiver"}
              </Button>
              <Button className="w-full justify-start" variant="danger" icon={Trash2} disabled={isRoot} onClick={() => setDeleteOpen(true)}>
                Supprimer
              </Button>
              {isRoot && <p className="pt-1 text-xs text-muted">La racine du groupe ne peut être ni déplacée, ni archivée, ni supprimée.</p>}
            </div>
          </Card>
          <OverviewCard org={org} />
        </div>
      </div>

      <ActionBar
        left={
          <ButtonLink href="/configuration/identite/" icon={ArrowLeft}>
            Précédent
          </ButtonLink>
        }
        right={
          <Button variant="primary" iconRight={ArrowRight} onClick={() => router.push("/configuration/pedagogie/")}>
            Suivant : Pédagogie
          </Button>
        }
      />

      <AddModal key={`${node.id}-${addType}`} open={addType !== null} initialType={addType ?? "Campus"} parent={node} org={org} onClose={() => setAddType(null)} />
      <MoveModal key={`mv-${node.id}`} open={moveOpen} node={node} org={org} onClose={() => setMoveOpen(false)} />
      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={`Supprimer « ${node.name} » ?`}
        size="sm"
        footer={
          <>
            <Button onClick={() => setDeleteOpen(false)}>Annuler</Button>
            <Button
              icon={Archive}
              onClick={() => {
                toggleArchiveOrgNode(node.id);
                setDeleteOpen(false);
                showToast(`« ${node.name} » archivée plutôt que supprimée.`, "info");
              }}
            >
              Archiver plutôt
            </Button>
            <Button
              variant="danger"
              icon={Trash2}
              onClick={() => {
                const name = node.name;
                deleteOrgNode(node.id);
                setDeleteOpen(false);
                showToast(`« ${name} » et ${descendants.length} sous-entité(s) supprimées.`, "warning");
              }}
            >
              Supprimer définitivement
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p>
            Cette entité et <strong>{descendants.length} sous-entité(s)</strong> seront supprimées de l&apos;arborescence. Les classes, règles locales et
            affectations qui y sont rattachées ne seront plus planifiables.
          </p>
          <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-amber-900">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            L&apos;archivage conserve l&apos;historique et reste réversible : c&apos;est l&apos;option recommandée.
          </p>
        </div>
      </Modal>

      <Modal open={help} onClose={() => setHelp(false)} title="Aide — arborescence" size="sm" footer={<Button variant="primary" onClick={() => setHelp(false)}>J&apos;ai compris</Button>}>
        <CheckList
          items={[
            "L'arbre n'a pas de profondeur limite : créez autant de niveaux que votre établissement en compte.",
            "Chaque entité hérite des paramètres de son parent (calendrier, créneaux, règles), modifiables localement.",
            "Le déplacement conserve les sous-entités et montre l'impact avant validation.",
          ]}
        />
      </Modal>
    </div>
  );
}

/* ═══ Sous-composants ════════════════════════════════════════ */

function EntityHeading({ node, org }: { node: OrgNode; org: OrgNode[] }) {
  const Icon = TYPE_ICON[node.type];
  const path = pathTo(org, node.id).slice(0, -1);
  return (
    <div className="flex items-start gap-4">
      <span className="inline-flex size-14 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
        <Icon aria-hidden className="size-7" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-xl font-extrabold text-ink">{node.name}</h3>
          <Badge tone="violet">{node.type}</Badge>
        </div>
        <p className="mt-1 text-sm text-muted">{path.length ? path.map((p) => p.name).join(" › ") : "Groupe d'établissements (racine)"}</p>
      </div>
    </div>
  );
}

function InfoTab({ node, org, editing, setEditing }: { node: OrgNode; org: OrgNode[]; editing: boolean; setEditing: (v: boolean) => void }) {
  const [f, setF] = useState({ name: node.name, code: node.code, type: node.type, parentId: node.parentId ?? "", description: node.description });
  const [error, setError] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) nameRef.current?.focus();
  }, [editing]);
  const forbidden = new Set([node.id, ...descendantIds(org, node.id)]);
  const parents = org.filter((n) => !forbidden.has(n.id));
  const isRoot = node.parentId === null;

  const counts = (["Campus", "Faculté", "École", "Département", "Filière"] as OrgType[]).map((t) => ({
    t,
    n: descendantIds(org, node.id).filter((id) => org.find((x) => x.id === id)?.type === t).length,
  }));

  const save = () => {
    if (!f.name.trim()) {
      setError("Le nom est obligatoire.");
      return;
    }
    updateOrgNode(node.id, { name: f.name.trim(), code: f.code.trim(), type: f.type, description: f.description });
    if (!isRoot && f.parentId && f.parentId !== node.parentId) moveOrgNode(node.id, f.parentId);
    markStep("organisation");
    setEditing(false);
    setError("");
    showToast(`« ${f.name.trim()} » enregistrée.`);
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Nom" required htmlFor="ent-name" error={error}>
          <input ref={nameRef} id="ent-name" className={inputClass} value={f.name} disabled={!editing} onChange={(e) => setF({ ...f, name: e.target.value })} aria-invalid={!!error} />
        </Field>
        <Field label="Code" htmlFor="ent-code">
          <input id="ent-code" className={inputClass} value={f.code} disabled={!editing} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} />
        </Field>
        <Field label="Type d'entité" required htmlFor="ent-type">
          <Select id="ent-type" value={f.type} disabled={!editing || isRoot} onChange={(e) => setF({ ...f, type: e.target.value as OrgType })}>
            {ALL_ORG_TYPES.map((t) => (
              <option key={t} value={t}>
                {t === "Groupe" ? "Groupe d'établissements" : t}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Entité parente" htmlFor="ent-parent">
          <Select id="ent-parent" value={f.parentId} disabled={!editing || isRoot} onChange={(e) => setF({ ...f, parentId: e.target.value })}>
            {isRoot && <option value="">— Racine —</option>}
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Description" htmlFor="ent-desc" className="md:col-span-2">
          <textarea id="ent-desc" rows={3} className={inputClass} value={f.description} disabled={!editing} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-ink">Statut</p>
          <p className="flex min-h-10 items-center gap-2 text-sm">
            <span aria-hidden className={cn("size-2.5 rounded-full", node.status === "actif" ? "bg-emerald-500" : "bg-slate-400")} />
            {node.status === "actif" ? "Actif" : "Archivé"} <span className="text-muted">— modifiable via « Archiver »</span>
          </p>
        </div>
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-ink">Date de création</p>
          <p className="flex min-h-10 items-center gap-2 text-sm">
            <CalendarDays aria-hidden className="size-4 text-muted" />
            {formatDate(node.createdAt)}
          </p>
        </div>
      </div>

      {editing && (
        <div className="flex justify-end gap-2">
          <Button
            onClick={() => {
              setF({ name: node.name, code: node.code, type: node.type, parentId: node.parentId ?? "", description: node.description });
              setEditing(false);
              setError("");
            }}
          >
            Annuler
          </Button>
          <Button variant="primary" onClick={save}>
            Enregistrer les modifications
          </Button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {counts.map(({ t, n }) => {
          const Icon = TYPE_ICON[t];
          return (
            <div key={t} className="rounded-xl bg-surface px-3 py-3 text-center">
              <Icon aria-hidden className="mx-auto size-5 text-violet-600" />
              <p className="mt-1 text-xl font-extrabold text-ink">{n}</p>
              <p className="text-xs text-muted">{t === "Faculté" ? "Facultés" : t === "École" ? "Écoles" : t === "Département" ? "Départements" : t === "Filière" ? "Filières" : "Campus"}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function InheritedTab({ node, org }: { node: OrgNode; org: OrgNode[] }) {
  const root = org.find((n) => n.parentId === null)!;
  const origin = node.id === root.id ? "Défini ici" : `Hérité de ${root.name}`;
  // Valeurs lues dans les écrans « Pédagogie » et « Règles » : une modification là-bas se voit ici.
  const [year] = usePersisted("pedagogie.year", "2026 – 2027");
  const [period] = usePersisted("pedagogie.period", DEFAULT_PERIOD);
  const [days] = usePersisted("regles.days", DEFAULT_DAYS);
  const [slots] = usePersisted("regles.slots", DEFAULT_SLOTS);
  const [pause] = usePersisted("regles.pause", "15 minutes");
  const sorted = [...slots].sort((a, b) => a.start.localeCompare(b.start));
  const dayNames = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"].filter((_, i) => days[i]);
  const fr = (iso: string) => iso.split("-").reverse().join("/");
  const rows = [
    ["Calendrier académique", `${year} (${fr(period.start)} → ${fr(period.end)})`],
    ["Jours de cours", dayNames.length ? dayNames.join(", ") : "aucun"],
    ["Créneaux horaires", sorted.length ? `${sorted.length} créneau${sorted.length > 1 ? "x" : ""}, de ${sorted[0].start} à ${sorted[sorted.length - 1].end}` : "aucun"],
    ["Pause entre deux cours", pause],
    ["Pause méridienne", "12:30 – 13:30"],
  ];
  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <table className="w-full text-sm">
        <caption className="sr-only">Paramètres hérités par {node.name}</caption>
        <thead className="bg-surface text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-semibold">Paramètre</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Valeur</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Origine</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map(([k, v]) => (
            <tr key={k}>
              <th scope="row" className="px-4 py-3 text-left font-semibold text-ink">{k}</th>
              <td className="px-4 py-3 text-ink">{v}</td>
              <td className="px-4 py-3">
                <Badge tone={node.id === root.id ? "blue" : "gray"}>{origin}</Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ResponsablesTab({ node }: { node: OrgNode }) {
  const [v, setV] = useState(node.responsable ?? "");
  return (
    <div className="space-y-4">
      <Field label="Responsable de l'entité" htmlFor="ent-resp" hint="Personne qui valide les plannings de ce périmètre.">
        <div className="relative">
          <UserRound aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input id="ent-resp" className={cn(inputClass, "pl-9")} placeholder="Ex. : Pr. Jean Kameni" value={v} onChange={(e) => setV(e.target.value)} />
        </div>
      </Field>
      <div className="flex justify-end">
        <Button
          variant="primary"
          disabled={v === (node.responsable ?? "")}
          onClick={() => {
            updateOrgNode(node.id, { responsable: v.trim() || undefined });
            markStep("organisation");
            showToast(v.trim() ? `Responsable enregistré : ${v.trim()}.` : "Responsable retiré.");
          }}
        >
          Enregistrer
        </Button>
      </div>
    </div>
  );
}

const NO_NOTES: Record<string, string> = {};

function NotesTab({ node }: { node: OrgNode }) {
  const [notes, setNotes] = usePersisted("organisation.notes", NO_NOTES);
  const v = notes[node.id] ?? "";
  return (
    <Field label="Notes internes" htmlFor="ent-notes" hint={`${v.length} / 500 caractères — visibles uniquement par les administrateurs.`}>
      <textarea
        id="ent-notes"
        rows={6}
        maxLength={500}
        className={inputClass}
        value={v}
        placeholder="Ex. : fusion prévue avec la filière Réseaux à la rentrée 2027."
        onChange={(e) => {
          const text = e.target.value;
          setNotes((n) => ({ ...n, [node.id]: text }));
        }}
      />
    </Field>
  );
}

function AddSplitButton({ onPick }: { onPick: (t: OrgType) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <div className="flex">
        <Button variant="primary" icon={Plus} className="flex-1 justify-start rounded-r-none" onClick={() => onPick("Campus")}>
          Ajouter un sous-groupe
        </Button>
        <Button
          variant="primary"
          className="rounded-l-none border-l border-brand-700 px-2.5"
          aria-label="Choisir le type de sous-groupe"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <ChevronDown aria-hidden className="size-4" />
        </Button>
      </div>
      {open && (
        <div role="menu" className="absolute left-0 right-0 z-30 mt-1.5 overflow-hidden rounded-xl border border-line bg-white py-1 shadow-pop">
          {ORG_TYPES.map((t) => {
            const Icon = TYPE_ICON[t];
            return (
              <button
                key={t}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onPick(t);
                }}
                className="flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left text-sm text-ink hover:bg-violet-50"
              >
                <Icon aria-hidden className="size-4 text-violet-600" />
                {t}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function OverviewCard({ org }: { org: OrgNode[] }) {
  const root = org.find((n) => n.parentId === null)!;
  const rows: Array<[OrgType, string]> = [
    ["Campus", "campus"],
    ["Faculté", "faculté(s)"],
    ["École", "école(s)"],
    ["Département", "département(s)"],
    ["Filière", "filière(s)"],
    ["Niveau", "niveau(x)"],
    ["Classe", "classe(s)"],
  ];
  return (
    <Card>
      <CardHeader icon={Users} title="Aperçu de l'organisation" />
      <div className="p-4">
        <p className="flex items-center gap-2 text-sm font-bold text-ink">
          <Users aria-hidden className="size-4 text-violet-600" />
          {root.name}
        </p>
        <ul className="mt-2 space-y-1.5 border-l border-line pl-4">
          {rows.map(([t, label]) => {
            const Icon = TYPE_ICON[t];
            return (
              <li key={t} className="flex items-center gap-2 text-sm text-ink">
                <Icon aria-hidden className="size-4 text-violet-600" />
                <span className="font-semibold">{typeCount(org, t)}</span> {label}
              </li>
            );
          })}
        </ul>
      </div>
    </Card>
  );
}

function AddModal({ open, onClose, parent, org, initialType }: { open: boolean; onClose: () => void; parent: OrgNode; org: OrgNode[]; initialType: OrgType }) {
  const [f, setF] = useState({ name: "", type: initialType, code: "", responsable: "", description: "", parentId: parent.id });
  const [touched, setTouched] = useState(false);
  const parentNode = org.find((n) => n.id === f.parentId) ?? parent;
  const path = pathTo(org, parentNode.id);
  const error = touched && !f.name.trim() ? "Indiquez le nom de l'entité." : "";
  const sibling = childrenOf(org, parentNode.id).find((n) => n.name.trim().toLowerCase() === f.name.trim().toLowerCase());

  const submit = () => {
    setTouched(true);
    if (!f.name.trim()) return;
    addOrgNode({
      parentId: parentNode.id,
      name: f.name.trim(),
      type: f.type,
      code: f.code.trim() || suggestCode(f.name),
      description: f.description.trim(),
      responsable: f.responsable.trim() || undefined,
    });
    showToast(`« ${f.name.trim()} » ajoutée sous « ${parentNode.name} ».`);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Ajouter un sous-groupe"
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" icon={Plus} onClick={submit}>
            Ajouter
          </Button>
        </>
      }
    >
      <div className="grid gap-5 md:grid-cols-[1fr_280px]">
        <div className="space-y-4">
          <Field label="Nom" required htmlFor="add-name" error={error || (sibling ? "" : "")} hint={sibling ? `Une entité « ${sibling.name} » existe déjà à cet endroit.` : undefined}>
            <input id="add-name" autoFocus className={inputClass} value={f.name} placeholder="Ex. : Département Informatique" onChange={(e) => setF({ ...f, name: e.target.value })} aria-invalid={!!error} />
          </Field>
          <Field label="Type d'entité" required htmlFor="add-type">
            <Select id="add-type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as OrgType })}>
              {[...ORG_TYPES, "Niveau" as OrgType, "Classe" as OrgType].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          </Field>
          <Field label="Code" optional htmlFor="add-code" hint={f.name && !f.code ? `Suggestion : ${suggestCode(f.name) || "—"}` : undefined}>
            <input id="add-code" className={inputClass} value={f.code} placeholder="DEP-INF" onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} />
          </Field>
          <Field label="Rattaché à" htmlFor="add-parent">
            <Select id="add-parent" value={f.parentId} onChange={(e) => setF({ ...f, parentId: e.target.value })}>
              {org.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name} ({n.type})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Responsable" optional htmlFor="add-resp">
            <input id="add-resp" className={inputClass} value={f.responsable} placeholder="Pr. Jean Kameni" onChange={(e) => setF({ ...f, responsable: e.target.value })} />
          </Field>
          <Field label="Description" optional htmlFor="add-desc">
            <textarea id="add-desc" rows={3} className={inputClass} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          </Field>
        </div>
        <div className="rounded-xl bg-surface p-4">
          <p className="text-sm font-bold text-ink">Aperçu dans l&apos;arbre</p>
          <ul className="mt-3 space-y-1.5 text-sm">
            {path.map((p, i) => {
              const Icon = TYPE_ICON[p.type];
              return (
                <li key={p.id} className="flex items-center gap-2 text-ink" style={{ paddingLeft: i * 12 }}>
                  <Icon aria-hidden className="size-4 text-muted" />
                  <span className="truncate">{p.name}</span>
                </li>
              );
            })}
            <li className="flex items-center gap-2 rounded-lg bg-brand-100 px-2 py-1.5 font-semibold text-brand-800" style={{ marginLeft: path.length * 12 }}>
              {(() => {
                const Icon = TYPE_ICON[f.type];
                return <Icon aria-hidden className="size-4" />;
              })()}
              <span className="truncate">{f.name.trim() || "Nouvelle entité"}</span>
            </li>
          </ul>
        </div>
      </div>
    </Modal>
  );
}

function MoveModal({ open, onClose, node, org }: { open: boolean; onClose: () => void; node: OrgNode; org: OrgNode[] }) {
  const [target, setTarget] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [keep, setKeep] = useState(true);
  const [expanded, setExpanded] = useState<string[]>(() => org.map((n) => n.id));
  const forbidden = useMemo(() => [node.id, ...descendantIds(org, node.id)], [node.id, org]);
  const candidates = useMemo(() => org.filter((n) => !forbidden.includes(n.id) || n.id === node.id), [org, forbidden, node.id]);
  const targetNode = target ? org.find((n) => n.id === target) : undefined;
  const before = pathTo(org, node.id);
  const desc = descendantIds(org, node.id).length;
  const clash = targetNode ? childrenOf(org, targetNode.id).some((c) => c.id !== node.id && c.name.toLowerCase() === node.name.toLowerCase()) : false;
  const same = target === node.parentId;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title="Déplacer une entité"
      description="Choisissez la nouvelle position de l'entité dans l'arborescence."
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            icon={ArrowRightLeft}
            disabled={!targetNode || same || clash}
            onClick={() => {
              if (!targetNode) return;
              moveOrgNode(node.id, targetNode.id);
              showToast(`« ${node.name} » déplacée sous « ${targetNode.name} ».`);
              onClose();
            }}
          >
            Déplacer
          </Button>
        </>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-xl bg-brand-50 px-4 py-3">
            <div>
              <p className="text-xs font-semibold text-muted">Entité à déplacer</p>
              <p className="font-bold text-ink">{node.name}</p>
            </div>
            <Badge tone="blue">Type : {node.type}</Badge>
          </div>
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-ink">
              Nouvel emplacement (parent) <span className="text-red-600">*</span>
            </p>
            <div className="relative mb-2">
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input className={cn(inputClass, "pl-9")} placeholder="Rechercher un groupe, une faculté, un département…" aria-label="Rechercher un parent" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <div className="max-h-72 overflow-y-auto rounded-xl border border-line p-2">
              <OrgTree
                org={candidates}
                selected={target}
                expanded={expanded}
                onSelect={setTarget}
                onToggle={(id) => setExpanded((e) => (e.includes(id) ? e.filter((x) => x !== id) : [...e, id]))}
                query={query}
                disabledIds={[node.id]}
                hideTypes={["Classe", "Groupe personnalisé"]}
                label="Choisir le nouveau parent"
                compact
              />
            </div>
          </div>
          <Toggle checked={keep} onChange={setKeep} label="Conserver les paramètres de l'entité" description="Les règles, quotas et contraintes actuels seront conservés." />
        </div>

        <div className="space-y-3">
          <p className="text-sm font-bold text-ink">Aperçu et impacts</p>
          <div className="rounded-xl border border-line bg-surface p-3">
            <p className="text-xs font-semibold text-muted">Avant déplacement</p>
            <p className="mt-1 text-sm text-ink">{before.map((p) => p.name).join(" › ")}</p>
          </div>
          <div className={cn("rounded-xl border p-3", targetNode ? "border-emerald-200 bg-emerald-50" : "border-dashed border-line")}>
            <p className="text-xs font-semibold text-muted">Après déplacement</p>
            <p className="mt-1 text-sm text-ink">
              {targetNode ? (
                <>
                  {pathTo(org, targetNode.id).map((p) => p.name).join(" › ")} › <strong className="text-brand-700">{node.name}</strong>
                </>
              ) : (
                "Sélectionnez un nouveau parent."
              )}
            </p>
          </div>
          {targetNode && (
            <div className="rounded-xl border border-line p-3">
              <p className="mb-2 text-sm font-bold text-ink">Impacts détectés</p>
              {same ? (
                <p className="text-sm text-muted">C&apos;est déjà l&apos;emplacement actuel.</p>
              ) : clash ? (
                <p className="flex gap-2 text-sm text-red-700">
                  <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                  Une entité du même nom existe déjà sous « {targetNode.name} ».
                </p>
              ) : (
                <CheckList
                  items={[
                    "Aucun conflit structurel.",
                    desc > 0 ? `Les ${desc} sous-entités rattachées seront conservées.` : "Aucune sous-entité à déplacer.",
                    keep ? "Les données de planification existantes restent valides." : `Les règles de « ${targetNode.name} » remplaceront les règles locales.`,
                  ]}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
