"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Building2, Check, ChevronDown, FlaskConical, Layers, Lightbulb, Maximize2, Pencil, Plus, Presentation, Search, Settings2, Sofa, SquareStack, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { BUILDINGS, CAMPUSES, DEPARTMENTS, EQUIPMENT_LABELS, FLOORS } from "@/lib/data";
import { selectFloor, showToast, upsertRoom, useStore } from "@/lib/store";
import type { Room } from "@/lib/types";
import { Button, Card, CardHeader, Checkbox, ChoiceCard, Field, PageHeader, ProgressBar, Select, inputClass } from "@/components/ui";
import { ConfigStepper } from "./steppers";
import { EQUIP_ICON, EQUIP_ORDER, FloorPlan, InfraTree, floorContext, floorLabel } from "./infra-shared";

const TYPE_TILES: Array<{ id: Room["type"]; title: string; icon: typeof Users }> = [
  { id: "Cours magistral", title: "Cours magistral", icon: Users },
  { id: "TD", title: "TD", icon: Presentation },
  { id: "TP / Laboratoire", title: "TP / Laboratoire", icon: FlaskConical },
  { id: "Salle spécialisée", title: "Salle spécialisée", icon: SquareStack },
];

function blankRoom(floorId: string): Room {
  return {
    id: "",
    floorId,
    name: "",
    capacity: 40,
    type: "TD",
    equipments: ["videoprojecteur", "wifi"],
    status: "active",
    access: "Tout le campus",
    shared: true,
    priority: "Normale",
    hours: "07:00 – 20:00",
  };
}

export function SalleScreen() {
  const params = useSearchParams();
  // Une clé par adresse : le formulaire repart de la salle demandée à chaque navigation.
  return <SalleForm key={params.toString()} param={params.get("salle")} etage={params.get("etage")} />;
}

function SalleForm({ param, etage }: { param: string | null; etage: string | null }) {
  const router = useRouter();
  const rooms = useStore((s) => s.rooms);
  const storeFloor = useStore((s) => s.floorSelected);
  const existing = useMemo(() => rooms.find((r) => r.id === param || r.name === param), [rooms, param]);
  const initialFloor = existing?.floorId ?? etage ?? storeFloor;

  const [room, setRoom] = useState<Room>(() => (existing ? { ...existing } : blankRoom(initialFloor)));
  const [rulesOpen, setRulesOpen] = useState(true);
  const [reserved, setReserved] = useState(existing ? existing.access !== "Tout le campus" : false);
  const [touched, setTouched] = useState(false);
  const [query, setQuery] = useState("");

  const { floor, building, campus } = floorContext(room.floorId);
  const floorRooms = rooms.filter((r) => r.floorId === room.floorId && r.id !== room.id);
  const planRooms = [...floorRooms, ...(room.name ? [{ ...room, id: room.id || "__new" }] : [])].sort((a, b) => a.name.localeCompare(b.name));
  const places = planRooms.reduce((n, r) => n + r.capacity, 0);
  const equipped = planRooms.filter((r) => r.equipments.length > 0).length;

  const dup = floorRooms.some((r) => r.name.trim().toLowerCase() === room.name.trim().toLowerCase());
  const errors = {
    name: !room.name.trim() ? "Indiquez le nom ou le numéro de la salle." : dup ? "Une salle porte déjà ce nom à cet étage." : "",
    capacity: !(room.capacity > 0 && room.capacity <= 500) ? "La capacité doit être comprise entre 1 et 500 places." : "",
  };

  const save = () => {
    setTouched(true);
    if (errors.name || errors.capacity) return;
    const saved: Room = { ...room, name: room.name.trim(), id: room.id || `${room.floorId}-${room.name.trim()}` };
    upsertRoom(saved);
    selectFloor(saved.floorId);
    showToast(`Salle ${saved.name} ${room.id ? "mise à jour" : "créée"} (${floorLabel(floor)}).`);
    router.push("/configuration/infrastructures/");
  };

  const set = <K extends keyof Room>(k: K, v: Room[K]) => setRoom((r) => ({ ...r, [k]: v }));

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader icon={Building2} title="Configurer les infrastructures" subtitle="Définissez vos campus, bâtiments, étages et salles de manière simple et visuelle." />
      <ConfigStepper current={3} />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { icon: Building2, label: "Campus", value: `${CAMPUSES.length} campus` },
          { icon: Building2, label: "Bâtiments", value: `${BUILDINGS.length} bâtiments` },
          { icon: Layers, label: "Étages", value: `${FLOORS.length} étages` },
        ].map((t) => (
          <Link key={t.label} href="/configuration/infrastructures/" className="flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-3 shadow-card hover:border-brand-200">
            <t.icon aria-hidden className="size-7 text-brand-600" />
            <span>
              <span className="block font-bold text-ink">{t.label}</span>
              <span className="block text-sm text-muted">{t.value}</span>
            </span>
          </Link>
        ))}
        <span className="flex items-center gap-3 rounded-xl border border-brand-600 bg-brand-50 px-4 py-3 ring-1 ring-brand-600">
          <Sofa aria-hidden className="size-7 text-brand-600" />
          <span>
            <span className="block font-bold text-brand-700">Salles</span>
            <span className="block text-sm text-brand-700">{rooms.length} salles</span>
          </span>
        </span>
        <div className="flex items-center gap-3 rounded-xl border border-line bg-brand-50/60 px-4 py-3 sm:col-span-2 xl:col-span-1">
          <Lightbulb aria-hidden className="size-6 shrink-0 text-amber-500" />
          <p className="text-[13px] text-ink">
            <strong className="block text-brand-700">Astuce</strong>
            Ajoutez vos salles en quelques clics et visualisez-les sur le plan.
          </p>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[300px_minmax(0,1fr)] min-[1700px]:grid-cols-[300px_minmax(0,1fr)_380px]">
        <Card className="flex flex-col self-start">
          <CardHeader
            title="Structure des infrastructures"
            right={
              <button
                type="button"
                aria-label="Nouvelle salle à cet étage"
                onClick={() => router.push(`/configuration/infrastructures/salle/?etage=${room.floorId}`)}
                className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg bg-brand-600 text-white hover:bg-brand-700"
              >
                <Plus aria-hidden className="size-4" />
              </button>
            }
          />
          <div className="px-3 pt-3">
            <div className="relative">
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input className={cn(inputClass, "pl-9")} placeholder="Rechercher un campus, bâtiment, salle…" aria-label="Rechercher une salle" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>
          <div className="max-h-[600px] overflow-y-auto p-3">
            <InfraTree
              rooms={rooms}
              showRooms
              query={query}
              selectedFloor={room.floorId}
              selectedRoom={room.id || undefined}
              onSelectFloor={(id) => router.push(`/configuration/infrastructures/salle/?etage=${id}`)}
              onSelectRoom={(id) => router.push(`/configuration/infrastructures/salle/?salle=${encodeURIComponent(id)}`)}
            />
          </div>
        </Card>

        <Card>
          <CardHeader
            icon={Pencil}
            title={room.id ? `Modifier la salle ${existing?.name ?? ""}` : "Ajouter une salle"}
            subtitle={`${campus.name} › ${building.name} › ${floorLabel(floor)}`}
            right={
              <div className="flex rounded-lg border border-line p-0.5 text-[13px] font-semibold">
                <span className="rounded-md bg-brand-600 px-3 py-1.5 text-white">Formulaire</span>
                <Link href="/configuration/infrastructures/salles-en-lot/" className="rounded-md px-3 py-1.5 text-ink hover:bg-brand-50">
                  Rapide (plusieurs salles)
                </Link>
              </div>
            }
          />
          <div className="@container grid gap-5 p-5 2xl:grid-cols-[minmax(0,1fr)_230px]">
            <div className="space-y-4">
              <Field label="Nom / Numéro" required htmlFor="r-name" error={touched ? errors.name : ""}>
                <input id="r-name" className={inputClass} value={room.name} placeholder="A105" onChange={(e) => set("name", e.target.value)} aria-invalid={touched && !!errors.name} />
              </Field>
              <fieldset>
                <legend className="mb-1.5 text-[13px] font-semibold text-ink">
                  Type de salle <span className="text-red-600">*</span>
                </legend>
                <div className="grid grid-cols-2 gap-2 @2xl:grid-cols-4">
                  {TYPE_TILES.map((t) => (
                    <ChoiceCard key={t.id} name="room-type" selected={room.type === t.id} onSelect={() => set("type", t.id)} icon={t.icon} title={t.title} />
                  ))}
                </div>
              </fieldset>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Capacité" required htmlFor="r-cap" error={touched ? errors.capacity : ""}>
                  <input id="r-cap" type="number" min={1} max={500} className={inputClass} value={room.capacity} onChange={(e) => set("capacity", Number(e.target.value))} />
                </Field>
                <Field label="Étage" htmlFor="r-floor">
                  <Select id="r-floor" value={room.floorId} onChange={(e) => set("floorId", e.target.value)}>
                    {FLOORS.filter((f) => f.buildingId === building.id).map((f) => (
                      <option key={f.id} value={f.id}>
                        {floorLabel(f)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Bâtiment" htmlFor="r-building" className="sm:col-span-2">
                  <Select id="r-building" value={building.id} onChange={(e) => set("floorId", FLOORS.find((f) => f.buildingId === e.target.value)!.id)}>
                    {BUILDINGS.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} — {CAMPUSES.find((c) => c.id === b.campusId)?.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>

              <div className="rounded-xl border border-line">
                <button type="button" aria-expanded={rulesOpen} onClick={() => setRulesOpen((o) => !o)} className="flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-3 text-left">
                  <span className="flex items-center gap-2 text-sm font-bold text-ink">
                    <Settings2 aria-hidden className="size-4 text-brand-600" />
                    Règles d&apos;utilisation <span className="font-normal text-muted">(optionnel)</span>
                  </span>
                  <ChevronDown aria-hidden className={cn("size-4 transition-transform", rulesOpen && "rotate-180")} />
                </button>
                {rulesOpen && (
                  <div className="space-y-4 border-t border-line px-4 py-4">
                    <div className="grid gap-4 sm:grid-cols-3">
                      <Field label="Affectation" htmlFor="r-aff">
                        <Select id="r-aff" value={room.shared ? "Partageable" : "Réservée"} onChange={(e) => set("shared", e.target.value === "Partageable")}>
                          <option>Partageable</option>
                          <option>Réservée</option>
                        </Select>
                      </Field>
                      <Field label="Priorité" htmlFor="r-prio">
                        <Select id="r-prio" value={room.priority} onChange={(e) => set("priority", e.target.value as Room["priority"])}>
                          <option>Basse</option>
                          <option>Normale</option>
                          <option>Haute</option>
                        </Select>
                      </Field>
                      <Field label="Plage horaire disponible" htmlFor="r-hours">
                        <input id="r-hours" className={inputClass} value={room.hours} onChange={(e) => set("hours", e.target.value)} />
                      </Field>
                    </div>
                    <Checkbox
                      checked={reserved}
                      onChange={(v) => {
                        setReserved(v);
                        set("access", v ? DEPARTMENTS[1] : "Tout le campus");
                      }}
                      label="Réserver pour un département / une faculté"
                    />
                    {reserved && (
                      <Field label="Département bénéficiaire" htmlFor="r-dep">
                        <Select id="r-dep" value={room.access} onChange={(e) => set("access", e.target.value)}>
                          {DEPARTMENTS.map((d) => (
                            <option key={d}>{d}</option>
                          ))}
                        </Select>
                      </Field>
                    )}
                  </div>
                )}
              </div>
            </div>

            <fieldset className="self-start rounded-xl border border-line bg-surface/60 p-4">
              <legend className="px-1 text-sm font-bold text-ink">Équipements</legend>
              <div className="mt-1 space-y-3">
                {EQUIP_ORDER.map((e) => {
                  const Icon = EQUIP_ICON[e];
                  return (
                    <Checkbox
                      key={e}
                      checked={room.equipments.includes(e)}
                      onChange={(v) => set("equipments", v ? [...room.equipments, e] : room.equipments.filter((x) => x !== e))}
                      label={
                        <span className="flex items-center gap-2">
                          <Icon aria-hidden className="size-4 text-muted" />
                          {EQUIPMENT_LABELS[e]}
                        </span>
                      }
                    />
                  );
                })}
              </div>
            </fieldset>
          </div>
          <div className="flex justify-end gap-2 border-t border-line px-5 py-4">
            <Button onClick={() => router.push("/configuration/infrastructures/")}>Annuler</Button>
            <Button variant="primary" icon={Check} onClick={save}>
              Enregistrer la salle
            </Button>
          </div>
        </Card>

        <div className="grid content-start gap-5 xl:col-span-2 xl:grid-cols-2 min-[1700px]:col-span-1 min-[1700px]:grid-cols-1">
          <Card>
            <CardHeader
              title={`Aperçu de l'étage – ${floorLabel(floor)}`}
              right={
                <Link href="/configuration/infrastructures/" aria-label="Ouvrir la vue de l'étage" className="inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-brand-50">
                  <Maximize2 aria-hidden className="size-4" />
                </Link>
              }
            />
            <div className="p-4">
              {planRooms.length ? <FloorPlan rooms={planRooms} highlight={room.id || "__new"} /> : <p className="py-6 text-center text-sm text-muted">Saisissez un nom pour voir la salle sur le plan.</p>}
            </div>
          </Card>
          <Card className="space-y-4 p-5">
            <div>
              <p className="text-sm font-bold text-ink">Capacité de l&apos;étage</p>
              <p className="mt-1 text-sm text-muted">
                {places} places · {equipped} / {planRooms.length} salles équipées
              </p>
              <div className="mt-2">
                <ProgressBar value={planRooms.length ? (equipped / planRooms.length) * 100 : 0} label="Part des salles équipées" />
              </div>
            </div>
            <div className="grid grid-cols-4 gap-2 text-center">
              {[
                { v: planRooms.length, l: "Salles" },
                { v: places, l: "Places" },
                { v: equipped, l: "Équipées" },
              ].map((s) => (
                <div key={s.l} className="rounded-xl bg-surface px-2 py-3">
                  <p className="text-lg font-extrabold text-ink">{s.v}</p>
                  <p className="text-xs text-muted">{s.l}</p>
                </div>
              ))}
              <div className="flex items-center justify-center rounded-xl bg-emerald-50 px-1 py-3 text-xs font-semibold text-emerald-700">Opérationnel</div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
