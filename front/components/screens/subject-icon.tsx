import { BookOpen, Brain, Code2, Cpu, Database, FolderKanban, Languages, Layers, Monitor, Network, Phone, ShieldCheck, Sigma, type LucideIcon } from "lucide-react";
import type { Tone } from "@/components/ui";

const RULES: Array<[RegExp, LucideIcon, Tone]> = [
  [/algorith|programmation/i, Code2, "blue"],
  [/donn[ée]es/i, Database, "violet"],
  [/g[ée]nie logiciel|architecture logicielle/i, Layers, "violet"],
  [/r[ée]seau|protocole/i, Network, "orange"],
  [/syst[èe]me|administration/i, Monitor, "blue"],
  [/math|alg[èe]bre|analyse|probab/i, Sigma, "violet"],
  [/anglais/i, Languages, "red"],
  [/projet|stage/i, FolderKanban, "blue"],
  [/intelligence/i, Brain, "violet"],
  [/s[ée]curit[ée]/i, ShieldCheck, "green"],
  [/t[ée]l[ée]phonie/i, Phone, "orange"],
  [/ordinateur|bureautique/i, Cpu, "green"],
];

export function subjectVisual(name: string): { icon: LucideIcon; tone: Tone } {
  for (const [re, icon, tone] of RULES) if (re.test(name)) return { icon, tone };
  return { icon: BookOpen, tone: "blue" };
}
