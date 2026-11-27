"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CircleCheck,
  CircleHelp,
  DoorOpen,
  Info,
  LayoutGrid,
  ListChecks,
  Map as MapIcon,
  Monitor,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { BUILDINGS, EQUIPMENT_LABELS, FLOORS } from "@/lib/data";
import { deleteRoom, markStep, selectFloor, setState, showToast, upsertRoom, usePersisted, useStore } from "@/lib/store";
import type { Equipment } from "@/lib/types";
import {
  ActionBar,
  Badge,
  Button,
  ButtonLink,
  Card,
  CardHeader,
  Checkbox,
  CheckList,
  Field,
  Modal,
  PageHeader,
  Select,
  Tabs,
  inputClass,
} from "@/components/ui";
import { ConfigStepper } from "./steppers";
import { EQUIP_ORDER, EquipIcons, FloorPlan, InfraTree, floorContext, floorLabel, renameFloor } from "./infra-shared";

const DEFAULT_USAGE: Record<string, string> = { fA1: "Accès prioritaire pour la Faculté des Sciences.\nPlage horaire : 07h00 – 20h00." };

export function InfrastructuresScreen() {
  const floorId = useStore((s) => s.floorSelected);
  // Une clé par étage : la sélection et le formulaire repartent à zéro quand on change d'étage.
  return <FloorScreen key={floorId} floorId={floorId} />;
}

function FloorScreen({ floorId }: { floorId: string }) {
  const router = useRouter();
  const rooms = useStore((s) => s.rooms);
  const { floor, building, campus } = floorContext(floorId);
  const floorRooms = rooms.filter((r) => r.floorId === floorId);
  const [tab, setTab] = useState("info");
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<string[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(floorLabel(floor));
  const [usage, setUsage] = usePersisted("infra.usage", DEFAULT_USAGE);
  const rules = usage[floorId] ?? "";
  const [help, setHelp] = useState(false);

  const places = floorRooms.reduce((n, r) => n + r.capacity, 0);
  const equipped = floorRooms.filter((r) => r.equipments.includes("videoprojecteur")).length;
  const operational = floorRooms.every((r) => r.status === "active");

  const toggleEquipment = (e: Equipment, on: boolean) => {
    setState((s) => ({
      rooms: s.rooms.map((r) =>
        r.floorId !== floorId ? r : { ...r, equipments: on ? [...new Set([...r.equipments, e])] : r.equipments.filter((x) => x !== e) },
      ),
    }));
    showToast(`${EQUIPMENT_LABELS[e]} ${on ? "ajouté à" : "retiré de"} ${floorRooms.length} salle(s) de l'étage.`);
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader
        icon={Building2}
        title="Configurer les infrastructures"
        subtitle="Définissez vos campus, bâtiments, étages, salles et leurs équipements."
        actions={
          <Button icon={CircleHelp} onClick={() => setHelp(true)}>
            Aide
          </Button>
        }
      />
      <ConfigStepper current={3} />

      <div className="grid gap-5 xl:grid-cols-[300px_minmax(0,1fr)] min-[1700px]:grid-cols-[300px_minmax(0,1fr)_minmax(0,0.9fr)]">
        <Card className="flex flex-col self-start">
          <CardHeader icon={Building2} title="Arborescence des infrastructures" />
          <div className="px-3 pt-3">
            <div className="relative">
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input className={cn(inputClass, "pl-9")} placeholder="Rechercher une salle…" aria-label="Rechercher une salle" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>
          <div className="max-h-[560px] overflow-y-auto p-3">
            <InfraTree rooms={rooms} selectedFloor={floorId} onSelectFloor={selectFloor} query={query} />
          </div>
          <div className="border-t border-line p-3">
            <ButtonLink href="/configuration/infrastructures/salles-en-lot/" variant="soft" icon={Plus} className="w-full">
              Ajouter des salles
            </ButtonLink>
          </div>
        </Card>

        <Card>
          <CardHeader
            icon={Building2}
            title={`Étage : ${floorLabel(floor)}`}
            subtitle={`Groupe Marie-Albert › ${campus.name} › ${building.name} › ${floorLabel(floor)}`}
            right={
              !editing && (
                <Button size="sm" variant="soft" icon={Pencil} onClick={() => setEditing(true)}>
                  Modifier
                </Button>
              )
            }
          />
          <div className="p-5">
            <Tabs
              label="Sections de l'étage"
              value={tab}
              onChange={setTab}
              tabs={[
                { id: "info", label: "Informations", icon: Info },
                { id: "salles", label: `Salles (${floorRooms.length})`, icon: LayoutGrid },
                { id: "equip", label: "Équipements communs", icon: Monitor },
              ]}
            />
            <div className="pt-5">
              {tab === "info" && (
                <div className="space-y-5">
                  <div className="grid gap-4 md:grid-cols-[240px_minmax(0,1fr)]">
                    <div className="relative flex aspect-[4/3] items-end overflow-hidden rounded-xl bg-gradient-to-br from-amber-200 via-orange-100 to-emerald-100">
                      <DoorOpen aria-hidden className="absolute left-1/2 top-1/2 size-14 -translate-x-1/2 -translate-y-1/2 text-orange-900/30" />
                      <span className="m-2 rounded-md bg-navy-950/75 px-2 py-1 text-xs font-semibold text-white">
                        {building.name} – {floorLabel(floor)}
                      </span>
                    </div>
                    <div className="space-y-3">
                      <Field label="Nom de l'étage" required htmlFor="fl-name">
                        <input id="fl-name" className={inputClass} value={name} disabled={!editing} onChange={(e) => setName(e.target.value)} />
                      </Field>
                      <Field label="Bâtiment" htmlFor="fl-b">
                        <Select id="fl-b" value={building.id} disabled>
                          {BUILDINGS.filter((b) => b.campusId === campus.id).map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Campus" htmlFor="fl-c">
                        <Select id="fl-c" value={campus.id} disabled>
                          <option value={campus.id}>{campus.name}</option>
                        </Select>
                      </Field>
                      {editing && (
                        <div className="flex justify-end gap-2">
                          <Button size="sm" onClick={() => (setEditing(false), setName(floorLabel(floor)))}>
                            Annuler
                          </Button>
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={!name.trim()}
                            onClick={() => {
                              renameFloor(floorId, name.trim());
                              markStep("salles");
                              setEditing(false);
                              showToast(`Étage renommé « ${name.trim()} ».`);
                            }}
                          >
                            Enregistrer
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                    <Stat icon={LayoutGrid} value={floorRooms.length} label="Salles" />
                    <Stat icon={Users} value={places} label="Places totales" />
                    <Stat icon={Monitor} value={equipped} label="Salles équipées" />
                    <div className={cn("flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-semibold", operational ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800")}>
                      <CircleCheck aria-hidden className="size-5" />
                      {operational ? "Opérationnel" : "Maintenance en cours"}
                    </div>
                  </div>

                  <fieldset className="rounded-xl border border-line p-4">
                    <legend className="flex items-center gap-2 px-1 text-sm font-bold text-ink">
                      <Info aria-hidden className="size-4 text-brand-600" />
                      Équipements disponibles à cet étage
                    </legend>
                    <p className="mb-3 text-xs text-muted">Cocher un équipement l&apos;ajoute à toutes les salles de l&apos;étage.</p>
                    <div className="flex flex-wrap gap-x-6 gap-y-3">
                      {EQUIP_ORDER.slice(0, 4).map((e) => {
                        const count = floorRooms.filter((r) => r.equipments.includes(e)).length;
                        return (
                          <Checkbox
                            key={e}
                            checked={count > 0}
                            indeterminate={count > 0 && count < floorRooms.length}
                            disabled={floorRooms.length === 0}
                            onChange={(v) => toggleEquipment(e, v)}
                            label={`${EQUIPMENT_LABELS[e]}${count ? ` (${count})` : ""}`}
                          />
                        );
                      })}
                    </div>
                  </fieldset>

                  <Field label="Règles d'utilisation" optional htmlFor="fl-rules" hint={`${rules.length} / 300`}>
                    <textarea
                      id="fl-rules"
                      rows={3}
                      maxLength={300}
                      className={inputClass}
                      value={rules}
                      onChange={(e) => {
                        const v = e.target.value;
                        setUsage((u) => ({ ...u, [floorId]: v }));
                      }}
                    />
                  </Field>
                </div>
              )}
              {tab === "salles" && (
                <ul className="grid gap-3 sm:grid-cols-2">
                  {floorRooms.map((r) => (
                    <li key={r.id} className="rounded-xl border border-line p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-ink">{r.name}</p>
                          <p className="text-sm text-muted">
                            {r.type} · {r.capacity} places
                          </p>
                        </div>
                        <Badge tone={r.status === "active" ? "green" : "orange"}>{r.status === "active" ? "Active" : "Maintenance"}</Badge>
                      </div>
                      <div className="mt-3 flex items-center justify-between">
                        <EquipIcons list={r.equipments} />
                        <ButtonLink size="sm" variant="ghost" icon={Pencil} href={`/configuration/infrastructures/salle/?salle=${encodeURIComponent(r.id)}`}>
                          Modifier
                        </ButtonLink>
                      </div>
                    </li>
                  ))}
                  {floorRooms.length === 0 && <li className="text-sm text-muted">Aucune salle à cet étage.</li>}
                </ul>
              )}
              {tab === "equip" && (
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {EQUIP_ORDER.map((e) => {
                    const n = floorRooms.filter((r) => r.equipments.includes(e)).length;
                    return (
                      <li key={e} className="flex items-center justify-between px-4 py-3 text-sm">
                        <span className="font-semibold text-ink">{EQUIPMENT_LABELS[e]}</span>
                        <span className="text-muted">
                          {n} / {floorRooms.length} salles
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </Card>

        <div className="grid content-start gap-5 xl:col-span-2 xl:grid-cols-2 min-[1700px]:col-span-1 min-[1700px]:grid-cols-1">
          <Card>
            <CardHeader
              title={`Salles de l'étage (${floorRooms.length})`}
              right={
                <ButtonLink size="sm" variant="primary" icon={Plus} href={`/configuration/infrastructures/salle/?etage=${floorId}`}>
                  Ajouter une salle
                </ButtonLink>
              }
            />
            {selection.length > 0 && (
              <div className="flex items-center justify-between gap-3 border-b border-line bg-brand-50 px-5 py-2 text-sm">
                <span className="font-semibold text-brand-800">{selection.length} salle(s) sélectionnée(s)</span>
                <Button size="sm" variant="danger" icon={Trash2} onClick={() => setConfirm(selection)}>
                  Supprimer
                </Button>
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[440px] text-sm">
                <thead className="bg-surface text-left text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th scope="col" className="w-10 px-4 py-2.5">
                      <input
                        type="checkbox"
                        aria-label="Tout sélectionner"
                        className="size-4 cursor-pointer accent-brand-600"
                        checked={floorRooms.length > 0 && selection.length === floorRooms.length}
                        onChange={(e) => setSelection(e.target.checked ? floorRooms.map((r) => r.id) : [])}
                      />
                    </th>
                    <th scope="col" className="px-2 py-2.5 font-semibold">Salle</th>
                    <th scope="col" className="px-2 py-2.5 font-semibold">Capacité</th>
                    <th scope="col" className="px-2 py-2.5 font-semibold">Équipements</th>
                    <th scope="col" className="px-2 py-2.5 font-semibold">Statut</th>
                    <th scope="col" className="px-4 py-2.5 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {floorRooms.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-2.5">
                        <input
                          type="checkbox"
                          aria-label={`Sélectionner ${r.name}`}
                          className="size-4 cursor-pointer accent-brand-600"
                          checked={selection.includes(r.id)}
                          onChange={(e) => setSelection(e.target.checked ? [...selection, r.id] : selection.filter((x) => x !== r.id))}
                        />
                      </td>
                      <th scope="row" className="px-2 py-2.5 text-left font-semibold text-ink">{r.name}</th>
                      <td className="px-2 py-2.5 text-ink">{r.capacity}</td>
                      <td className="px-2 py-2.5">
                        <EquipIcons list={r.equipments} />
                      </td>
                      <td className="px-2 py-2.5">
                        <button
                          type="button"
                          title="Basculer le statut"
                          onClick={() => {
                            upsertRoom({ ...r, status: r.status === "active" ? "maintenance" : "active" });
                            showToast(`${r.name} : ${r.status === "active" ? "en maintenance" : "active"}.`, "info");
                          }}
                          className="cursor-pointer"
                        >
                          <Badge tone={r.status === "active" ? "green" : "orange"}>{r.status === "active" ? "Active" : "Maintenance"}</Badge>
                        </button>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex justify-end gap-1">
                          <ButtonLink size="sm" variant="ghost" href={`/configuration/infrastructures/salle/?salle=${encodeURIComponent(r.id)}`} className="px-2">
                            <Pencil aria-label={`Modifier ${r.name}`} className="size-4 text-brand-600" />
                          </ButtonLink>
                          <button type="button" aria-label={`Supprimer ${r.name}`} onClick={() => setConfirm([r.id])} className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-red-600 hover:bg-red-50">
                            <Trash2 aria-hidden className="size-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {floorRooms.length === 0 && (
                <p className="px-5 py-8 text-center text-sm text-muted">
                  Aucune salle à cet étage.{" "}
                  <Link className="font-semibold text-brand-700 underline" href="/configuration/infrastructures/salles-en-lot/">
                    Créer des salles en lot
                  </Link>
                </p>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader icon={MapIcon} title="Plan de l'étage" subtitle="Cliquez sur une salle pour l'ouvrir." />
            <div className="p-4">
              {floorRooms.length > 0 ? (
                <FloorPlan rooms={floorRooms} onSelect={(id) => router.push(`/configuration/infrastructures/salle/?salle=${encodeURIComponent(id)}`)} />
              ) : (
                <p className="py-6 text-center text-sm text-muted">Le plan apparaît dès qu&apos;une salle existe.</p>
              )}
            </div>
          </Card>
        </div>
      </div>

      <ActionBar
        left={
          <ButtonLink href="/configuration/pedagogie/" icon={ArrowLeft}>
            Précédent
          </ButtonLink>
        }
        right={
          <>
            <ButtonLink href="/configuration/infrastructures/salles-en-lot/" icon={ListChecks}>
              Créer des salles en lot
            </ButtonLink>
            <Button variant="primary" iconRight={ArrowRight} onClick={() => router.push("/configuration/regles/")}>
              Suivant : Règles & validation
            </Button>
          </>
        }
      />

      <Modal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        size="sm"
        title={confirm && confirm.length > 1 ? `Supprimer ${confirm.length} salles ?` : "Supprimer cette salle ?"}
        footer={
          <>
            <Button onClick={() => setConfirm(null)}>Annuler</Button>
            <Button
              variant="danger"
              icon={Trash2}
              onClick={() => {
                const names = rooms.filter((r) => confirm?.includes(r.id)).map((r) => r.name);
                confirm?.forEach(deleteRoom);
                setSelection([]);
                setConfirm(null);
                showToast(`Supprimée(s) : ${names.join(", ")}.`, "warning");
              }}
            >
              Supprimer
            </Button>
          </>
        }
      >
        <p className="text-sm">
          {rooms
            .filter((r) => confirm?.includes(r.id))
            .map((r) => r.name)
            .join(", ")}{" "}
          ne seront plus proposées par le moteur de planification. Les séances déjà publiées dans ces salles devront être déplacées.
        </p>
      </Modal>

      <Modal open={help} onClose={() => setHelp(false)} title="Aide — infrastructures" size="sm" footer={<Button variant="primary" onClick={() => setHelp(false)}>J&apos;ai compris</Button>}>
        <CheckList
          items={[
            "Naviguez campus › bâtiment › étage dans l'arborescence de gauche.",
            "Les équipements cochés au niveau de l'étage s'appliquent à toutes ses salles.",
            "Le plan se dessine à partir des salles réelles : cliquez sur une salle pour la modifier.",
            `Total : ${FLOORS.length} étages répartis dans ${BUILDINGS.length} bâtiments.`,
          ]}
        />
      </Modal>
    </div>
  );
}

function Stat({ icon: Icon, value, label }: { icon: typeof Users; value: number; label: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-surface px-3 py-3">
      <Icon aria-hidden className="size-5 text-brand-600" />
      <div>
        <p className="text-lg font-extrabold leading-none text-ink">{value}</p>
        <p className="mt-0.5 text-xs text-muted">{label}</p>
      </div>
    </div>
  );
}
