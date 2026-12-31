"use client";

/* Tableau générique d'un référentiel de l'établissement : lister, ajouter, modifier, supprimer. Rien n'est figé. */

import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { Button, Card, CardHeader, Modal, Select, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { showToast } from "@/lib/store";
import { useAction, useApi } from "@/lib/use-api";
import { Failure, Loading } from "./common";
import type { LucideIcon } from "lucide-react";

export interface Col {
  key: string;
  label: string;
  type?: "text" | "number" | "date" | "bool" | "select";
  options?: { value: string; label: string }[];
  required?: boolean;
  width?: number;
  /** valeur proposée à l'ajout */
  initial?: string | number | boolean;
}

type Row = Record<string, unknown> & { id: string };

const empty = (cols: Col[]) => Object.fromEntries(cols.map((c) => [c.key, c.initial ?? (c.type === "bool" ? false : "")]));
const show = (c: Col, v: unknown) =>
  c.type === "bool" ? (v ? "Oui" : "Non") : c.type === "select" ? c.options?.find((o) => o.value === v)?.label ?? "—" : c.type === "date" && typeof v === "string" ? v.split("-").reverse().join("/") : v === null || v === "" || v === undefined ? "—" : String(v);
const body = (cols: Col[], f: Record<string, unknown>) =>
  Object.fromEntries(cols.map((c) => [c.key, c.type === "number" ? (f[c.key] === "" ? null : Number(f[c.key])) : c.type === "bool" ? Boolean(f[c.key]) : f[c.key] === "" ? null : f[c.key]]));

function Input({ c, value, onChange, id }: { c: Col; value: unknown; onChange: (v: unknown) => void; id: string }) {
  if (c.type === "bool") return <input id={id} type="checkbox" className="size-5" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />;
  if (c.type === "select")
    return (
      <Select id={id} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>
        {(c.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </Select>
    );
  return <input id={id} type={c.type === "number" ? "number" : c.type === "date" ? "date" : "text"} className={cn(inputClass, "h-9")} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
}

export function RefTable({ title, subtitle, icon, path, cols, manage, filter, sort, hint, onChanged }: { title: string; subtitle?: string; icon: LucideIcon; path: string; cols: Col[]; manage: boolean; filter?: string; sort?: (a: Row, b: Row) => number; hint?: string; onChanged?: () => void }) {
  const list = useApi<Row[]>(filter ? `${path}?${filter}` : path, true);
  const act = useAction();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [adding, setAdding] = useState<Record<string, unknown> | null>(null);
  const [removing, setRemoving] = useState<Row | null>(null);
  const rows = [...(list.data ?? [])].sort(sort ?? ((a, b) => String(a[cols[0].key]).localeCompare(String(b[cols[0].key]))));
  const ok = (f: Record<string, unknown>) => cols.every((c) => !c.required || (f[c.key] !== "" && f[c.key] !== null && f[c.key] !== undefined));
  return (
    <Card className="min-w-0">
      <CardHeader icon={icon} title={title} subtitle={subtitle} right={manage && <Button size="sm" variant="soft" icon={Plus} onClick={() => setAdding(empty(cols))}>Ajouter</Button>} />
      {list.error && <Failure error={list.error} retry={list.reload} />}
      {list.loading && !list.data ? <Loading /> : (
        <div className="overflow-x-auto">
          <table className={cn("w-full text-left text-sm", cols.length > 2 ? "min-w-[420px]" : "min-w-[260px]")}>
            <thead className="border-b border-line bg-surface/60 text-[12px] uppercase tracking-wide text-muted">
              <tr>
                {cols.map((c) => <th key={c.key} scope="col" className="px-4 py-2 font-semibold" style={c.width ? { width: c.width } : undefined}>{c.label}</th>)}
                {manage && <th scope="col" className="w-24 px-2 py-2"><span className="sr-only">Actions</span></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id}>
                  {cols.map((c) => (
                    <td key={c.key} className="px-4 py-2">
                      {editing === r.id ? <Input c={c} id={`${path}-${r.id}-${c.key}`} value={draft[c.key]} onChange={(v) => setDraft((d) => ({ ...d, [c.key]: v }))} /> : <span className={c === cols[0] ? "font-semibold text-ink" : "text-muted"}>{show(c, r[c.key])}</span>}
                    </td>
                  ))}
                  {manage && (
                    <td className="px-2 py-2">
                      {editing === r.id ? (
                        <span className="flex gap-1">
                          <button type="button" aria-label="Enregistrer" disabled={act.busy || !ok(draft)} onClick={() => act.run(async () => { await api(`${path}/${r.id}`, "PATCH", body(cols, draft)); setEditing(null); showToast("Enregistré."); list.reload(); onChanged?.(); })} className="inline-flex size-8 cursor-pointer items-center justify-center rounded text-emerald-700 hover:bg-emerald-50 disabled:opacity-40"><Check aria-hidden className="size-4" /></button>
                          <button type="button" aria-label="Annuler" onClick={() => setEditing(null)} className="inline-flex size-8 cursor-pointer items-center justify-center rounded text-muted hover:bg-surface"><X aria-hidden className="size-4" /></button>
                        </span>
                      ) : (
                        <span className="flex gap-1">
                          <button type="button" aria-label={`Modifier ${String(r[cols[0].key])}`} onClick={() => { setEditing(r.id); setDraft(Object.fromEntries(cols.map((c) => [c.key, r[c.key] ?? ""]))); }} className="inline-flex size-8 cursor-pointer items-center justify-center rounded text-brand-600 hover:bg-brand-50"><Pencil aria-hidden className="size-4" /></button>
                          <button type="button" aria-label={`Supprimer ${String(r[cols[0].key])}`} onClick={() => setRemoving(r)} className="inline-flex size-8 cursor-pointer items-center justify-center rounded text-muted hover:bg-red-50 hover:text-red-700"><Trash2 aria-hidden className="size-4" /></button>
                        </span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={cols.length + 1} className="px-4 py-3 text-sm text-muted">Aucun élément.{manage ? " Ajoutez le premier." : ""}</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {hint && <p className="border-t border-line px-4 py-2 text-[12px] text-muted">{hint}</p>}
      <Modal open={!!adding} onClose={() => setAdding(null)} size="sm" title={`Ajouter : ${title.toLowerCase()}`}
        footer={<><Button onClick={() => setAdding(null)}>Annuler</Button><Button variant="primary" disabled={act.busy || !adding || !ok(adding)} onClick={() => act.run(async () => { await api(path, "POST", body(cols, adding!)); setAdding(null); showToast("Ajouté."); list.reload(); onChanged?.(); })}>Ajouter</Button></>}>
        <div className="space-y-3">
          {adding && cols.map((c) => (
            <label key={c.key} className="block text-[13px] font-semibold text-ink" htmlFor={`new-${path}-${c.key}`}>
              {c.label}{c.required && <span className="text-red-600"> *</span>}
              <div className="mt-1"><Input c={c} id={`new-${path}-${c.key}`} value={adding[c.key]} onChange={(v) => setAdding((d) => ({ ...d!, [c.key]: v }))} /></div>
            </label>
          ))}
        </div>
      </Modal>
      <Modal open={!!removing} onClose={() => setRemoving(null)} size="sm" title={`Supprimer « ${removing ? String(removing[cols[0].key]) : ""} » ?`}
        footer={<><Button onClick={() => setRemoving(null)}>Annuler</Button><Button variant="danger" disabled={act.busy} onClick={() => act.run(async () => { await api(`${path}/${removing!.id}`, "DELETE"); setRemoving(null); showToast("Supprimé."); list.reload(); onChanged?.(); })}>Supprimer</Button></>}>
        <p className="text-sm text-muted">Refusé s&apos;il est encore utilisé ailleurs ; le message dira par quoi.</p>
      </Modal>
    </Card>
  );
}
