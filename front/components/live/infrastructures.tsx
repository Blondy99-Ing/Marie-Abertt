"use client";

import { Building2, ChevronRight, DoorOpen, FileSpreadsheet, Layers, MapPin, Plus, Save, Trash2, Users } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Badge, Button, ButtonLink, Callout, Card, CardHeader, EmptyState, Field, Kpi, Modal, PageHeader, Select, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { can, useSession } from "@/lib/session";
import { showToast } from "@/lib/store";
import { useAction, useApi } from "@/lib/use-api";
import { Failure, Loading } from "./common";
import { RefTable } from "./referentiel";

interface Site { id: string; code: string; name: string; address: string | null; timezone: string; node: string | null; travel_zone: string | null }
interface Building { id: string; site: string; code: string; name: string }
interface Floor { id: string; building: string; label: string; floor_number: number }
interface RoomType { id: string; code: string; label: string }
interface EquipmentType { id: string; code: string; label: string }
interface OrgNode { id: string; name: string; code: string; is_root: boolean }
interface TravelZone { id: string; code: string; name: string }
interface TravelTime { id: string; from_zone: string; to_zone: string; transport_mode: string; minimum_minutes: number }
interface Room { id: string; floor: string; room_type: string; code: string; name: string | null; capacity: number; status: "active" | "archived"; travel_zone: string | null; equipment: { equipment: string; quantity: number }[]; priorities: { node: string; priority: number }[] }

function useInfra() {
  const sites = useApi<Site[]>("sites", true);
  const buildings = useApi<Building[]>("buildings", true);
  const floors = useApi<Floor[]>("floors", true);
  const rooms = useApi<Room[]>("rooms", true);
  const types = useApi<RoomType[]>("room-types", true);
  const equipment = useApi<EquipmentType[]>("equipment-types", true);
  const nodes = useApi<OrgNode[]>("nodes", true);
  const zones = useApi<TravelZone[]>("travel-zones", true);
  const times = useApi<TravelTime[]>("travel-times", true);
  const all = [sites, buildings, floors, rooms, types, equipment, nodes, zones, times];
  return {
    sites: sites.data ?? [], buildings: buildings.data ?? [], floors: floors.data ?? [], rooms: rooms.data ?? [], types: types.data ?? [], equipment: equipment.data ?? [], nodes: nodes.data ?? [], zones: zones.data ?? [], times: times.data ?? [],
    loading: all.some((x) => x.loading && !x.data), error: all.find((x) => x.error)?.error ?? null,
    reload: () => all.forEach((x) => x.reload()),
  };
}

/** « Site › Bâtiment › Étage » pour un étage. */
function floorPath(i: ReturnType<typeof useInfra>, floorId: string) {
  const f = i.floors.find((x) => x.id === floorId);
  const b = f && i.buildings.find((x) => x.id === f.building);
  const s = b && i.sites.find((x) => x.id === b.site);
  return [s?.name, b?.name, f?.label].filter(Boolean).join(" › ");
}

function FloorSelect({ i, value, onChange, id }: { i: ReturnType<typeof useInfra>; value: string; onChange: (v: string) => void; id: string }) {
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choisir un étage…</option>
      {i.sites.map((s) =>
        i.buildings.filter((b) => b.site === s.id).map((b) => (
          <optgroup key={b.id} label={`${s.name} › ${b.name}`}>
            {i.floors.filter((f) => f.building === b.id).sort((x, y) => x.floor_number - y.floor_number).map((f) => (
              <option key={f.id} value={f.id}>{f.label}</option>
            ))}
          </optgroup>
        )),
      )}
    </Select>
  );
}

type Scope = { kind: "all" } | { kind: "site" | "building" | "floor"; id: string };

export function LiveInfrastructures() {
  const { me } = useSession();
  const i = useInfra();
  const manage = can(me, "resources.manage");
  const [scope, setScope] = useState<Scope>({ kind: "all" });
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [picked, setPicked] = useState<string | null>(null);
  const [adding, setAdding] = useState<null | { kind: "site" } | { kind: "building"; site: string } | { kind: "floor"; building: string } | { kind: "type" }>(null);
  const act = useAction();
  const floorsIn = (s: Scope) =>
    s.kind === "all" ? null
      : s.kind === "floor" ? new Set([s.id])
        : new Set(i.floors.filter((f) => (s.kind === "building" ? f.building === s.id : i.buildings.some((b) => b.id === f.building && b.site === s.id))).map((f) => f.id));
  const scoped = useMemo(() => {
    const set = floorsIn(scope);
    return i.rooms.filter((r) => !set || set.has(r.floor)).sort((a, b) => a.code.localeCompare(b.code));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i.rooms, i.floors, i.buildings, scope]);
  const active = i.rooms.filter((r) => r.status === "active");
  const room = i.rooms.find((r) => r.id === picked) ?? null;
  const toggle = (id: string) => setOpen((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const remove = (path: string, label: string) => act.run(async () => { await api(path, "DELETE"); showToast(`${label} supprimé.`); i.reload(); setScope({ kind: "all" }); });
  const node = (label: string, s: Scope, icon: typeof MapPin, depth: number, extra?: React.ReactNode, hasKids?: boolean, key?: string) => {
    const Icon = icon;
    const selected = JSON.stringify(scope) === JSON.stringify(s);
    return (
      <div className={cn("flex items-center gap-1 rounded-md pr-1", selected && "bg-brand-50")} style={{ paddingLeft: depth * 14 }}>
        {hasKids !== undefined ? (
          <button type="button" aria-expanded={open.has(key!)} aria-label={`${open.has(key!) ? "Replier" : "Déplier"} ${label}`} onClick={() => toggle(key!)} className="inline-flex size-7 cursor-pointer items-center justify-center rounded text-muted hover:bg-surface">
            <ChevronRight aria-hidden className={cn("size-4 transition-transform", open.has(key!) && "rotate-90")} />
          </button>
        ) : <span className="w-7" />}
        <button type="button" aria-pressed={selected} onClick={() => setScope(s)} className="flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 text-left text-sm text-ink">
          <Icon aria-hidden className="size-4 flex-none text-brand-600" /><span className="truncate">{label}</span>
        </button>
        {extra}
      </div>
    );
  };
  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader icon={Building2} title="Infrastructures" subtitle="Sites, bâtiments, étages et salles : les lieux où le calcul peut placer les cours."
        actions={manage && (<div className="flex flex-wrap gap-2">{can(me, "imports.manage") && <ButtonLink href="/configuration/infrastructures/import/" icon={FileSpreadsheet}>Importer depuis Excel</ButtonLink>}<ButtonLink href="/configuration/infrastructures/salles-en-lot/" icon={Layers}>Salles en lot</ButtonLink><ButtonLink href="/configuration/infrastructures/salle/" variant="primary" icon={Plus}>Nouvelle salle</ButtonLink></div>)} />
      {i.error && <Failure error={i.error} retry={i.reload} />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi icon={MapPin} tone="blue" value={String(i.sites.length)} label="Sites" />
        <Kpi icon={Building2} tone="violet" value={String(i.buildings.length)} label="Bâtiments" />
        <Kpi icon={DoorOpen} tone="green" value={String(active.length)} label="Salles actives" />
        <Kpi icon={Users} tone="orange" value={String(active.reduce((s, r) => s + r.capacity, 0))} label="Places au total" />
      </div>
      {i.loading ? <Loading /> : (
        <div className="grid items-start gap-5 lg:grid-cols-[300px_minmax(0,1fr)] 2xl:grid-cols-[300px_minmax(0,1fr)_380px]">
          <Card className="min-w-0">
            <CardHeader icon={MapPin} title="Lieux" right={manage && <Button size="sm" variant="soft" icon={Plus} onClick={() => setAdding({ kind: "site" })}>Site</Button>} />
            <div className="space-y-0.5 p-3">
              {node("Tous les lieux", { kind: "all" }, Layers, 0)}
              {i.sites.map((s) => (
                <div key={s.id}>
                  {node(s.name, { kind: "site", id: s.id }, MapPin, 0, manage && <button type="button" aria-label={`Ajouter un bâtiment à ${s.name}`} onClick={() => setAdding({ kind: "building", site: s.id })} className="inline-flex size-7 cursor-pointer items-center justify-center rounded text-brand-600 hover:bg-surface"><Plus aria-hidden className="size-4" /></button>, true, s.id)}
                  {open.has(s.id) && i.buildings.filter((b) => b.site === s.id).map((b) => (
                    <div key={b.id}>
                      {node(b.name, { kind: "building", id: b.id }, Building2, 1, manage && <button type="button" aria-label={`Ajouter un étage à ${b.name}`} onClick={() => setAdding({ kind: "floor", building: b.id })} className="inline-flex size-7 cursor-pointer items-center justify-center rounded text-brand-600 hover:bg-surface"><Plus aria-hidden className="size-4" /></button>, true, b.id)}
                      {open.has(b.id) && i.floors.filter((f) => f.building === b.id).sort((x, y) => x.floor_number - y.floor_number).map((f) => (
                        <div key={f.id}>{node(`${f.label} · ${i.rooms.filter((r) => r.floor === f.id).length} salles`, { kind: "floor", id: f.id }, Layers, 2)}</div>
                      ))}
                    </div>
                  ))}
                </div>
              ))}
              {i.sites.length === 0 && <p className="p-2 text-sm text-muted">Aucun site. Commencez par en créer un.</p>}
            </div>
            {manage && scope.kind !== "all" && (
              <div className="border-t border-line p-3">
                <Button size="sm" variant="danger" icon={Trash2} disabled={act.busy} onClick={() => remove(`${scope.kind === "site" ? "sites" : scope.kind === "building" ? "buildings" : "floors"}/${scope.id}`, scope.kind === "site" ? "Site" : scope.kind === "building" ? "Bâtiment" : "Étage")}>
                  Supprimer ce {scope.kind === "site" ? "site" : scope.kind === "building" ? "bâtiment" : "niveau"}
                </Button>
                <p className="mt-1 text-[12px] text-muted">Refusé tant qu&apos;il contient des bâtiments, étages ou salles.</p>
              </div>
            )}
          </Card>
          <Card className="min-w-0">
            <CardHeader icon={DoorOpen} title={`Salles (${scoped.length})`} subtitle={scope.kind === "all" ? "Tous les lieux" : scope.kind === "floor" ? floorPath(i, scope.id) : (scope.kind === "site" ? i.sites.find((s) => s.id === scope.id)?.name : i.buildings.find((b) => b.id === scope.id)?.name)} />
            {scoped.length === 0 ? <div className="p-5"><EmptyState icon={DoorOpen} title="Aucune salle ici" text="Ajoutez une salle ou créez-en plusieurs d'un coup." /></div> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="border-b border-line bg-surface/60 text-[12px] uppercase tracking-wide text-muted">
                    <tr><th scope="col" className="px-5 py-2.5 font-semibold">Salle</th><th scope="col" className="px-3 py-2.5 font-semibold">Type</th><th scope="col" className="px-3 py-2.5 text-right font-semibold">Places</th><th scope="col" className="px-3 py-2.5 font-semibold">Lieu</th><th scope="col" className="px-3 py-2.5 font-semibold">État</th></tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {scoped.map((r) => (
                      <tr key={r.id} className={cn("cursor-pointer hover:bg-brand-50/50", picked === r.id && "bg-brand-50")} onClick={() => setPicked(r.id)}>
                        <td className="px-5 py-3"><button type="button" aria-pressed={picked === r.id} onClick={() => setPicked(r.id)} className="cursor-pointer text-left font-semibold text-ink hover:underline">{r.code}</button>{r.name && <p className="text-[12px] text-muted">{r.name}</p>}</td>
                        <td className="px-3 py-3 text-muted">{i.types.find((t) => t.id === r.room_type)?.label ?? "?"}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{r.capacity}</td>
                        <td className="px-3 py-3 text-[13px] text-muted">{floorPath(i, r.floor)}</td>
                        <td className="px-3 py-3">{r.status === "active" ? <Badge tone="green">Active</Badge> : <Badge tone="gray">Archivée</Badge>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <div className="space-y-5 lg:col-span-2 2xl:col-span-1">
            {room && <RoomQuick key={room.id + room.status + room.capacity} r={room} i={i} manage={manage} />}
            {!room && scope.kind === "site" && <SiteQuick key={scope.id} site={i.sites.find((s) => s.id === scope.id)!} i={i} manage={manage} />}
            <RefTable title="Types de salle" subtitle="Le calcul n'utilise que des salles du type demandé par un cours." icon={Layers} path="room-types" manage={manage}
              cols={[{ key: "label", label: "Libellé", required: true }, { key: "code", label: "Code", required: true, width: 100 }]} />
            <RefTable title="Équipements" subtitle="Ce qu'un cours peut exiger dans sa salle." icon={Layers} path="equipment-types" manage={manage}
              cols={[{ key: "label", label: "Libellé", required: true }, { key: "code", label: "Code", required: true, width: 100 }]} />
            <RefTable title="Zones de déplacement" subtitle="Campus, ailes ou secteurs entre lesquels le moteur réserve un temps de trajet." icon={MapPin} path="travel-zones" manage={manage} onChanged={i.reload}
              cols={[{ key: "name", label: "Nom", required: true }, { key: "code", label: "Code", required: true, width: 100 }]} />
            {i.zones.length > 1 && <RefTable title="Temps de déplacement" subtitle="Temps minimal, par sens et mode de transport." icon={MapPin} path="travel-times" manage={manage} onChanged={i.reload}
              cols={[{ key: "from_zone", label: "Depuis", type: "select", required: true, options: i.zones.map((z) => ({ value: z.id, label: z.name })) }, { key: "to_zone", label: "Vers", type: "select", required: true, options: i.zones.map((z) => ({ value: z.id, label: z.name })) }, { key: "transport_mode", label: "Mode", required: true, initial: "default" }, { key: "minimum_minutes", label: "Minutes", type: "number", required: true, width: 90, initial: 10 }]} />}
          </div>
        </div>
      )}
      {adding && <AddPlace what={adding} onClose={() => setAdding(null)} onDone={() => { setAdding(null); i.reload(); }} tz={me?.timezone ?? "Africa/Douala"} />}
    </div>
  );
}

function SiteQuick({ site, i, manage }: { site: Site; i: ReturnType<typeof useInfra>; manage: boolean }) {
  const act = useAction();
  const [f, setF] = useState({ name: site.name, code: site.code, address: site.address ?? "", timezone: site.timezone, node: site.node ?? "", travel_zone: site.travel_zone ?? "" });
  const dirty = f.name !== site.name || f.code !== site.code || f.address !== (site.address ?? "") || f.timezone !== site.timezone || f.node !== (site.node ?? "") || f.travel_zone !== (site.travel_zone ?? "");
  return <Card><CardHeader icon={MapPin} title="Fiche du site" subtitle="Rattachement physique et organisationnel." /><div className="space-y-3 p-5"><div className="grid grid-cols-2 gap-3"><Field label="Code" htmlFor="sc"><input id="sc" className={inputClass} value={f.code} onChange={(e) => setF((x) => ({ ...x, code: e.target.value }))} disabled={!manage} /></Field><Field label="Nom" htmlFor="sn"><input id="sn" className={inputClass} value={f.name} onChange={(e) => setF((x) => ({ ...x, name: e.target.value }))} disabled={!manage} /></Field></div><Field label="Adresse" htmlFor="sa"><input id="sa" className={inputClass} value={f.address} onChange={(e) => setF((x) => ({ ...x, address: e.target.value }))} disabled={!manage} /></Field><Field label="Entité responsable" htmlFor="so"><Select id="so" value={f.node} onChange={(e) => setF((x) => ({ ...x, node: e.target.value }))} disabled={!manage}><option value="">Aucune</option>{i.nodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</Select></Field><div className="grid grid-cols-2 gap-3"><Field label="Zone de déplacement" htmlFor="sz"><Select id="sz" value={f.travel_zone} onChange={(e) => setF((x) => ({ ...x, travel_zone: e.target.value }))} disabled={!manage}><option value="">Aucune</option>{i.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</Select></Field><Field label="Fuseau horaire" htmlFor="st"><input id="st" className={inputClass} value={f.timezone} onChange={(e) => setF((x) => ({ ...x, timezone: e.target.value }))} disabled={!manage} /></Field></div>{manage && <Button size="sm" icon={Save} disabled={act.busy || !dirty || !f.name.trim() || !f.code.trim()} onClick={() => act.run(async () => { await api(`sites/${site.id}`, "PATCH", { name: f.name.trim(), code: f.code.trim(), address: f.address.trim() || null, timezone: f.timezone, node: f.node || null, travel_zone: f.travel_zone || null }); showToast("Site enregistré."); i.reload(); })}>Enregistrer</Button>}</div></Card>;
}

function RoomQuick({ r, i, manage }: { r: Room; i: ReturnType<typeof useInfra>; manage: boolean }) {
  const act = useAction();
  const [capacity, setCapacity] = useState(String(r.capacity));
  const [type, setType] = useState(r.room_type);
  const dirty = Number(capacity) !== r.capacity || type !== r.room_type;
  return (
    <Card>
      <CardHeader icon={DoorOpen} title={r.code} subtitle={floorPath(i, r.floor)} />
      <div className="space-y-4 p-5">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Places" htmlFor="qc"><input id="qc" type="number" min={1} className={inputClass} value={capacity} onChange={(e) => setCapacity(e.target.value)} disabled={!manage} /></Field>
          <Field label="Type" htmlFor="qt"><Select id="qt" value={type} onChange={(e) => setType(e.target.value)} disabled={!manage}>{i.types.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select></Field>
        </div>
        {r.equipment.length > 0 && <p className="text-[13px] text-muted">Équipement : {r.equipment.map((e) => `${i.equipment.find((x) => x.id === e.equipment)?.label ?? "?"} × ${e.quantity}`).join(", ")}</p>}
        {manage && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={Save} disabled={act.busy || !dirty || !(Number(capacity) > 0)} onClick={() => act.run(async () => { await api(`rooms/${r.id}`, "PATCH", { capacity: Number(capacity), room_type: type }); showToast("Salle enregistrée."); i.reload(); })}>Enregistrer</Button>
            <ButtonLink size="sm" href={`/configuration/infrastructures/salle/?id=${r.id}`}>Fiche complète</ButtonLink>
            <Button size="sm" variant={r.status === "active" ? "danger" : "success"} disabled={act.busy} onClick={() => act.run(async () => { await api(`rooms/${r.id}`, "PATCH", { status: r.status === "active" ? "archived" : "active" }); showToast(r.status === "active" ? "Salle archivée : le calcul ne l'utilisera plus." : "Salle réactivée."); i.reload(); })}>
              {r.status === "active" ? "Archiver" : "Réactiver"}
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

function AddPlace({ what, onClose, onDone, tz }: { what: { kind: "site" } | { kind: "building"; site: string } | { kind: "floor"; building: string } | { kind: "type" }; onClose: () => void; onDone: () => void; tz: string }) {
  const act = useAction();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [num, setNum] = useState("0");
  const title = { site: "Nouveau site", building: "Nouveau bâtiment", floor: "Nouvel étage", type: "Nouveau type de salle" }[what.kind];
  const ok = what.kind === "floor" ? name.trim() && num !== "" : code.trim() && name.trim();
  return (
    <Modal open onClose={onClose} size="sm" title={title}
      footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={!ok || act.busy} onClick={() => act.run(async () => {
        if (what.kind === "site") await api("sites", "POST", { code: code.trim(), name: name.trim(), timezone: tz, address: null, node: null, travel_zone: null });
        if (what.kind === "building") await api("buildings", "POST", { site: what.site, code: code.trim(), name: name.trim() });
        if (what.kind === "floor") await api("floors", "POST", { building: what.building, label: name.trim(), floor_number: Number(num) });
        if (what.kind === "type") await api("room-types", "POST", { code: code.trim(), label: name.trim() });
        showToast("Créé."); onDone();
      })}>Créer</Button></>}>
      <div className="space-y-4">
        {what.kind !== "floor" && <Field label="Code" htmlFor="pc" required><input id="pc" className={inputClass} maxLength={60} value={code} onChange={(e) => setCode(e.target.value)} /></Field>}
        <Field label={what.kind === "floor" ? "Libellé (ex. Rez-de-chaussée)" : what.kind === "type" ? "Libellé" : "Nom"} htmlFor="pn" required><input id="pn" className={inputClass} maxLength={160} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        {what.kind === "floor" && <Field label="Numéro d'étage" htmlFor="pf" required hint="0 pour le rez-de-chaussée, -1 pour le sous-sol."><input id="pf" type="number" className={inputClass} value={num} onChange={(e) => setNum(e.target.value)} /></Field>}
      </div>
    </Modal>
  );
}

export function LiveSallesEnLot() {
  const { me } = useSession();
  const router = useRouter();
  const i = useInfra();
  const act = useAction();
  const [floor, setFloor] = useState("");
  const [prefix, setPrefix] = useState("S");
  const [first, setFirst] = useState("101");
  const [count, setCount] = useState("5");
  const [capacity, setCapacity] = useState("40");
  const [type, setType] = useState("");
  const [done, setDone] = useState<{ created: string[]; skipped: string[] } | null>(null);
  const roomType = type || i.types[0]?.id || "";
  const n = Math.min(100, Math.max(0, Number(count) || 0));
  const width = first.length;
  const codes = Array.from({ length: n }, (_, k) => `${prefix}${String(Number(first) + k).padStart(width, "0")}`);
  const existing = new Set(i.rooms.map((r) => r.code.toLowerCase()));
  if (!can(me, "resources.manage")) return <div className="mx-auto max-w-2xl"><Callout tone="orange" title="Accès refusé">Votre compte ne peut pas créer de salles.</Callout></div>;
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader icon={Layers} title="Créer des salles en lot" subtitle="Toutes les salles d'un étage en une fois : même capacité, même type, numéros qui se suivent." />
      {i.error && <Failure error={i.error} retry={i.reload} />}
      <Card className="space-y-4 p-5">
        <Field label="Étage" htmlFor="lf" required><FloorSelect i={i} value={floor} onChange={setFloor} id="lf" /></Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Préfixe" htmlFor="lp"><input id="lp" className={inputClass} maxLength={20} value={prefix} onChange={(e) => setPrefix(e.target.value)} /></Field>
          <Field label="Premier numéro" htmlFor="ln" required><input id="ln" inputMode="numeric" className={inputClass} value={first} onChange={(e) => setFirst(e.target.value.replace(/\D/g, ""))} /></Field>
          <Field label="Nombre de salles" htmlFor="lc" required hint="100 au plus."><input id="lc" type="number" min={1} max={100} className={inputClass} value={count} onChange={(e) => setCount(e.target.value)} /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Places par salle" htmlFor="lk" required><input id="lk" type="number" min={1} className={inputClass} value={capacity} onChange={(e) => setCapacity(e.target.value)} /></Field>
          <Field label="Type" htmlFor="lt" required><Select id="lt" value={roomType} onChange={(e) => setType(e.target.value)}>{i.types.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select></Field>
        </div>
        {n > 0 && first && (
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-ink">Aperçu</p>
            <ul className="flex flex-wrap gap-1.5">
              {codes.map((c) => <li key={c}><Badge tone={existing.has(c.toLowerCase()) ? "gray" : "blue"}>{c}{existing.has(c.toLowerCase()) ? " (existe déjà)" : ""}</Badge></li>)}
            </ul>
          </div>
        )}
        {done && <Callout tone={done.created.length ? "green" : "orange"} title={`${done.created.length} salle${done.created.length > 1 ? "s" : ""} créée${done.created.length > 1 ? "s" : ""}`}>{done.skipped.length > 0 && <p>Déjà existantes, laissées telles quelles : {done.skipped.join(", ")}.</p>}</Callout>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <ButtonLink href="/configuration/infrastructures/">Retour</ButtonLink>
          <Button variant="primary" icon={Plus} disabled={act.busy || !floor || !roomType || !first || n === 0 || !(Number(capacity) > 0)} onClick={() => act.run(async () => {
            const created: string[] = [], skipped: string[] = [];
            for (const c of codes) {
              if (existing.has(c.toLowerCase())) { skipped.push(c); continue; }
              await api("rooms", "POST", { floor, room_type: roomType, code: c, capacity: Number(capacity), status: "active", equipment: [] });
              created.push(c);
            }
            setDone({ created, skipped });
            showToast(`${created.length} salle${created.length > 1 ? "s" : ""} créée${created.length > 1 ? "s" : ""}.`);
            i.reload();
          })}>{act.busy ? "Création…" : `Créer ${codes.filter((c) => !existing.has(c.toLowerCase())).length} salles`}</Button>
          {done && <Button onClick={() => router.push("/configuration/infrastructures/")}>Voir les salles</Button>}
        </div>
      </Card>
    </div>
  );
}

export function LiveSalle() {
  const { me } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const i = useInfra();
  const act = useAction();
  const id = searchParams.get("id");
  const room = id ? i.rooms.find((r) => r.id === id) : null;
  if (i.loading) return <Loading />;
  if (id && !room) return <div className="mx-auto max-w-2xl"><EmptyState icon={DoorOpen} title="Salle introuvable" text="Elle a peut-être été supprimée." action={<ButtonLink href="/configuration/infrastructures/">Retour aux salles</ButtonLink>} /></div>;
  return <RoomForm key={room?.id ?? "new"} i={i} room={room ?? null} manage={can(me, "resources.manage")} busy={act.busy} onSave={(body) => act.run(async () => {
    if (room) await api(`rooms/${room.id}`, "PATCH", body); else await api("rooms", "POST", body);
    showToast(room ? "Salle enregistrée." : "Salle créée."); router.push("/configuration/infrastructures/");
  })} onDelete={room ? () => act.run(async () => { await api(`rooms/${room.id}`, "DELETE"); showToast("Salle supprimée."); router.push("/configuration/infrastructures/"); }) : undefined} />;
}

function RoomForm({ i, room, manage, busy, onSave, onDelete }: { i: ReturnType<typeof useInfra>; room: Room | null; manage: boolean; busy: boolean; onSave: (b: Record<string, unknown>) => void; onDelete?: () => void }) {
  const [f, setF] = useState({ floor: room?.floor ?? "", code: room?.code ?? "", name: room?.name ?? "", room_type: room?.room_type ?? i.types[0]?.id ?? "", capacity: String(room?.capacity ?? 30), status: room?.status ?? "active", travel_zone: room?.travel_zone ?? "" });
  const [eq, setEq] = useState<Record<string, string>>(() => Object.fromEntries((room?.equipment ?? []).map((e) => [e.equipment, String(e.quantity)])));
  const [priorities, setPriorities] = useState<Record<string, string>>(() => Object.fromEntries((room?.priorities ?? []).map((p) => [p.node, String(p.priority)])));
  const [confirm, setConfirm] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  const taken = i.rooms.some((r) => r.code.toLowerCase() === f.code.trim().toLowerCase() && r.id !== room?.id);
  const ok = f.floor && f.code.trim() && f.room_type && Number(f.capacity) > 0 && !taken;
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader icon={DoorOpen} title={room ? `Salle ${room.code}` : "Nouvelle salle"} subtitle="Le calcul n'y place un cours que si le type convient et que les places suffisent." />
      <Card className="space-y-4 p-5">
        <Field label="Étage" htmlFor="rf" required><FloorSelect i={i} value={f.floor} onChange={(v) => setF((p) => ({ ...p, floor: v }))} id="rf" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Code" htmlFor="rc" required error={taken ? "Ce code existe déjà." : ""}><input id="rc" className={inputClass} maxLength={60} value={f.code} onChange={set("code")} disabled={!manage} /></Field>
          <Field label="Nom" htmlFor="rn" optional><input id="rn" className={inputClass} maxLength={120} value={f.name} onChange={set("name")} disabled={!manage} /></Field>
          <Field label="Type" htmlFor="rt" required><Select id="rt" value={f.room_type} onChange={set("room_type")} disabled={!manage}>{i.types.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select></Field>
          <Field label="Places" htmlFor="rk" required><input id="rk" type="number" min={1} className={inputClass} value={f.capacity} onChange={set("capacity")} disabled={!manage} /></Field>
          <Field label="État" htmlFor="rs"><Select id="rs" value={f.status} onChange={set("status")} disabled={!manage}><option value="active">Active</option><option value="archived">Archivée (non utilisée par le calcul)</option></Select></Field>
          <Field label="Zone de déplacement" htmlFor="rz"><Select id="rz" value={f.travel_zone} onChange={set("travel_zone")} disabled={!manage}><option value="">Celle du site</option>{i.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</Select></Field>
        </div>
        {i.equipment.length > 0 && (
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-semibold text-ink">Équipement</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {i.equipment.map((e) => (
                <Field key={e.id} label={e.label} htmlFor={`eq-${e.id}`}><input id={`eq-${e.id}`} type="number" min={0} className={inputClass} value={eq[e.id] ?? ""} placeholder="0" onChange={(x) => setEq((p) => ({ ...p, [e.id]: x.target.value }))} disabled={!manage} /></Field>
              ))}
            </div>
          </fieldset>
        )}
        {i.nodes.length > 0 && <fieldset><legend className="mb-1.5 text-[13px] font-semibold text-ink">Priorités d’utilisation par unité <span className="font-normal text-muted">(0 = normale)</span></legend><div className="grid gap-3 sm:grid-cols-3">{i.nodes.filter((n) => !n.is_root).map((n) => <Field key={n.id} label={n.name} htmlFor={`pr-${n.id}`}><input id={`pr-${n.id}`} type="number" min={0} max={100} className={inputClass} value={priorities[n.id] ?? ""} placeholder="0" onChange={(e) => setPriorities((p) => ({ ...p, [n.id]: e.target.value }))} disabled={!manage} /></Field>)}</div><p className="mt-1 text-[12px] text-muted">Une valeur élevée favorise cette salle pour l’unité sans la rendre exclusive.</p></fieldset>}
        <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-4">
          <div>{manage && onDelete && <Button variant="danger" icon={Trash2} onClick={() => setConfirm(true)}>Supprimer</Button>}</div>
          <div className="flex gap-2">
            <ButtonLink href="/configuration/infrastructures/">Annuler</ButtonLink>
            {manage && <Button variant="primary" icon={Save} disabled={!ok || busy} onClick={() => onSave({ floor: f.floor, code: f.code.trim(), name: f.name.trim() || null, room_type: f.room_type, capacity: Number(f.capacity), status: f.status, travel_zone: f.travel_zone || null, equipment: Object.entries(eq).filter(([, q]) => Number(q) > 0).map(([equipment, q]) => ({ equipment, quantity: Number(q) })), priorities: Object.entries(priorities).filter(([, q]) => Number(q) > 0).map(([node, q]) => ({ node, priority: Number(q) })) })}>Enregistrer</Button>}
          </div>
        </div>
      </Card>
      <Modal open={confirm} onClose={() => setConfirm(false)} size="sm" title="Supprimer cette salle ?" footer={<><Button onClick={() => setConfirm(false)}>Annuler</Button><Button variant="danger" disabled={busy} onClick={onDelete}>Supprimer</Button></>}>
        <p className="text-sm text-muted">Impossible si des cours y ont été planifiés : archivez-la plutôt.</p>
      </Modal>
    </div>
  );
}
