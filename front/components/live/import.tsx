"use client";

/* Import Excel : modèle à remplir, vérification ligne par ligne, puis enregistrement. */

import { ArrowLeft, Check, CircleAlert, CircleCheck, Download, FileSpreadsheet, RefreshCw, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Badge, Button, ButtonLink, Callout, Card, CardHeader, Checkbox, Field, Kpi, PageHeader, Select, Stepper, inputClass } from "@/components/ui";
import { ApiError, api, download } from "@/lib/api";
import { cn } from "@/lib/cn";
import { can, useSession } from "@/lib/session";
import { today } from "@/lib/time";
import { useAction, useApi } from "@/lib/use-api";
import { useCalendarShape } from "./resources";

type Kind = "teachers" | "rooms";
interface Row { row: number; state: "valid" | "rejected" | "applied"; raw: Record<string, string>; errors: string[] }
interface Report { id: string; state: string; valid: number; rejected: number; rows: Row[]; creates?: string[] }

const KIND = {
  teachers: {
    title: "Importer des enseignants",
    subtitle: "Ajoutez toute votre équipe depuis un fichier Excel, au lieu de saisir chaque personne.",
    back: "/ressources/enseignants/",
    backLabel: "Enseignants",
    file: "modele-enseignants.xlsx",
    one: "enseignant",
    many: "enseignants",
    fem: false,
    columns: [["matricule", "Matricule", true], ["nom", "Nom", true], ["prenom", "Prénom", true], ["titre", "Titre", false], ["grade", "Grade", false], ["email", "Email", false], ["telephone", "Téléphone", false]],
  },
  rooms: {
    title: "Importer des salles",
    subtitle: "Ajoutez toutes vos salles depuis un fichier Excel, avec leurs bâtiments et leurs étages.",
    back: "/configuration/infrastructures/",
    backLabel: "Infrastructures",
    file: "modele-salles.xlsx",
    one: "salle",
    many: "salles",
    fem: true,
    columns: [["code", "Code", true], ["nom", "Nom", false], ["batiment", "Bâtiment", true], ["etage", "Étage", true], ["type", "Type", true], ["capacite", "Capacité", true]],
  },
} as const;

/** Messages de l'API, avec le geste qui règle le problème. */
const ADVICE: [string, string][] = [
  ["obligatoire", "Remplissez cette case"],
  ["doublon", "Cette ligne figure déjà plus haut"],
  ["type inconnu", "Choisissez un type de la liste du modèle, ou créez-le dans Infrastructures"],
  ["bâtiment ou étage inconnu", "Cochez « Créer les bâtiments et étages absents » ci-dessus"],
];

export function LiveImport({ kind }: { kind: Kind }) {
  const { me } = useSession();
  const k = KIND[kind];
  const act = useAction();
  const shape = useCalendarShape();
  const sites = useApi<{ id: string; name: string }[]>(kind === "rooms" ? "sites" : null, true);
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [problem, setProblem] = useState("");
  const [over, setOver] = useState(false);
  const [places, setPlaces] = useState(true);
  const [site, setSite] = useState("");
  const [always, setAlways] = useState(true);
  const [weekly, setWeekly] = useState("20");
  const [daily, setDaily] = useState("6");
  const [onlyBad, setOnlyBad] = useState(false);

  if (!can(me, "imports.manage"))
    return (
      <div className="mx-auto max-w-2xl">
        <Callout tone="orange" icon={CircleAlert} title="Accès refusé">Votre compte ne peut pas importer de fichier. Demandez à un administrateur.</Callout>
      </div>
    );

  const count = (n: number) => `${n} ${n > 1 ? k.many : k.one}`;
  const done = report?.state === "applied";
  const mayPlace = can(me, "resources.manage");
  const check = (f: File, withPlaces = places, at = site) =>
    act.run(async () => {
      setFile(f);
      setProblem("");
      setReport(null);
      const body = new FormData();
      body.append("type", kind);
      body.append("file", f);
      if (kind === "rooms" && withPlaces && mayPlace) {
        body.append("create_places", "true");
        if (at) body.append("site", at);
      }
      try {
        const r = await api<Report>("imports", "POST", body);
        setReport(r);
        setOnlyBad(r.rejected > 0);
      } catch (e) {
        // le motif reste à l'écran : c'est lui qui dit comment corriger le fichier
        setProblem(e instanceof ApiError ? e.message : "Envoi impossible. Si le fichier est resté ouvert dans Excel, enregistrez-le puis choisissez-le de nouveau.");
      }
    });
  const loadOk = Number(weekly) > 0 && Number(daily) > 0 && Number(daily) <= Number(weekly);
  const apply = () =>
    act.run(async () => {
      const extra =
        kind === "rooms"
          ? places && mayPlace ? { create_places: true, ...(site ? { site } : {}) } : {}
          : {
              max_weekly_minutes: Math.round(Number(weekly) * 60),
              max_daily_minutes: Math.round(Number(daily) * 60),
              valid_from: today(me?.timezone ?? "Africa/Douala"),
              availability: always && shape ? shape.days.flatMap((_, i) => shape.halves.map((h) => ({ weekday: i + 1, start: h.start, end: h.end }))) : [],
            };
      setReport(await api<Report>(`imports/${report!.id}/apply`, "POST", { mode: report!.rejected ? "partial" : "atomic", ...extra }));
      window.scrollTo({ top: 0 });
    });
  const again = () => {
    setFile(null);
    setReport(null);
    setProblem("");
  };
  const rows = (report?.rows ?? []).filter((r) => !onlyBad || r.state === "rejected");
  const total = report ? report.valid + report.rejected : 0;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader icon={FileSpreadsheet} title={k.title} subtitle={k.subtitle} actions={<ButtonLink href={k.back} icon={ArrowLeft}>{k.backLabel}</ButtonLink>} />
      <Stepper steps={[{ label: "Choisir le fichier" }, { label: "Vérifier" }, { label: "Terminé" }]} current={done ? 2 : report ? 1 : 0} />

      {done ? (
        <Card className="p-6 text-center">
          <CircleCheck aria-hidden className="mx-auto size-12 text-emerald-600" />
          <h2 className="mt-3 text-lg font-bold text-ink">{count(report.valid)} {report.valid > 1 ? (k.fem ? "ajoutées" : "ajoutés") : k.fem ? "ajoutée" : "ajouté"}</h2>
          {report.rejected > 0 && <p className="mx-auto mt-1 max-w-md text-sm text-muted">{report.rejected} ligne{report.rejected > 1 ? "s n'ont" : " n'a"} pas été importée{report.rejected > 1 ? "s" : ""}. Corrigez-les dans votre fichier et importez-le de nouveau : les lignes déjà ajoutées ne seront pas créées deux fois.</p>}
          {kind === "teachers" && <p className="mx-auto mt-1 max-w-md text-sm text-muted">{always ? "Ils sont disponibles toute la semaine de cours. Ajustez les exceptions dans leur fiche." : "Renseignez maintenant leurs disponibilités : sans elles, le calcul ne peut pas les placer."}</p>}
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button icon={Upload} onClick={again}>Importer un autre fichier</Button>
            <ButtonLink href={k.back} variant="primary" icon={Check}>Voir {k.fem ? "les salles" : "les enseignants"}</ButtonLink>
          </div>
        </Card>
      ) : !report ? (
        <div className="grid items-start gap-5 md:grid-cols-2">
          <Card>
            <CardHeader icon={Download} title="1. Remplissez le modèle" subtitle="Une ligne par élément. Vous pouvez aussi utiliser votre propre fichier s'il porte ces titres." />
            <div className="space-y-4 p-5">
              <ul className="flex flex-wrap gap-1.5">
                {k.columns.map(([id, label, need]) => <li key={id}><Badge tone={need ? "blue" : "gray"}>{label}{need && " *"}</Badge></li>)}
              </ul>
              <p className="text-[13px] text-muted">* Colonne obligatoire. L&apos;ordre des colonnes, les accents et les majuscules n&apos;ont pas d&apos;importance.</p>
              <Button icon={Download} disabled={act.busy} onClick={() => act.run(() => download(`imports/template/${kind}`, k.file))}>Télécharger le modèle Excel</Button>
            </div>
          </Card>
          <Card>
            <CardHeader icon={Upload} title="2. Déposez votre fichier" subtitle="Rien n'est enregistré avant votre confirmation." />
            <div className="space-y-4 p-5">
              <button
                type="button"
                disabled={act.busy}
                onClick={() => input.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setOver(true); }}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f && !act.busy) void check(f); }}
                className={cn("flex w-full cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors", over ? "border-brand-600 bg-brand-50" : "border-navy-200 bg-surface hover:border-brand-600 hover:bg-brand-50")}
              >
                <FileSpreadsheet aria-hidden className="size-9 text-brand-600" />
                <span className="text-sm font-semibold text-ink">{act.busy && file ? `Lecture de ${file.name}…` : "Choisir un fichier Excel"}</span>
                <span className="text-[13px] text-muted">ou glissez-le ici (.xlsx, 5 Mo au plus)</span>
              </button>
              <input ref={input} type="file" aria-label="Fichier Excel" accept=".xlsx" className="sr-only" tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void check(f); }} />
              {problem && <Callout tone="red" icon={CircleAlert} title={file?.name ?? "Fichier refusé"}>{problem}</Callout>}
            </div>
          </Card>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Kpi icon={FileSpreadsheet} tone="blue" value={String(total)} label={`Ligne${total > 1 ? "s" : ""} lue${total > 1 ? "s" : ""}`} />
            <Kpi icon={CircleCheck} tone="green" value={String(report.valid)} label={`Prête${report.valid > 1 ? "s" : ""} à importer`} />
            <Kpi icon={CircleAlert} tone={report.rejected ? "red" : "gray"} value={String(report.rejected)} label="À corriger" />
          </div>

          {kind === "rooms" && mayPlace && (
            <Card className="space-y-3 p-5">
              <Checkbox checked={places} disabled={act.busy} onChange={(v) => { setPlaces(v); if (file) void check(file, v); }} label="Créer les bâtiments et étages absents" />
              {places && (report.creates?.length ?? 0) > 0 && (
                <Callout tone="blue" title={`Seront créés : ${report.creates!.length} lieu${report.creates!.length > 1 ? "x" : ""}`}>
                  {report.creates!.slice(0, 12).join(" · ")}{report.creates!.length > 12 && ` · et ${report.creates!.length - 12} autres`}
                </Callout>
              )}
              {places && (sites.data?.length ?? 0) > 1 && (
                <Field label="Sur quel site ?" htmlFor="is" className="max-w-sm">
                  <Select id="is" value={site} onChange={(e) => { setSite(e.target.value); if (file) void check(file, true, e.target.value); }}>
                    <option value="">Le premier de la liste</option>
                    {sites.data!.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </Select>
                </Field>
              )}
            </Card>
          )}
          {kind === "teachers" && report.valid > 0 && (
            <Card>
              <CardHeader title="Pour tous ces enseignants" subtitle="Vous ajusterez les cas particuliers dans leur fiche." />
              <div className="space-y-4 p-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Heures de cours au plus par semaine" htmlFor="iw"><input id="iw" type="number" min={1} max={60} step={0.5} className={inputClass} value={weekly} onChange={(e) => setWeekly(e.target.value)} /></Field>
                  <Field label="Heures de cours au plus par jour" htmlFor="id" error={Number(daily) > Number(weekly) ? "Dépasse le maximum par semaine." : ""}><input id="id" type="number" min={1} max={12} step={0.5} className={inputClass} value={daily} onChange={(e) => setDaily(e.target.value)} /></Field>
                </div>
                <Checkbox checked={always} onChange={setAlways} label="Disponibles pendant toute la semaine de cours" />
              </div>
            </Card>
          )}

          <Card className="min-w-0">
            <CardHeader title={file?.name ?? "Votre fichier"} subtitle={report.rejected ? "Corrigez les lignes en rouge dans votre fichier, puis choisissez-le de nouveau." : "Toutes les lignes sont correctes."}
              right={report.rejected > 0 && report.valid > 0 && <Checkbox checked={onlyBad} onChange={setOnlyBad} label="Seulement à corriger" />} />
            <div className="max-h-[460px] overflow-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="sticky top-0 z-10 border-b border-line bg-surface text-[12px] uppercase tracking-wide text-muted">
                  <tr><th scope="col" className="w-16 px-4 py-2 font-semibold">Ligne</th>{k.columns.map(([id, label]) => <th key={id} scope="col" className="px-3 py-2 font-semibold">{label}</th>)}<th scope="col" className="px-3 py-2 font-semibold">Résultat</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r) => (
                    <tr key={r.row} className={cn(r.state === "rejected" && "bg-red-50/60")}>
                      <td className="px-4 py-2 tabular-nums text-muted">{r.row}</td>
                      {k.columns.map(([id]) => <td key={id} className="max-w-44 truncate px-3 py-2 text-ink" title={r.raw[id]}>{r.raw[id] || <span className="text-muted">—</span>}</td>)}
                      <td className="px-3 py-2">
                        {r.state === "rejected"
                          ? <ul className="space-y-0.5 text-[13px] font-medium text-red-700">{r.errors.map((e) => { const a = ADVICE.find(([x]) => e.includes(x)); return <li key={e}>{e.charAt(0).toUpperCase() + e.slice(1)}{a && <span className="font-normal">. {a[1]}.</span>}</li>; })}</ul>
                          : <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-emerald-700"><Check aria-hidden className="size-4" />Correcte</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {total > report.rows.length && <p className="border-t border-line px-5 py-3 text-[13px] text-muted">{report.rows.length} lignes affichées sur {total}. Les lignes à corriger passent en premier.</p>}
          </Card>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button icon={RefreshCw} disabled={act.busy} onClick={again}>Choisir un autre fichier</Button>
            <Button variant="primary" icon={Upload} disabled={act.busy || report.valid === 0 || (kind === "teachers" && (!loadOk || (always && !shape)))} onClick={apply}>
              {act.busy ? "Enregistrement…" : report.rejected && report.valid ? `Importer seulement les ${report.valid} lignes correctes` : `Importer ${count(report.valid)}`}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
