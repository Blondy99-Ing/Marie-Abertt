import { CAMPAIGN_TREE, FILIERE_NAMES, subjectTotal } from "./data";
import type { Assignment, Campaign, Subject, Teacher } from "./types";

/** Résumé chiffré d'une campagne, calculé à partir des données réelles. */
export function campaignSummary(c: Campaign, subjects: Subject[], assignments: Assignment[], teachers: Teacher[]) {
  const levels = CAMPAIGN_TREE.flatMap((f) => f.levels.map((l) => ({ ...l, filiere: f }))).filter((l) => c.groupIds.some((g) => g.startsWith(l.id + "-")));
  const filieres = [...new Set(levels.map((l) => l.filiere.id))];
  const subs = subjects.filter((s) => levels.some((l) => FILIERE_NAMES[s.filiereId] && s.filiereId === l.filiere.id && s.levelLabel === l.label));
  const teacherIds = new Set<string>();
  let hours = 0;
  let unassigned = 0;
  for (const s of subs) {
    const a = assignments.find((x) => x.subjectId === s.id);
    hours += a ? a.volumes.CM + a.volumes.TD + a.volumes.TP : subjectTotal(s);
    if (!a || (["CM", "TD", "TP"] as const).some((k) => a.volumes[k] > 0 && !a.teachers[k])) unassigned += 1;
    if (a) for (const t of Object.values(a.teachers)) if (t && t !== "team") teacherIds.add(t);
  }
  const withoutAvail = [...teacherIds].map((id) => teachers.find((t) => t.id === id)).filter((t) => t && !t.availability) as Teacher[];
  const short = (label: string) => label.replace("Licence ", "L");
  const scopeLabel = filieres
    .map((fid) => {
      const f = CAMPAIGN_TREE.find((x) => x.id === fid)!;
      const ls = levels.filter((l) => l.filiere.id === fid).map((l) => short(l.label));
      return `${f.name} (${ls.join(", ")})`;
    })
    .join(" · ");
  return { levels, filieres, subjects: subs, teacherIds, hours, unassigned, withoutAvail, groups: c.groupIds.length, scopeLabel };
}
