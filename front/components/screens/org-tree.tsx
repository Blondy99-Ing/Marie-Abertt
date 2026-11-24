"use client";

import {
  BookOpen,
  Building2,
  ChevronRight,
  GraduationCap,
  Layers,
  ListOrdered,
  School,
  Shapes,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { useMemo } from "react";
import { cn } from "@/lib/cn";
import { childrenOf } from "@/lib/org";
import type { OrgNode, OrgType } from "@/lib/types";

export const TYPE_ICON: Record<OrgType, LucideIcon> = {
  Groupe: Users,
  Campus: Building2,
  Faculté: GraduationCap,
  École: School,
  Département: Layers,
  Filière: BookOpen,
  "Option / Série": Shapes,
  Niveau: ListOrdered,
  Classe: Users,
  "Groupe personnalisé": UsersRound,
};

function norm(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

export function OrgTree({
  org,
  selected,
  expanded,
  onSelect,
  onToggle,
  query = "",
  hideTypes = [],
  disabledIds = [],
  label,
  compact,
}: {
  org: OrgNode[];
  selected: string | null;
  expanded: string[];
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  query?: string;
  hideTypes?: OrgType[];
  disabledIds?: string[];
  label: string;
  compact?: boolean;
}) {
  const visibleOrg = useMemo(() => org.filter((n) => !hideTypes.includes(n.type)), [org, hideTypes]);

  // Pendant une recherche : on garde les nœuds qui correspondent et leurs ancêtres.
  const matches = useMemo(() => {
    const q = norm(query.trim());
    if (!q) return null;
    const byId = new Map(visibleOrg.map((n) => [n.id, n]));
    const keep = new Set<string>();
    for (const n of visibleOrg) {
      if (norm(n.name).includes(q) || norm(n.code).includes(q)) {
        let cur: OrgNode | undefined = n;
        while (cur) {
          keep.add(cur.id);
          cur = cur.parentId ? byId.get(cur.parentId) : undefined;
        }
      }
    }
    return keep;
  }, [query, visibleOrg]);

  const roots = childrenOf(visibleOrg, null);

  if (matches && matches.size === 0) {
    return <p className="px-2 py-6 text-center text-sm text-muted">Aucune entité ne correspond à « {query} ».</p>;
  }

  const renderNode = (n: OrgNode, depth: number) => {
    if (matches && !matches.has(n.id)) return null;
    const kids = childrenOf(visibleOrg, n.id);
    const isOpen = matches ? true : expanded.includes(n.id);
    const isSel = selected === n.id;
    const disabled = disabledIds.includes(n.id);
    const Icon = TYPE_ICON[n.type];
    return (
      <li key={n.id} role="treeitem" aria-expanded={kids.length ? isOpen : undefined} aria-selected={isSel}>
        <div
          className={cn(
            "group flex items-center gap-1 rounded-lg pr-2 transition-colors",
            isSel ? "bg-brand-50 ring-1 ring-brand-200" : "hover:bg-surface",
            n.status === "archivé" && "opacity-60",
          )}
          style={{ paddingLeft: depth * (compact ? 14 : 18) }}
        >
          {kids.length > 0 ? (
            <button
              type="button"
              onClick={() => onToggle(n.id)}
              aria-label={isOpen ? `Replier ${n.name}` : `Déplier ${n.name}`}
              className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-white hover:text-ink"
            >
              <ChevronRight aria-hidden className={cn("size-4 transition-transform", isOpen && "rotate-90")} />
            </button>
          ) : (
            <span className="size-7 shrink-0" aria-hidden />
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => onSelect(n.id)}
            className={cn(
              "flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 py-1 text-left text-sm disabled:cursor-not-allowed disabled:opacity-40",
              isSel ? "font-semibold text-brand-800" : "text-ink",
              depth === 0 && "font-bold",
            )}
          >
            <Icon aria-hidden className={cn("size-4 shrink-0", isSel ? "text-brand-600" : "text-muted")} />
            <span className="truncate">{n.name}</span>
            {n.status === "archivé" && <span className="text-xs font-normal text-muted">(archivé)</span>}
          </button>
          {!compact && (
            <span className={cn("hidden shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold sm:inline", isSel ? "bg-white text-brand-700" : "bg-surface text-muted")}>
              {n.type === "Groupe" ? "Groupe" : n.type}
            </span>
          )}
        </div>
        {kids.length > 0 && isOpen && (
          <ul role="group" className="mt-0.5 space-y-0.5">
            {kids.map((k) => renderNode(k, depth + 1))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <ul role="tree" aria-label={label} className="space-y-0.5">
      {roots.map((r) => renderNode(r, 0))}
    </ul>
  );
}
