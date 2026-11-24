"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Building2, Check, CircleCheck, FileSpreadsheet, Info, Layers, Monitor, Plus, PlayCircle, Sofa, TriangleAlert, Upload, X } from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { BUILDINGS, CAMPUSES, EQUIPMENT_LABELS, FLOORS, ROOM_TYPES } from "@/lib/data";
import { addRooms, selectFloor, showToast, useStore } from "@/lib/store";
import type { Equipment, Room } from "@/lib/types";
import { ActionBar, Button, ButtonLink, Callout, Card, CheckList, Field, Modal, PageHeader, Radio, SectionNumber, Select, inputClass } from "@/components/ui";
import { ConfigStepper } from "./steppers";
import { EQUIP_ORDER, floorLabel } from "./infra-shared";

type Mode = "serie" | "liste" | "import";

interface Draft {
  name: string;
  capacity: number;
  type: Room["type"];
  exists: boolean;
}

export function SallesLotScreen() {
  const router = useRouter();
  const rooms = useStore((s) => s.rooms);
  const [mode, setMode] = useState<"plusieurs" | "import">("plusieurs");
  const [campusId, setCampusId] = useState("cdla");
  const [buildingId, setBuildingId] = useState("bA");
  const [floorId, setFloorId] = useState("fA1");
  const [kind, setKind] = useState<Mode>("serie");
  const [prefix, setPrefix] = useState("A");
  const [start, setStart] = useState(101);
  const [end, setEnd] = useState(120);
  const [custom, setCustom] = useState("A101, A102, A105");
  const [capacity, setCapacity] = useState(50);
  const [type, setType] = useState<Room["type"]>("Cours magistral");
  const [equip, setEquip] = useState<Equipment[]>(["videoprojecteur", "wifi"]);
  const [access, setAccess] = useState("Tout le campus");
  const [csv, setCsv] = useState("Nom;Capacité;Type\nB201;40;TD\nB202;40;TD\nLabo 4;24;TP / Laboratoire");
  const [guide, setGuide] = useState(false);

  const buildings = BUILDINGS.filter((b) => b.campusId === campusId);
  const floors = FLOORS.filter((f) => f.buildingId === buildingId);
  const floor = FLOORS.find((f) => f.id === floorId);
  const existing = new Set(rooms.filter((r) => r.floorId === floorId).map((r) => r.name.toLowerCase()));

  const { drafts, error } = useMemo((): { drafts: Draft[]; error: string } => {
    const mk = (name: string, cap = capacity, t: Room["type"] = type): Draft => ({ name, capacity: cap, type: t, exists: existing.has(name.toLowerCase()) });
    if (mode === "import") {
      const lines = csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const body = /^nom/i.test(lines[0] ?? "") ? lines.slice(1) : lines;
      const out: Draft[] = [];
      for (const [i, l] of body.entries()) {
        const [name, cap, t] = l.split(/[;,\t]/).map((x) => x.trim());
        const capN = Number(cap);
        if (!name || !capN) return { drafts: [], error: `Ligne ${i + 2} : il faut au moins un nom et une capacité numérique (« ${l} »).` };
        const typeOk = (ROOM_TYPES as readonly string[]).includes(t) ? (t as Room["type"]) : type;
        out.push(mk(name, capN, typeOk));
      }
      return { drafts: out, error: out.length ? "" : "Aucune ligne à importer." };
    }
    if (kind === "serie") {
      if (!prefix.trim()) return { drafts: [], error: "Indiquez un préfixe." };
      if (!(start > 0) || !(end > 0)) return { drafts: [], error: "Les numéros doivent être des entiers positifs." };
      if (end < start) return { drafts: [], error: "Le numéro de fin doit être supérieur ou égal au numéro de début." };
      if (end - start + 1 > 100) return { drafts: [], error: "100 salles au maximum par création." };
      return { drafts: Array.from({ length: end - start + 1 }, (_, i) => mk(`${prefix.trim()}${start + i}`)), error: "" };
    }
    const names = [...new Set(custom.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean))];
    if (names.length === 0) return { drafts: [], error: "Saisissez au moins un nom de salle." };
    return { drafts: names.map((n) => mk(n)), error: "" };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, kind, prefix, start, end, custom, capacity, type, csv, floorId, rooms]);

  const creatable = drafts.filter((d) => !d.exists);
  const dupes = drafts.length - creatable.length;
  const capOk = capacity > 0 && capacity <= 500;
  const canCreate = !error && creatable.length > 0 && capOk && !!floor;

  const create = () => {
    if (!canCreate) return;
    addRooms(
      creatable.map((d) => ({
        id: `${floorId}-${d.name}`,
        floorId,
        name: d.name,
        capacity: d.capacity,
        type: d.type,
        equipments: [...equip],
        status: "active",
        access,
        shared: access === "Tout le campus",
        priority: "Normale",
        hours: "07:00 – 20:00",
      })),
    );
    selectFloor(floorId);
    showToast(`${creatable.length} salle(s) créée(s) : ${floor ? floorLabel(floor) : ""}.${dupes ? ` ${dupes} doublon(s) ignoré(s).` : ""}`);
    router.push("/configuration/infrastructures/");
  };

  const preview = drafts.length > 6 ? [...drafts.slice(0, 5), null, drafts[drafts.length - 1]] : drafts;

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader
        icon={Sofa}
        title="Infrastructures – Salles"
        subtitle="Ajoutez vos salles simplement : une par une, en lot, ou depuis un fichier."
        actions={
          <Button variant="soft" icon={PlayCircle} onClick={() => setGuide(true)}>
            Voir le guide (2 min)
          </Button>
        }
      />
      <ConfigStepper current={3} />

      <div className="grid gap-5 xl:grid-cols-[220px_minmax(0,1fr)] 2xl:grid-cols-[220px_minmax(0,1fr)_400px]">
        <nav aria-label="Niveaux d'infrastructure" className="grid gap-2 sm:grid-cols-4 xl:grid-cols-1 xl:self-start">
          {[
            { icon: Building2, label: "Campus", value: `${CAMPUSES.length} campus` },
            { icon: Building2, label: "Bâtiments", value: `${BUILDINGS.length} bâtiments` },
            { icon: Layers, label: "Étages", value: `${FLOORS.length} étages` },
          ].map((t) => (
            <Link key={t.label} href="/configuration/infrastructures/" className="flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-3 shadow-card hover:border-brand-200">
              <t.icon aria-hidden className="size-6 text-brand-600" />
              <span>
                <span className="block text-sm font-bold text-ink">{t.label}</span>
                <span className="block text-xs text-muted">{t.value}</span>
              </span>
            </Link>
          ))}
          <span aria-current="page" className="flex items-center gap-3 rounded-xl border border-brand-600 bg-brand-50 px-4 py-3 ring-1 ring-brand-600">
            <Sofa aria-hidden className="size-6 text-brand-600" />
            <span>
              <span className="block text-sm font-bold text-brand-700">Salles</span>
              <span className="block text-xs text-brand-700">{rooms.length} salles</span>
            </span>
          </span>
        </nav>

        <div className="min-w-0 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Link href="/configuration/infrastructures/salle/" className="flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-3 shadow-card hover:border-brand-200">
              <Plus aria-hidden className="size-5 text-ink" />
              <span>
                <span className="block text-sm font-bold text-ink">Ajouter une salle</span>
                <span className="block text-xs text-muted">Une seule salle</span>
              </span>
            </Link>
            <ModeTile active={mode === "plusieurs"} onClick={() => setMode("plusieurs")} icon={Layers} title="Créer plusieurs salles" sub="En quelques clics" />
            <ModeTile active={mode === "import"} onClick={() => setMode("import")} icon={FileSpreadsheet} title="Importer (Excel)" sub="Depuis un fichier" />
          </div>

          <Card className="space-y-6 p-5">
            <section aria-labelledby="ou">
              <h2 id="ou" className="flex items-center gap-2.5 font-bold text-ink">
                <SectionNumber n={1} /> Où créer les salles ?
              </h2>
              <div className="mt-3 grid gap-3 md:grid-cols-3">
                <Field label="Campus" required htmlFor="sl-c">
                  <Select
                    id="sl-c"
                    value={campusId}
                    onChange={(e) => {
                      const c = e.target.value;
                      setCampusId(c);
                      const b = BUILDINGS.find((x) => x.campusId === c)!;
                      setBuildingId(b.id);
                      setFloorId(FLOORS.find((f) => f.buildingId === b.id)!.id);
                    }}
                  >
                    {CAMPUSES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Bâtiment" required htmlFor="sl-b">
                  <Select
                    id="sl-b"
                    value={buildingId}
                    onChange={(e) => {
                      setBuildingId(e.target.value);
                      setFloorId(FLOORS.find((f) => f.buildingId === e.target.value)!.id);
                    }}
                  >
                    {buildings.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Étage" required htmlFor="sl-f">
                  <Select id="sl-f" value={floorId} onChange={(e) => setFloorId(e.target.value)}>
                    {floors.map((f) => (
                      <option key={f.id} value={f.id}>
                        {floorLabel(f)}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            </section>

            {mode === "plusieurs" ? (
              <section aria-labelledby="quelles">
                <h2 id="quelles" className="flex items-center gap-2.5 font-bold text-ink">
                  <SectionNumber n={2} /> Quelles salles créer ?
                </h2>
                <div className="mt-3 flex flex-wrap gap-3">
                  <label className={cn("flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm", kind === "serie" ? "border-brand-600 bg-brand-50" : "border-line")}>
                    <input type="radio" name="kind" checked={kind === "serie"} onChange={() => setKind("serie")} className="size-4 accent-brand-600" />
                    Créer une série de salles (ex. : A101 à A120)
                  </label>
                  <label className={cn("flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm", kind === "liste" ? "border-brand-600 bg-brand-50" : "border-line")}>
                    <input type="radio" name="kind" checked={kind === "liste"} onChange={() => setKind("liste")} className="size-4 accent-brand-600" />
                    Créer une liste personnalisée (ex. : A101, A102, A105)
                  </label>
                </div>
                {kind === "serie" ? (
                  <div className="mt-4 grid gap-3 md:grid-cols-3">
                    <Field label="Préfixe" required htmlFor="sl-p">
                      <input id="sl-p" className={inputClass} value={prefix} onChange={(e) => setPrefix(e.target.value)} />
                    </Field>
                    <Field label="Numéro de début" required htmlFor="sl-s">
                      <input id="sl-s" type="number" min={1} className={inputClass} value={start} onChange={(e) => setStart(Number(e.target.value))} />
                    </Field>
                    <Field label="Numéro de fin" required htmlFor="sl-e">
                      <input id="sl-e" type="number" min={1} className={inputClass} value={end} onChange={(e) => setEnd(Number(e.target.value))} />
                    </Field>
                  </div>
                ) : (
                  <Field label="Noms des salles" required htmlFor="sl-l" hint="Séparez les noms par des virgules ou des espaces." className="mt-4">
                    <input id="sl-l" className={inputClass} value={custom} onChange={(e) => setCustom(e.target.value)} />
                  </Field>
                )}
              </section>
            ) : (
              <section aria-labelledby="import">
                <h2 id="import" className="flex items-center gap-2.5 font-bold text-ink">
                  <SectionNumber n={2} /> Fichier à importer
                </h2>
                <p className="mt-2 text-sm text-muted">
                  Colonnes attendues : <strong>Nom ; Capacité ; Type</strong>. Les fichiers Excel s&apos;enregistrent au format CSV avant import dans ce prototype.
                </p>
                <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-brand-200 bg-brand-50 px-4 py-4 text-sm font-semibold text-brand-700 hover:bg-brand-100">
                  <Upload aria-hidden className="size-5" />
                  Choisir un fichier CSV
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) setCsv(await file.text());
                    }}
                  />
                </label>
                <Field label="Contenu du fichier" htmlFor="sl-csv" hint="Vous pouvez aussi coller ou corriger les lignes ici." className="mt-3">
                  <textarea id="sl-csv" rows={5} className={cn(inputClass, "font-mono text-[13px]")} value={csv} onChange={(e) => setCsv(e.target.value)} />
                </Field>
              </section>
            )}

            {error ? (
              <Callout tone="red" icon={TriangleAlert}>
                {error}
              </Callout>
            ) : (
              <Callout tone="blue" icon={Info}>
                {creatable.length} salle{creatable.length > 1 ? "s" : ""} {creatable.length > 1 ? "seront créées" : "sera créée"}
                {mode === "plusieurs" && kind === "serie" ? ` : de ${prefix}${start} à ${prefix}${end}` : ""}.
                {dupes > 0 && ` ${dupes} nom(s) existent déjà à cet étage et seront ignorés.`}
              </Callout>
            )}

            <section aria-labelledby="carac">
              <h2 id="carac" className="flex items-center gap-2.5 font-bold text-ink">
                <SectionNumber n={3} /> Caractéristiques communes
              </h2>
              <div className="mt-3 grid gap-3 md:grid-cols-[150px_200px_minmax(0,1fr)]">
                <Field label="Capacité par défaut" required htmlFor="sl-cap" error={capOk ? "" : "Entre 1 et 500 places."}>
                  <input id="sl-cap" type="number" min={1} max={500} className={inputClass} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} />
                </Field>
                <Field label="Type de salle" required htmlFor="sl-t">
                  <Select id="sl-t" value={type} onChange={(e) => setType(e.target.value as Room["type"])}>
                    {ROOM_TYPES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </Select>
                </Field>
                <div>
                  <p className="mb-1.5 text-[13px] font-semibold text-ink">
                    Équipements <span className="font-normal text-muted">(optionnel)</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {EQUIP_ORDER.map((e) => {
                      const on = equip.includes(e);
                      return (
                        <button
                          key={e}
                          type="button"
                          aria-pressed={on}
                          onClick={() => setEquip(on ? equip.filter((x) => x !== e) : [...equip, e])}
                          className={cn(
                            "inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold",
                            on ? "border-brand-600 bg-brand-50 text-brand-700" : "border-line text-muted hover:border-brand-200",
                          )}
                        >
                          {on ? <X aria-hidden className="size-3.5" /> : <Plus aria-hidden className="size-3.5" />}
                          {EQUIPMENT_LABELS[e]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
              <fieldset className="mt-4">
                <legend className="mb-2 text-[13px] font-semibold text-ink">Qui peut utiliser ces salles ?</legend>
                <div className="flex flex-wrap items-center gap-5">
                  {["Tout le campus", "Une faculté", "Un département"].map((a) => (
                    <Radio key={a} name="access" checked={access === a} onChange={() => setAccess(a)} label={a} />
                  ))}
                  <span className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800">
                    <CircleCheck aria-hidden className="size-4" />
                    Chaque salle reste modifiable après la création.
                  </span>
                </div>
              </fieldset>
            </section>
          </Card>
        </div>

        <aside className="space-y-4 xl:col-span-2 2xl:col-span-1">
          <Card>
            <h2 className="border-b border-line px-5 py-4 text-[15px] font-bold text-ink">Aperçu des salles à créer ({creatable.length})</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface text-left text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Salle</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Capacité</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Type</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Équipements</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {preview.map((d, i) =>
                    d === null ? (
                      <tr key={`gap-${i}`}>
                        <td colSpan={4} className="px-4 py-1.5 text-center text-muted">
                          … {drafts.length - 6} autres
                        </td>
                      </tr>
                    ) : (
                      <tr key={d.name} className={d.exists ? "bg-amber-50/60" : undefined}>
                        <th scope="row" className="px-4 py-2.5 text-left font-semibold text-ink">
                          {d.name}
                          {d.exists && <span className="ml-2 text-xs font-medium text-amber-800">existe déjà</span>}
                        </th>
                        <td className="px-4 py-2.5 text-ink">{d.capacity}</td>
                        <td className="px-4 py-2.5 text-muted">{d.type === "Cours magistral" ? "CM" : d.type}</td>
                        <td className="px-4 py-2.5 text-muted">{equip.length ? equip.map((e) => (e === "videoprojecteur" ? "VP" : EQUIPMENT_LABELS[e])).join(", ") : "—"}</td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
              {drafts.length === 0 && <p className="px-5 py-6 text-center text-sm text-muted">L&apos;aperçu se remplit dès que la saisie est valide.</p>}
            </div>
          </Card>
          {canCreate && (
            <Callout tone="green" icon={Check} title={`${creatable.length} salle${creatable.length > 1 ? "s" : ""} prête${creatable.length > 1 ? "s" : ""} à être créée${creatable.length > 1 ? "s" : ""}`}>
              <CheckList
                items={[
                  `Campus : ${CAMPUSES.find((c) => c.id === campusId)?.name}`,
                  `Bâtiment : ${BUILDINGS.find((b) => b.id === buildingId)?.name}`,
                  `Étage : ${floor ? floorLabel(floor) : ""}`,
                  mode === "plusieurs" ? `Capacité : ${capacity} places` : "Capacités : selon le fichier",
                  `Type : ${mode === "plusieurs" ? type : "selon le fichier"}`,
                  `Équipements : ${equip.length ? equip.map((e) => EQUIPMENT_LABELS[e]).join(", ") : "aucun"}`,
                  `Accès : ${access}`,
                ]}
              />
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
          <Button variant="primary" icon={Check} disabled={!canCreate} onClick={create}>
            Créer {creatable.length > 0 ? `les ${creatable.length} salle${creatable.length > 1 ? "s" : ""}` : "les salles"}
          </Button>
        }
      />

      <Modal open={guide} onClose={() => setGuide(false)} title="Guide — créer des salles en lot" size="sm" footer={<Button variant="primary" onClick={() => setGuide(false)}>Fermer</Button>}>
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>Choisissez le campus, le bâtiment et l&apos;étage.</li>
          <li>Décrivez la série (préfixe + numéros) ou listez les noms.</li>
          <li>Fixez la capacité, le type et les équipements communs.</li>
          <li>Vérifiez l&apos;aperçu à droite : les doublons sont signalés et ignorés.</li>
          <li>Cliquez sur « Créer » : vous revenez à l&apos;étage, avec ses nouvelles salles sur le plan.</li>
        </ol>
      </Modal>
    </div>
  );
}

function ModeTile({ active, onClick, icon: Icon, title, sub }: { active: boolean; onClick: () => void; icon: typeof Monitor; title: string; sub: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex cursor-pointer items-center gap-3 rounded-xl border bg-white px-4 py-3 text-left shadow-card",
        active ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600" : "border-line hover:border-brand-200",
      )}
    >
      <Icon aria-hidden className={cn("size-5", active ? "text-brand-600" : "text-emerald-600")} />
      <span>
        <span className={cn("block text-sm font-bold", active ? "text-brand-700" : "text-ink")}>{title}</span>
        <span className="block text-xs text-muted">{sub}</span>
      </span>
    </button>
  );
}
