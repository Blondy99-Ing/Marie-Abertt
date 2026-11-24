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
  Library,
  Network,
  Settings,
  SlidersHorizontal,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Préfixe de chemin qui rend l'entrée active. */
  match: string;
}

export interface NavGroup {
  label: string;
  icon: LucideIcon;
  items: NavItem[];
}

export const NAV_TOP: NavItem[] = [{ label: "Accueil", href: "/", icon: House, match: "/" }];

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Configuration",
    icon: Settings,
    items: [
      { label: "Établissement", href: "/configuration/identite/", icon: Building, match: "/configuration/identite" },
      { label: "Organisation", href: "/configuration/organisation/", icon: Network, match: "/configuration/organisation" },
      { label: "Pédagogie", href: "/configuration/pedagogie/", icon: BookOpen, match: "/configuration/pedagogie" },
      { label: "Infrastructures", href: "/configuration/infrastructures/", icon: Building2, match: "/configuration/infrastructures" },
      { label: "Règles & contraintes", href: "/configuration/regles/", icon: SlidersHorizontal, match: "/configuration/regles" },
    ],
  },
  {
    label: "Gestion académique",
    icon: GraduationCap,
    items: [
      { label: "Matières", href: "/ressources/matieres/", icon: Library, match: "/ressources/matieres" },
      { label: "Enseignants", href: "/ressources/enseignants/", icon: Users, match: "/ressources/enseignants" },
      { label: "Affectations", href: "/ressources/affectations/", icon: ClipboardList, match: "/ressources/affectations" },
      { label: "Planification", href: "/planification/campagne/", icon: CalendarRange, match: "/planification" },
      { label: "Suivi des cours", href: "/exploitation/suivi/", icon: CalendarCheck, match: "/exploitation/suivi" },
      { label: "Présences", href: "/exploitation/presences/", icon: UserCheck, match: "/exploitation/presences" },
    ],
  },
];

export const NAV_BOTTOM: NavItem[] = [
  { label: "Maquettes d'origine", href: "/maquettes/", icon: Images, match: "/maquettes" },
];

/** Entrées visibles dans les maquettes, mais sans écran dessiné. */
export const NAV_DISABLED = ["Utilisateurs", "Paramètres", "Rémunération"];

export function isActive(pathname: string, item: NavItem): boolean {
  if (item.match === "/") return pathname === "/";
  return pathname.startsWith(item.match);
}
