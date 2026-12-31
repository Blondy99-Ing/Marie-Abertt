"use client";

/*
 * Jalons de la simulation : ce que l'utilisateur a réellement accompli,
 * dans l'ordre du parcours. Les jalons « dérivés » se lisent dans l'état
 * (diagnostic sans bloquant, emploi du temps publié) ; les autres sont
 * marqués par les actions des écrans (markStep).
 */

import { DIAG_ISSUES } from "./data";
import { useStore, type State } from "./store";

export interface Milestone {
  id: string;
  label: string;
  hint: string;
  href: string;
  phase: "configuration" | "ressources" | "planification" | "exploitation";
  derived?: (s: State) => boolean;
}

const BLOCKING = DIAG_ISSUES.filter((i) => i.level === "bloquant").map((i) => i.id);

export const MILESTONES: Milestone[] = [
  { id: "identite", phase: "configuration", href: "/configuration/identite/", label: "Identité de l'établissement enregistrée", hint: "Enregistrez le nom, le code et l'année de départ." },
  { id: "organisation", phase: "configuration", href: "/configuration/organisation/", label: "Organisation ajustée", hint: "Ajoutez, modifiez ou déplacez une entité de l'arborescence." },
  { id: "pedagogie", phase: "configuration", href: "/configuration/pedagogie/", label: "Pédagogie complétée", hint: "Ajoutez un niveau, une classe ou un groupe." },
  { id: "salles", phase: "configuration", href: "/configuration/infrastructures/salles-en-lot/", label: "Salles créées ou modifiées", hint: "Créez des salles en lot ou modifiez une salle." },
  { id: "regles", phase: "configuration", href: "/configuration/regles/", label: "Configuration validée", hint: "Vérifiez les règles et passez à la planification." },
  { id: "matieres", phase: "ressources", href: "/ressources/matieres/", label: "Matière créée ou affectée", hint: "Créez une matière ou affectez un enseignant à un enseignement." },
  { id: "enseignants", phase: "ressources", href: "/ressources/enseignants/nouveau/", label: "Enseignant ajouté ou mis à jour", hint: "Ajoutez un enseignant ou modifiez ses disponibilités." },
  { id: "affectations", phase: "ressources", href: "/ressources/affectations/", label: "Affectations enregistrées", hint: "Complétez l'affectation d'une matière." },
  { id: "campagne", phase: "planification", href: "/planification/campagne/", label: "Campagne de planification lancée", hint: "Paramétrez la campagne et lancez le diagnostic." },
  {
    id: "diagnostic",
    phase: "planification",
    href: "/planification/diagnostic/",
    label: "Problèmes bloquants corrigés",
    hint: "Résolvez les problèmes bloquants du diagnostic.",
    derived: (s) => BLOCKING.every((id) => s.diagResolved.includes(id)),
  },
  { id: "propositions", phase: "planification", href: "/planification/propositions/", label: "Proposition retenue", hint: "Comparez les propositions et validez-en une." },
  {
    id: "publication",
    phase: "planification",
    href: "/planification/publication/",
    label: "Emploi du temps publié",
    hint: "Soumettez, faites valider puis publiez.",
    derived: (s) => s.publication.status === "publie",
  },
  { id: "suivi", phase: "exploitation", href: "/exploitation/suivi/", label: "Séances suivies", hint: "Clôturez, annulez ou replanifiez une séance." },
  { id: "presences", phase: "exploitation", href: "/exploitation/presences/", label: "Appel clôturé", hint: "Faites l'appel d'une séance et clôturez-la." },
];

export interface MilestoneState extends Milestone {
  done: boolean;
  at?: string;
}

export function computeProgress(s: State): MilestoneState[] {
  return MILESTONES.map((m) => {
    const done = m.derived ? m.derived(s) : !!s.steps[m.id];
    return { ...m, done, at: s.steps[m.id] };
  });
}

/** Nombre de jalons accomplis (valeur primitive : sûre pour useStore). */
export function useDoneCount(): number {
  return useStore((s) => computeProgress(s).filter((m) => m.done).length);
}

/** Liste des jalons. Recalculée à chaque rendu : à n'utiliser que dans des écrans légers. */
export function useProgress(): MilestoneState[] {
  const steps = useStore((s) => s.steps);
  const diag = useStore((s) => s.diagResolved);
  const status = useStore((s) => s.publication.status);
  // Reconstruit un état minimal pour les jalons dérivés.
  return computeProgress({ steps, diagResolved: diag, publication: { status } } as unknown as State);
}
