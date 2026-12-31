import {
  BookOpen,
  Building,
  Building2,
  CalendarCheck,
  CalendarRange,
  ClipboardList,
  GraduationCap,
  House,
  Images,
  Inbox,
  Library,
  MessagesSquare,
  Network,
  Settings,
  SlidersHorizontal,
  UserCheck,
  Users,
  ShieldCheck,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Préfixe de chemin qui rend l'entrée active. */
  match: string;
  /** Droit sans lequel l'entrée ne sert à rien (application connectée). */
  perm?: string | string[];
}

export interface NavGroup {
  label: string;
  icon: LucideIcon;
  items: NavItem[];
}

export const NAV_TOP: NavItem[] = [{ label: "Accueil", href: "/", icon: House, match: "/" }];

export const NAV_MESSAGES: NavItem = { label: "Messagerie", href: "/messagerie/", icon: MessagesSquare, match: "/messagerie", perm: "messages.use" };

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Configuration",
    icon: Settings,
    items: [
      { label: "Établissement", href: "/configuration/identite/", icon: Building, match: "/configuration/identite", perm: "organization.manage" },
      { label: "Organisation", href: "/configuration/organisation/", icon: Network, match: "/configuration/organisation", perm: "organization.manage" },
      { label: "Pédagogie", href: "/configuration/pedagogie/", icon: BookOpen, match: "/configuration/pedagogie", perm: "academics.manage" },
      { label: "Infrastructures", href: "/configuration/infrastructures/", icon: Building2, match: "/configuration/infrastructures", perm: "resources.manage" },
      { label: "Règles & contraintes", href: "/configuration/regles/", icon: SlidersHorizontal, match: "/configuration/regles", perm: "calendar.manage" },
      { label: "Utilisateurs et accès", href: "/configuration/utilisateurs/", icon: ShieldCheck, match: "/configuration/utilisateurs", perm: "users.manage" },
    ],
  },
  {
    label: "Gestion académique",
    icon: GraduationCap,
    items: [
      { label: "Matières", href: "/ressources/matieres/", icon: Library, match: "/ressources/matieres", perm: "academics.read" },
      { label: "Enseignants", href: "/ressources/enseignants/", icon: Users, match: "/ressources/enseignants", perm: "resources.read" },
      { label: "Étudiants", href: "/ressources/etudiants/", icon: UsersRound, match: "/ressources/etudiants", perm: "academics.read" },
      { label: "Affectations", href: "/ressources/affectations/", icon: ClipboardList, match: "/ressources/affectations", perm: "academics.read" },
      { label: "Planification", href: "/planification/campagne/", icon: CalendarRange, match: "/planification", perm: "planning.read" },
      { label: "Suivi des cours", href: "/exploitation/suivi/", icon: CalendarCheck, match: "/exploitation/suivi" },
      { label: "Demandes", href: "/exploitation/changements/", icon: Inbox, match: "/exploitation/changements", perm: ["changes.request", "planning.approve", "planning.manage"] },
      { label: "Présences", href: "/exploitation/presences/", icon: UserCheck, match: "/exploitation/presences", perm: "operations.manage" },
    ],
  },
];

export const NAV_BOTTOM: NavItem[] = [
  { label: "Maquettes d'origine", href: "/maquettes/", icon: Images, match: "/maquettes" },
];

/** Entrées visibles dans les maquettes, mais sans écran dessiné. */
export const NAV_DISABLED = ["Utilisateurs", "Paramètres", "Rémunération"];

/** Menu de la personne connectée : seulement ce que ses droits lui permettent d'utiliser. */
export function groupsFor(permissions: Record<string, unknown> | null): NavGroup[] {
  if (!permissions) return NAV_GROUPS;
  return NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !i.perm || [i.perm].flat().some((p) => permissions[p])) })).filter((g) => g.items.length);
}

export function isActive(pathname: string, item: NavItem): boolean {
  if (item.match === "/") return pathname === "/";
  return pathname.startsWith(item.match);
}
