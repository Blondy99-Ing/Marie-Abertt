"use client";

/* Créer un niveau ou une année scolaire découpée sans quitter l'écran en cours. */

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button, Callout, Field, Modal, Select, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { showToast } from "@/lib/store";
import { today } from "@/lib/time";
import { useAction } from "@/lib/use-api";

interface LevelRow { id: string; code: string; label: string; sort_order: number }
interface YearRow { id: string; code: string; starts_on: string; ends_on: string }
interface Part { label: string; starts_on: string; ends_on: string }

/** « Licence 3 » → L3, « Terminale C » → TC ; un numéro départage les doublons. */
function codeOf(label: string, used: string[]) {
  const words = label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().match(/[A-Z]+|\d+/g) ?? [];
  const base = (words.length > 1 ? words.map((w) => (/\d/.test(w) ? w : w[0])).join("") : (words[0] ?? "N").slice(0, 6)).slice(0, 20);
  let code = base;
  for (let i = 2; used.includes(code); i++) code = `${base}-${i}`;
  return code;
}

export function LevelDialog({ levels, onClose, onDone }: { levels: LevelRow[]; onClose: () => void; onDone: (id: string) => void }) {
  const act = useAction();
  const [label, setLabel] = useState("");
  const twin = levels.some((l) => l.label.trim().toLowerCase() === label.trim().toLowerCase());
  return (
    <Modal open onClose={onClose} size="sm" title="Nouveau niveau" footer={<>
      <Button onClick={onClose}>Annuler</Button>
      <Button variant="primary" disabled={act.busy || !label.trim() || twin} onClick={() => act.run(async () => {
        const r = await api<{ id: string }>("levels", "POST", { label: label.trim(), code: codeOf(label, levels.map((l) => l.code)), sort_order: Math.max(0, ...levels.map((l) => l.sort_order)) + 1 });
        showToast("Niveau créé.");
        onDone(r.id);
      })}>Créer le niveau</Button>
    </>}>
      <Field label="Nom du niveau" htmlFor="nl" required hint="Par exemple : Licence 3, Terminale, BTS 2." error={twin ? "Ce niveau existe déjà." : ""}>
        <input id="nl" className={inputClass} maxLength={100} value={label} onChange={(e) => setLabel(e.target.value)} />
      </Field>
    </Modal>
  );
}

const day = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);

/** Découpe l'année en n parts, coupées en début de mois. */
function split(a: string, b: string, n: number): Part[] {
  const name = n === 1 ? "Année" : n === 2 ? "Semestre" : n === 3 ? "Trimestre" : "Période";
  const [y, m] = a.split("-").map(Number);
  const [y2, m2] = b.split("-").map(Number);
  const months = (y2 - y) * 12 + m2 - m + 1;
  const cut = (i: number) => m - 1 + Math.floor((i * months) / n + 0.4);
  return Array.from({ length: n }, (_, i) => ({ label: n === 1 ? name : `${name} ${i + 1}`, starts_on: i ? day(y, cut(i), 1) : a, ends_on: i === n - 1 ? b : day(y, cut(i + 1), 0) }));
}

/** `year` : année déjà créée mais sans semestres ; sinon une nouvelle année est proposée. */
export function YearDialog({ years, year, timezone, onClose, onDone }: { years: YearRow[]; year?: YearRow; timezone: string; onClose: () => void; onDone: (id: string) => void }) {
  const act = useAction();
  const [first] = useState(() => {
    if (year) return [year.starts_on, year.ends_on];
    const now = today(timezone);
    const last = years.map((y) => y.ends_on).sort().at(-1);
    let y = Number(now.slice(0, 4)) - (Number(now.slice(5, 7)) >= 8 ? 0 : 1);
    while (last && day(y, 8, 1) <= last) y++;
    return [day(y, 8, 1), day(y + 1, 6, 31)];
  });
  const [a, setA] = useState(first[0]);
  const [b, setB] = useState(first[1]);
  const [parts, setParts] = useState<Part[]>(() => split(first[0], first[1], 2));
  const valid = Boolean(a && b && b > a);
  const resplit = (x: string, y: string, n: number) => { if (x && y && y > x) setParts(split(x, y, n)); };
  const edit = (i: number, p: Partial<Part>) => setParts((ps) => ps.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const why = (p: Part, i: number) =>
    !p.label.trim() ? "Donnez un nom." : !p.starts_on || !p.ends_on || p.ends_on <= p.starts_on ? "La fin doit suivre le début." : p.starts_on < a || p.ends_on > b ? "Ces dates sortent de l'année." : i > 0 && p.starts_on <= parts[i - 1].ends_on ? "Commence avant la fin du précédent." : "";
  const bad = !valid || !parts.length || parts.some((p, i) => why(p, i));
  return (
    <Modal open onClose={onClose} size="lg" title={year ? `Découper l'année ${year.code}` : "Nouvelle année scolaire"} description="Les dates proposées sont modifiables." footer={<>
      <Button onClick={onClose}>Annuler</Button>
      <Button variant="primary" disabled={act.busy || bad} onClick={() => act.run(async () => {
        const terms = parts.map((p) => ({ ...p, label: p.label.trim() }));
        const r = await api<{ id: string; code: string }>("year-setup", "POST", year ? { year: year.id, terms } : { starts_on: a, ends_on: b, terms });
        showToast(`Année ${r.code} prête.`);
        onDone(r.id);
      })}>{year ? "Enregistrer le découpage" : "Créer l'année"}</Button>
    </>}>
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Début de l'année" htmlFor="ya" required><input id="ya" type="date" disabled={Boolean(year)} className={inputClass} value={a} onChange={(e) => { setA(e.target.value); resplit(e.target.value, b, parts.length); }} /></Field>
          <Field label="Fin de l'année" htmlFor="yb" required error={valid ? "" : "La fin doit suivre le début."}><input id="yb" type="date" disabled={Boolean(year)} className={inputClass} value={b} onChange={(e) => { setB(e.target.value); resplit(a, e.target.value, parts.length); }} /></Field>
          <Field label="Découpage" htmlFor="yn">
            <Select id="yn" value={parts.length <= 3 ? String(parts.length) : "x"} onChange={(e) => resplit(a, b, Number(e.target.value))}>
              <option value="1">Année entière</option><option value="2">2 semestres</option><option value="3">3 trimestres</option>
              {parts.length > 3 && <option value="x">{parts.length} périodes</option>}
            </Select>
          </Field>
        </div>
        <ul className="space-y-3">
          {parts.map((p, i) => (
            <li key={i} className="rounded-lg border border-line p-3">
              <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_160px_160px_40px]">
                <Field label="Nom" htmlFor={`pl${i}`}><input id={`pl${i}`} maxLength={100} className={inputClass} value={p.label} onChange={(e) => edit(i, { label: e.target.value })} /></Field>
                <Field label="Du" htmlFor={`pa${i}`}><input id={`pa${i}`} type="date" className={inputClass} value={p.starts_on} onChange={(e) => edit(i, { starts_on: e.target.value })} /></Field>
                <Field label="Au" htmlFor={`pb${i}`}><input id={`pb${i}`} type="date" className={inputClass} value={p.ends_on} onChange={(e) => edit(i, { ends_on: e.target.value })} /></Field>
                <button type="button" disabled={parts.length < 2} aria-label={`Retirer ${p.label}`} onClick={() => setParts((ps) => ps.filter((_, j) => j !== i))} className="mb-1 inline-flex size-10 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-red-50 hover:text-red-700 disabled:cursor-default disabled:opacity-40"><Trash2 aria-hidden className="size-4" /></button>
              </div>
              {why(p, i) && <p className="mt-2 text-[13px] font-medium text-red-700">{why(p, i)}</p>}
            </li>
          ))}
        </ul>
        {parts.length < 6 && <Button size="sm" variant="soft" icon={Plus} onClick={() => setParts((ps) => [...ps, { label: `Période ${ps.length + 1}`, starts_on: "", ends_on: b }])}>Ajouter une période</Button>}
        {!valid && <Callout tone="orange" title="Dates à corriger">Indiquez le début et la fin de l&apos;année.</Callout>}
      </div>
    </Modal>
  );
}
