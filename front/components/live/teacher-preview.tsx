"use client";

import { useState } from "react";
import { CalendarDays, Check, Clock3, GraduationCap, UserCheck, UserRound } from "lucide-react";
import { Avatar, Badge, Button, Card, CardHeader, PageHeader, Tabs } from "@/components/ui";

const courses = [
  { name: "Algorithmique", kind: "CM", date: "Aujourd’hui", time: "08:00–10:00", group: "L2 Génie logiciel", room: "S101" },
  { name: "Génie logiciel", kind: "TD", date: "Aujourd’hui", time: "13:30–15:30", group: "L2-GL-TD1", room: "S203" },
  { name: "Base de données", kind: "TP", date: "Demain", time: "10:15–12:15", group: "L2-GL-TP2", room: "Labo 1" },
];

export function TeacherPreview() {
  const [tab, setTab] = useState("planning");
  return <div className="mx-auto max-w-6xl space-y-5 pb-20 md:pb-6">
    <PageHeader icon={GraduationCap} title="Bonjour, Dr. Ndongo" subtitle="Votre espace enseignant EduPlan." />
    <Tabs label="Sections" value={tab} onChange={setTab} tabs={[{ id: "planning", label: "Mes cours", icon: CalendarDays }, { id: "availability", label: "Disponibilités", icon: Clock3 }, { id: "profile", label: "Mon profil", icon: UserRound }]} />
    {tab === "planning" && <Card><CardHeader icon={CalendarDays} title="Mes prochains cours" subtitle="Planning publié"/><div className="divide-y divide-line">{courses.map((c) => <article key={c.name} className="p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-bold text-ink">{c.name} <Badge tone="blue">{c.kind}</Badge></p><p className="mt-1 text-sm text-muted">{c.date} · {c.time}</p><p className="text-xs text-muted">{c.group} · {c.room}</p></div><Button size="sm" icon={UserCheck}>Appel</Button></div></article>)}</div></Card>}
    {tab === "availability" && <Card><CardHeader icon={Clock3} title="Disponibilités et préférences" subtitle="Créneaux configurés par l’établissement"/><div className="grid grid-cols-2 gap-2 p-4">{["Lun · 08:00–10:00", "Lun · 10:15–12:15", "Mar · 08:00–10:00", "Mar · 13:30–15:30", "Mer · 10:15–12:15", "Jeu · 08:00–10:00"].map((s, i) => <button key={s} className={`rounded-xl border p-3 text-left ${i === 2 || i === 5 ? "border-violet-300 bg-violet-50" : i === 4 ? "border-line bg-slate-50" : "border-emerald-300 bg-emerald-50"}`}><span className="block text-xs font-bold text-ink">{s}</span><span className="text-[11px] text-muted">{i === 2 || i === 5 ? "Préféré" : i === 4 ? "Indisponible" : "Disponible"}</span></button>)}</div></Card>}
    {tab === "profile" && <Card className="p-5"><div className="flex items-center gap-4"><Avatar name="Jean Ndongo" size="xl"/><div><h2 className="text-xl font-extrabold text-ink">Dr. Ndongo Jean</h2><p className="text-muted">Maître de conférences</p><Badge tone="green" icon={Check}>Profil actif</Badge></div></div><dl className="mt-6 grid gap-4 text-sm"><div><dt className="text-muted">Courriel</dt><dd className="font-semibold">ndongo.jean@marie-albert.cm</dd></div><div><dt className="text-muted">Téléphone</dt><dd className="font-semibold">+237 6 98 76 54 32</dd></div><div><dt className="text-muted">Matricule</dt><dd className="font-semibold">ENS-001</dd></div></dl></Card>}
  </div>;
}
