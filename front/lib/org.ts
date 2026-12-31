import type { OrgNode, OrgType } from "./types";

export function childrenOf(org: OrgNode[], id: string | null): OrgNode[] {
  return org.filter((n) => n.parentId === id);
}

export function descendantIds(org: OrgNode[], id: string): string[] {
  const out: string[] = [];
  const stack = [id];
  while (stack.length) {
    const current = stack.pop()!;
    for (const child of org) {
      if (child.parentId === current) {
        out.push(child.id);
        stack.push(child.id);
      }
    }
  }
  return out;
}

/** Chaîne d'ancêtres, de la racine jusqu'au nœud (inclus). */
export function pathTo(org: OrgNode[], id: string): OrgNode[] {
  const byId = new Map(org.map((n) => [n.id, n]));
  const path: OrgNode[] = [];
  let current = byId.get(id);
  while (current) {
    path.unshift(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return path;
}

export function countByType(org: OrgNode[]): Record<OrgType, number> {
  const base = {} as Record<OrgType, number>;
  for (const n of org) base[n.type] = (base[n.type] ?? 0) + 1;
  return base;
}

export function typeCount(org: OrgNode[], type: OrgType): number {
  return org.filter((n) => n.type === type).length;
}

/** Suggère un code court à partir d'un nom. */
export function suggestCode(name: string): string {
  const words = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[\s'’-]+/)
    .filter((w) => w.length > 2 && !["des", "les", "the", "dans"].includes(w.toLowerCase()));
  if (words.length === 0) return "";
  if (words.length === 1) return words[0].slice(0, 4).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0].toUpperCase())
    .join("");
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
