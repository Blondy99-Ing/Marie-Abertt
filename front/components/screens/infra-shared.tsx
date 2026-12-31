"use client";

import { AirVent, Building2, ChevronRight, Layers, Monitor, Projector, Volume2, Wifi, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { BUILDINGS, CAMPUSES, EQUIPMENT_LABELS, FLOORS } from "@/lib/data";
import { readMemo, setState, useStore } from "@/lib/store";
import type { Equipment, Floor, Room } from "@/lib/types";

export const EQUIP_ICON: Record<Equipment, LucideIcon> = {
  videoprojecteur: Projector,
  wifi: Wifi,
  sono: Volume2,
  clim: AirVent,
  ordinateurs: Monitor,
};

export const EQUIP_ORDER: Equipment[] = ["videoprojecteur", "wifi", "sono", "clim", "ordinateurs"];

/** Noms d'étages renommés pendant la visite. */
const NO_NAMES: Record<string, string> = {};

/** Nom d'étage, renommage éventuel compris (gardé dans la simulation). */
export function floorLabel(f: Floor): string {
  return readMemo("infra.floorNames", NO_NAMES)[f.id] ?? f.name;
}

export function renameFloor(id: string, name: string) {
  setState((s) => ({ memo: { ...s.memo, "infra.floorNames": { ...((s.memo["infra.floorNames"] as Record<string, string>) ?? {}), [id]: name } } }));
}

export function floorContext(floorId: string) {
  const floor = FLOORS.find((f) => f.id === floorId)!;
  const building = BUILDINGS.find((b) => b.id === floor.buildingId)!;
  const campus = CAMPUSES.find((c) => c.id === building.campusId)!;
  return { floor, building, campus };
}

export function EquipIcons({ list }: { list: Equipment[] }) {
  if (list.length === 0) return <span className="text-xs font-medium text-amber-700">Aucun</span>;
  return (
    <span className="flex items-center gap-1.5">
      {EQUIP_ORDER.filter((e) => list.includes(e)).map((e) => {
        const Icon = EQUIP_ICON[e];
        return <Icon key={e} aria-label={EQUIPMENT_LABELS[e]} role="img" className="size-4 text-ink" />;
      })}
    </span>
  );
}

export function InfraTree({
  rooms,
  selectedFloor,
  onSelectFloor,
  selectedRoom,
  onSelectRoom,
  showRooms,
  query = "",
}: {
  rooms: Room[];
  selectedFloor: string;
  onSelectFloor: (id: string) => void;
  selectedRoom?: string;
  onSelectRoom?: (id: string) => void;
  showRooms?: boolean;
  query?: string;
}) {
  // Abonnement aux renommages d'étages, pour réafficher les libellés.
  useStore((s) => s.memo["infra.floorNames"]);
  const { building: selB, campus: selC } = floorContext(selectedFloor);
  const [open, setOpen] = useState<string[]>([selC.id, selB.id, selectedFloor]);
  const toggle = (id: string) => setOpen((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  const q = query.trim().toLowerCase();
  const roomMatch = (r: Room) => !q || r.name.toLowerCase().includes(q);

  const row = (id: string, label: string, depth: number, icon: LucideIcon, opts: { selected?: boolean; hasKids: boolean; onClick: () => void; extra?: string }) => {
    const Icon = icon;
    const isOpen = open.includes(id) || !!q;
    return (
      <div className={cn("flex items-center gap-1 rounded-lg pr-2", opts.selected ? "bg-brand-50 ring-1 ring-brand-200" : "hover:bg-surface")} style={{ paddingLeft: depth * 16 }}>
        {opts.hasKids ? (
          <button type="button" onClick={() => toggle(id)} aria-label={isOpen ? `Replier ${label}` : `Déplier ${label}`} aria-expanded={isOpen} className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-white">
            <ChevronRight aria-hidden className={cn("size-4 transition-transform", isOpen && "rotate-90")} />
          </button>
        ) : (
          <span aria-hidden className="size-7 shrink-0" />
        )}
        <button type="button" onClick={opts.onClick} className={cn("flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 text-left text-sm", opts.selected ? "font-semibold text-brand-800" : "text-ink", depth === 0 && "font-bold")}>
          <Icon aria-hidden className={cn("size-4 shrink-0", opts.selected ? "text-brand-600" : "text-muted")} />
          <span className="truncate">{label}</span>
          {opts.extra && <span className="ml-auto shrink-0 text-xs font-normal text-muted">{opts.extra}</span>}
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-0.5" role="tree" aria-label="Structure des infrastructures">
      {CAMPUSES.map((c) => {
        const buildings = BUILDINGS.filter((b) => b.campusId === c.id);
        return (
          <div key={c.id} role="treeitem" aria-expanded={open.includes(c.id)} aria-selected={false}>
            {row(c.id, c.name, 0, Building2, { hasKids: buildings.length > 0, onClick: () => toggle(c.id) })}
            {(open.includes(c.id) || q) &&
              buildings.map((b) => {
                const floors = FLOORS.filter((f) => f.buildingId === b.id);
                return (
                  <div key={b.id}>
                    {row(b.id, b.name, 1, Building2, { hasKids: floors.length > 0, onClick: () => toggle(b.id) })}
                    {(open.includes(b.id) || q) &&
                      floors.map((f) => {
                        const fr = rooms.filter((r) => r.floorId === f.id);
                        if (q && !fr.some(roomMatch)) return null;
                        return (
                          <div key={f.id}>
                            {row(f.id, floorLabel(f), 2, Layers, {
                              hasKids: !!showRooms && fr.length > 0,
                              selected: f.id === selectedFloor && !selectedRoom,
                              onClick: () => onSelectFloor(f.id),
                              extra: showRooms ? undefined : `${fr.length} salle${fr.length > 1 ? "s" : ""}`,
                            })}
                            {showRooms &&
                              (open.includes(f.id) || q) &&
                              fr.filter(roomMatch).map((r) => (
                                <button
                                  key={r.id}
                                  type="button"
                                  onClick={() => onSelectRoom?.(r.id)}
                                  className={cn(
                                    "flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-lg pr-2 text-left text-sm",
                                    selectedRoom === r.id ? "bg-brand-50 font-semibold text-brand-800 ring-1 ring-brand-200" : "text-ink hover:bg-surface",
                                  )}
                                  style={{ paddingLeft: 3 * 16 + 28 }}
                                >
                                  <span aria-hidden className={cn("size-2 rounded-full", r.status === "active" ? "bg-emerald-500" : "bg-amber-500")} />
                                  {r.name}
                                  <span className="text-xs text-muted">({r.capacity} places)</span>
                                </button>
                              ))}
                          </div>
                        );
                      })}
                  </div>
                );
              })}
          </div>
        );
      })}
    </div>
  );
}

/** Plan d'étage schématique : salles en façade, couloir et escalier. */
export function FloorPlan({ rooms, highlight, onSelect }: { rooms: Room[]; highlight?: string; onSelect?: (id: string) => void }) {
  const perRow = Math.min(Math.max(rooms.length, 1), 6);
  const rows = Math.ceil(rooms.length / perRow) || 1;
  const W = 600;
  const roomW = (W - 60) / perRow;
  const roomH = 70;
  const corridorH = 56;
  const H = rows === 1 ? roomH + corridorH + 20 : roomH * 2 + corridorH + 20;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Plan de l'étage : ${rooms.length} salles`}>
      <rect x="8" y="8" width={W - 16} height={H - 16} fill="#fff" stroke="#0f1b3d" strokeWidth="2.5" rx="2" />
      <g stroke="#0f1b3d" strokeWidth="1.2">
        {Array.from({ length: 6 }, (_, i) => (
          <line key={i} x1="14" y1={rows === 1 ? roomH + 16 + i * 8 : roomH + 16 + i * 8} x2="46" y2={rows === 1 ? roomH + 16 + i * 8 : roomH + 16 + i * 8} />
        ))}
      </g>
      <text x={W / 2 + 25} y={(rows === 1 ? roomH : roomH) + corridorH / 2 + 14} textAnchor="middle" fontSize="15" fill="#55627e" fontFamily="inherit">
        Couloir
      </text>
      {rooms.map((r, i) => {
        const rowIdx = Math.floor(i / perRow);
        const col = i % perRow;
        const x = 52 + col * roomW;
        const y = rowIdx === 0 ? 8 : roomH + corridorH + 8;
        const hl = r.id === highlight;
        return (
          <g
            key={r.id}
            onClick={onSelect ? () => onSelect(r.id) : undefined}
            className={onSelect ? "cursor-pointer" : undefined}
            role={onSelect ? "button" : undefined}
            aria-label={onSelect ? `Salle ${r.name}, ${r.capacity} places` : undefined}
            tabIndex={onSelect ? 0 : undefined}
            onKeyDown={onSelect ? (e) => (e.key === "Enter" || e.key === " ") && onSelect(r.id) : undefined}
          >
            <rect x={x} y={y} width={roomW} height={roomH} fill={hl ? "#b9cffc" : "#e4ecfb"} stroke="#0f1b3d" strokeWidth="1.5" />
            <text x={x + roomW / 2} y={y + 32} textAnchor="middle" fontSize="15" fontWeight="700" fill="#0f1b3d">
              {r.name}
            </text>
            <text x={x + roomW / 2} y={y + 52} textAnchor="middle" fontSize="12" fill="#55627e">
              {r.capacity} places
            </text>
          </g>
        );
      })}
    </svg>
  );
}
