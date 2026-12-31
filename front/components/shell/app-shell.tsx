"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  GraduationCap,
  Images,
  Info,
  ListChecks,
  LoaderCircle,
  Lock,
  LogOut,
  Menu as MenuIcon,
  RotateCcw,
  Search,
  TriangleAlert,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { PHASES, SCREENS, findScreen, normalizePath, screenIndex, type Screen } from "@/lib/journey";
import { dismissToast, exportSimulation, hydrateFromStorage, importSimulation, resetDemo, setLastPath, showToast, useStore } from "@/lib/store";
import { useDoneCount, MILESTONES } from "@/lib/progress";
import { downloadText } from "@/lib/format";
import { useInbox } from "@/lib/inbox";
import { can, initSession, logout, useSession } from "@/lib/session";
import { AcceptInvitation, Login, Notice } from "@/components/live/login";
import { ConsoleApp } from "@/components/console/console";
import { typeCount } from "@/lib/org";
import { Avatar, Button, Modal, Tabs } from "@/components/ui";
import { InboxButtons } from "./bell";
import { NAV_BOTTOM, NAV_DISABLED, NAV_MESSAGES, NAV_TOP, groupsFor, isActive, type NavItem } from "./nav";

/** Écrans reliés à l'API. Les autres affichent des données fictives, et le disent. */
const LIVE = ["/auth/callback", "/", "/enseignant", "/enseignant/apercu", "/planification/campagne", "/planification/diagnostic", "/planification/propositions", "/planification/publication", "/exploitation/suivi", "/exploitation/changements", "/exploitation/presences", "/messagerie", "/configuration/utilisateurs", "/ressources/etudiants", "/ressources/enseignants", "/ressources/enseignants/nouveau", "/ressources/enseignants/import", "/ressources/matieres", "/ressources/affectations", "/configuration/identite", "/configuration/organisation", "/configuration/pedagogie", "/configuration/pedagogie/nouvelle-formation", "/configuration/infrastructures", "/configuration/infrastructures/salles-en-lot", "/configuration/infrastructures/salle", "/configuration/infrastructures/import", "/configuration/regles", "/maquettes"];

export function AppShell({ children }: { children: ReactNode }) {
  const session = useSession();
  const path = normalizePath(usePathname() || "/");
  useEffect(() => {
    void initSession();
  }, []);
  if (session.status === "loading")
    return (
      <p role="status" className="grid min-h-dvh place-items-center text-sm text-muted">
        <span className="flex items-center gap-2">
          <LoaderCircle aria-hidden className="size-4 animate-spin" /> Chargement…
        </span>
      </p>
    );
  if (session.status === "suspended") return <Notice title="Espace suspendu" text="Cet espace est temporairement fermé. Contactez votre administrateur." />;
  if (session.status === "down") return <Notice title="Serveur indisponible" text="Le serveur EduPlan ne répond pas. Vos données ne sont pas affectées." />;
  if (session.status === "anonymous") return path.replace(/\/$/, "") === "/invitation" ? <AcceptInvitation /> : <Login />;
  if (session.console) return <ConsoleApp />;
  return <Shell connected={session.status === "ready"}>{children}</Shell>;
}

function Shell({ children, connected }: { children: ReactNode; connected: boolean }) {
  const pathname = normalizePath(usePathname() || "/");
  const router = useRouter();
  const session = useSession();
  const [navOpen, setNavOpen] = useState(false);
  const [mockupOpen, setMockupOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const screen = findScreen(pathname);
  const hydrated = useStore((s) => s.hydrated);
  const rev = useStore((s) => s.rev);
  const teacherOnly = Boolean(session.me?.teacher && !session.me.permissions["organization.read"]);

  useEffect(() => {
    if (teacherOnly && !["/enseignant/", "/messagerie/"].includes(pathname)) router.replace("/enseignant/");
  }, [pathname, router, teacherOnly]);

  // Referme la navigation mobile et le panneau maquette à chaque changement d'écran.
  const [prevPath, setPrevPath] = useState(pathname);
  if (prevPath !== pathname) {
    setPrevPath(pathname);
    setNavOpen(false);
    setMockupOpen(false);
  }

  // Relit la simulation enregistrée dans le navigateur, une seule fois.
  useEffect(() => {
    hydrateFromStorage();
  }, []);

  // Mémorise le dernier écran du parcours, pour « Reprendre la simulation ».
  useEffect(() => {
    if (!hydrated) return;
    const full = window.location.pathname + window.location.search;
    if (findScreen(pathname)) setLastPath(full);
  }, [pathname, hydrated]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex min-h-dvh">
      <a href="#contenu" className="sr-only z-50 rounded-lg bg-white px-4 py-2 font-semibold focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Aller au contenu
      </a>

      {navOpen && <div aria-hidden className="fixed inset-0 z-30 bg-navy-950/50 lg:hidden" onClick={() => setNavOpen(false)} />}
      <Sidebar pathname={pathname} open={navOpen} onClose={() => setNavOpen(false)} />

      <div className="flex min-w-0 flex-1 flex-col lg:pl-[264px]">
        <Topbar
          pathname={pathname}
          screen={screen}
          onMenu={() => setNavOpen(true)}
          onMockup={() => setMockupOpen(true)}
          onSearch={() => setPaletteOpen(true)}
        />
        {/* Remonté après la relecture de la simulation : les formulaires repartent des données enregistrées. */}
        <main key={`simulation-${rev}`} id="contenu" className="flex-1 px-4 pb-6 pt-5 md:px-8">
          {connected && !LIVE.includes(pathname.replace(/(.)\/$/, "$1")) && (
            <p role="note" className="mb-5 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              Écran de démonstration, pas encore relié : les données affichées sont fictives et rien n&apos;est enregistré sur le serveur.
            </p>
          )}
          {children}
        </main>
      </div>

      <MockupDrawer key={screen?.href ?? "none"} screen={screen} open={mockupOpen} onClose={() => setMockupOpen(false)} />
      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
      <ToastHost />
    </div>
  );
}

/* ═══ Barre latérale ═════════════════════════════════════════ */

function Sidebar({ pathname, open, onClose }: { pathname: string; open: boolean; onClose: () => void }) {
  const org = useStore((s) => s.org);
  const session = useSession();
  const { messages } = useInbox();
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const teacherOnly = Boolean(session.me?.teacher && !session.me.permissions["organization.read"]);

  return (
    <aside
      className={cn(
        "no-print fixed inset-y-0 left-0 z-40 flex w-[264px] flex-col border-r border-white/5 bg-linear-to-b from-navy-950 via-navy-950 to-navy-900 text-navy-200 transition-transform duration-300 ease-soft lg:translate-x-0 lg:shadow-[8px_0_32px_-20px_rgb(7_21_52/0.55)]",
        open ? "translate-x-0 shadow-pop" : "-translate-x-full",
      )}
      aria-label="Navigation principale"
    >
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-white/10 px-5 pb-4 pt-5">
        <Link href="/" className="flex items-center gap-2.5 text-white">
          <span className="inline-flex size-10 items-center justify-center rounded-xl bg-linear-to-br from-brand-600 to-brand-800 shadow-button ring-1 ring-white/15">
            <GraduationCap aria-hidden className="size-6" />
          </span>
          <span>
            <span className="block text-xl font-extrabold leading-tight tracking-tight">EduPlan</span>
            <span className="block text-[11px] text-navy-200">Gestion académique</span>
          </span>
        </Link>
        <button type="button" onClick={onClose} className="inline-flex size-10 cursor-pointer items-center justify-center rounded-lg hover:bg-navy-800 lg:hidden" aria-label="Fermer la navigation">
          <X aria-hidden className="size-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4 [scrollbar-color:rgb(255_255_255/0.16)_transparent]">
        {(teacherOnly ? [{ label: "Mon espace enseignant", href: "/enseignant/", icon: GraduationCap, match: "/enseignant" }] : NAV_TOP).map((item) => (
          <NavLink key={item.href} item={item} active={isActive(pathname, item)} />
        ))}
        {can(session.me, "messages.use") && <NavLink item={NAV_MESSAGES} active={isActive(pathname, NAV_MESSAGES)} count={messages} />}

        {!teacherOnly && groupsFor(session.me?.permissions ?? null).map((g) => {
          const isCollapsed = collapsed.includes(g.label);
          const GIcon = g.icon;
          const groupActive = g.items.some((i) => isActive(pathname, i));
          return (
            <div key={g.label} className="pt-2">
              <button
                type="button"
                aria-expanded={!isCollapsed}
                onClick={() => setCollapsed((c) => (c.includes(g.label) ? c.filter((x) => x !== g.label) : [...c, g.label]))}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] font-semibold transition-colors",
                  groupActive ? "text-white" : "text-navy-200 hover:bg-navy-800 hover:text-white",
                )}
              >
                <GIcon aria-hidden className="size-5" />
                <span className="flex-1 text-left">{g.label}</span>
                <ChevronDown aria-hidden className={cn("size-4 transition-transform", isCollapsed && "-rotate-90")} />
              </button>
              {/* la hauteur s'anime ; « inert » retire les liens repliés du clavier */}
              <div className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-soft", isCollapsed ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]")} inert={isCollapsed}>
                <div className="overflow-hidden">
                  <div className="ml-5 mt-0.5 space-y-0.5 border-l border-white/10 pl-2">
                    {g.items.map((item) => (
                      <NavLink key={item.href} item={item} active={isActive(pathname, item)} small />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        {/* liens propres au prototype : hors de l'application connectée */}
        {!teacherOnly && !session.me && <div className="mt-3 border-t border-navy-800 pt-3">
          {NAV_BOTTOM.map((item) => (
            <NavLink key={item.href} item={item} active={isActive(pathname, item)} />
          ))}
          <p className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-navy-200/80">Hors maquettes</p>
          {NAV_DISABLED.map((label) => (
            <span
              key={label}
              aria-disabled
              title="Présent dans la navigation des maquettes, mais aucun écran n'a été dessiné."
              className="flex cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2 text-sm text-navy-200/70"
            >
              <Lock aria-hidden className="size-4" />
              {label}
            </span>
          ))}
        </div>}
      </nav>

      {session.status === "demo" && <SidebarProgress />}
      <div className="mx-3 mb-4 rounded-xl border border-navy-800 bg-navy-900 px-4 py-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-white">
          <span aria-hidden className="size-2 rounded-full bg-emerald-400" />
          {session.me ? session.me.tenant_name : "Groupe Marie-Albert"}
        </p>
        <p className="mt-1 text-xs text-navy-200">
          {session.me ? "Espace connecté" : `${typeCount(org, "Campus")} campus · ${typeCount(org, "Département")} départements · ${typeCount(org, "Filière")} filières`}
        </p>
      </div>
    </aside>
  );
}

function SidebarProgress() {
  const done = useDoneCount();
  const pct = Math.round((done / MILESTONES.length) * 100);
  return (
    <Link href="/#progression" className="mx-3 mb-2 block rounded-xl border border-navy-800 px-4 py-3 hover:bg-navy-900">
      <span className="flex items-center justify-between text-xs font-semibold text-white">
        <span>Progression de la simulation</span>
        <span>
          {done}/{MILESTONES.length}
        </span>
      </span>
      <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-navy-800" aria-hidden>
        <span className="block h-full rounded-full bg-emerald-400 transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </span>
    </Link>
  );
}

function NavLink({ item, active, small, count = 0 }: { item: NavItem; active: boolean; small?: boolean; count?: number }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex items-center gap-3 rounded-lg px-3",
        small ? "py-2 text-sm" : "py-2.5 text-[15px] font-semibold",
        active ? "bg-linear-to-r from-brand-600 to-brand-700 font-semibold text-white shadow-button" : "text-navy-200 hover:bg-white/8 hover:text-white",
      )}
    >
      <Icon aria-hidden className={cn("transition-transform duration-200 ease-soft group-hover:scale-110", small ? "size-4" : "size-5")} />
      {item.label}
      {count > 0 && <span className="ml-auto rounded-full bg-red-600 px-1.5 text-[11px] font-bold leading-4.5 text-white tabular-nums" aria-label={`${count} non lu${count > 1 ? "s" : ""}`}>{count}</span>}
    </Link>
  );
}

/* ═══ Barre supérieure ═══════════════════════════════════════ */

function Topbar({
  pathname,
  screen,
  onMenu,
  onMockup,
  onSearch,
}: {
  pathname: string;
  screen?: Screen;
  onMenu: () => void;
  onMockup: () => void;
  onSearch: () => void;
}) {
  const session = useSession();
  const teacherOnly = Boolean(session.me?.teacher && !session.me.permissions["organization.read"]);
  const i = screenIndex(pathname);
  const prev = i > 0 ? SCREENS[i - 1] : undefined;
  const next = i >= 0 && i < SCREENS.length - 1 ? SCREENS[i + 1] : i === -1 && pathname === "/" ? SCREENS[0] : undefined;
  const phase = screen ? PHASES.find((p) => p.id === screen.phase) : undefined;

  return (
    <header className="no-print sticky top-0 z-20 flex items-center gap-3 border-b border-line/80 bg-white/85 px-4 py-2.5 shadow-[0_4px_20px_-16px_rgb(15_27_61/0.35)] backdrop-blur-md md:px-8">
      <button type="button" onClick={onMenu} className="inline-flex size-11 cursor-pointer items-center justify-center rounded-lg text-ink hover:bg-brand-50 lg:hidden" aria-label="Ouvrir la navigation">
        <MenuIcon aria-hidden className="size-5" />
      </button>

      <button
        type="button"
        onClick={onSearch}
        className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg border border-line bg-surface px-3 text-left text-sm text-muted transition-colors hover:border-brand-200 md:max-w-md"
      >
        <Search aria-hidden className="size-4 shrink-0" />
        <span className="truncate">{session.me ? "Rechercher un écran…" : "Rechercher un écran du parcours…"}</span>
        <kbd className="ml-auto hidden rounded border border-line bg-white px-1.5 py-0.5 text-[11px] font-semibold text-muted sm:inline">Ctrl + K</kbd>
      </button>

      <div className="ml-auto flex items-center gap-2">
        {screen && !session.me && (
          <div className="hidden items-center gap-1 rounded-lg border border-line p-1 md:flex" aria-label="Parcours">
            {prev ? (
              <Link href={prev.href} title={`Précédent : ${prev.title}`} aria-label={`Écran précédent : ${prev.title}`} className="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-brand-50 hover:text-ink">
                <ArrowLeft aria-hidden className="size-4" />
              </Link>
            ) : (
              <span className="inline-flex size-8 items-center justify-center text-slate-300" aria-hidden>
                <ArrowLeft className="size-4" />
              </span>
            )}
            <span className="px-1.5 text-xs font-semibold text-muted">
              <span className="text-ink">{i + 1}</span> / {SCREENS.length}
              {phase && <span className="hidden xl:inline"> · {phase.label}</span>}
            </span>
            {next ? (
              <Link href={next.href} title={`Suivant : ${next.title}`} aria-label={`Écran suivant : ${next.title}`} className="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-brand-50 hover:text-ink">
                <ArrowRight aria-hidden className="size-4" />
              </Link>
            ) : (
              <span className="inline-flex size-8 items-center justify-center text-slate-300" aria-hidden>
                <ArrowRight className="size-4" />
              </span>
            )}
          </div>
        )}

        {screen && !session.me && (
          <Button variant="soft" size="sm" icon={Images} onClick={onMockup} className="min-h-10">
            <span className="hidden sm:inline">{screen.mockups.length > 0 ? "Voir la maquette" : "Maquette"}</span>
            {screen.mockups.length > 1 && <span className="rounded-full bg-brand-600 px-1.5 text-[11px] text-white">{screen.mockups.length}</span>}
          </Button>
        )}

        {session.me && <InboxButtons teacherOnly={teacherOnly} />}
        {session.me ? <AccountMenu email={session.me.email} /> : <SimulationMenu />}
      </div>
    </header>
  );
}

function AccountMenu({ email }: { email: string }) {
  return (
    <div className="flex items-center gap-2 border-l border-line pl-2 sm:pl-3">
      <span className="hidden sm:inline-flex">
        <Avatar name={email.split("@")[0].replace(/[._-]+/g, " ")} />
      </span>
      <span className="hidden max-w-48 truncate text-sm font-semibold text-ink md:block" title={email}>
        {email}
      </span>
      <Button size="sm" icon={LogOut} onClick={logout} aria-label="Se déconnecter">
        <span className="hidden sm:inline">Déconnexion</span>
      </Button>
    </div>
  );
}

/* ═══ Menu « simulation » (sous l'utilisateur) ═══════════════ */

function SimulationMenu() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [importError, setImportError] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const done = useDoneCount();

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const item = "flex w-full cursor-pointer items-center gap-2.5 px-4 py-2.5 text-left text-sm font-medium text-ink hover:bg-brand-50";

  return (
    <div ref={ref} className="relative border-l border-line pl-2 sm:pl-3">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-1.5 hover:bg-brand-50"
      >
        <Avatar name="Patrick Bika" />
        <span className="hidden text-left leading-tight sm:block">
          <span className="block text-sm font-bold text-ink">Patrick Bika</span>
          <span className="block text-xs text-muted">Administrateur</span>
        </span>
        <ChevronDown aria-hidden className="size-4 text-muted" />
      </button>
      {open && (
        <div role="menu" className="animate-menu absolute right-0 z-30 mt-1.5 w-72 origin-top-right overflow-hidden rounded-xl border border-line bg-white py-1 shadow-pop">
          <div className="border-b border-line px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">Simulation</p>
            <p className="mt-1 text-sm font-semibold text-ink">
              {done} / {MILESTONES.length} étapes accomplies
            </p>
            <p className="mt-0.5 text-xs text-muted">Enregistrée automatiquement dans ce navigateur.</p>
          </div>
          <button type="button" role="menuitem" className={item} onClick={() => (setOpen(false), router.push("/#progression"))}>
            <ListChecks aria-hidden className="size-4 text-brand-600" />
            Voir la progression
          </button>
          <button
            type="button"
            role="menuitem"
            className={item}
            onClick={() => {
              setOpen(false);
              downloadText(`simulation-eduplan-${new Date().toISOString().slice(0, 10)}.json`, exportSimulation(), "application/json;charset=utf-8");
              showToast("Simulation exportée en JSON.");
            }}
          >
            <Download aria-hidden className="size-4 text-brand-600" />
            Exporter la simulation
          </button>
          <button type="button" role="menuitem" className={item} onClick={() => (setOpen(false), setImportError(""), fileRef.current?.click())}>
            <Upload aria-hidden className="size-4 text-brand-600" />
            Importer une simulation
          </button>
          <button type="button" role="menuitem" className={cn(item, "border-t border-line text-red-700 hover:bg-red-50")} onClick={() => (setOpen(false), setConfirmReset(true))}>
            <RotateCcw aria-hidden className="size-4" />
            Réinitialiser la simulation
          </button>
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const err = importSimulation(await file.text());
          if (err) setImportError(err);
        }}
      />
      <Modal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="Réinitialiser la simulation ?"
        size="sm"
        footer={
          <>
            <Button onClick={() => setConfirmReset(false)}>Annuler</Button>
            <Button
              variant="danger"
              icon={RotateCcw}
              onClick={() => {
                setConfirmReset(false);
                resetDemo();
                router.push("/");
              }}
            >
              Réinitialiser
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          Toutes vos saisies (filières, salles, enseignants, corrections, publication, présences…) seront effacées et les
          données de départ rechargées. Exportez la simulation d&apos;abord si vous voulez la garder.
        </p>
      </Modal>
      <Modal open={!!importError} onClose={() => setImportError("")} title="Import impossible" size="sm" footer={<Button variant="primary" onClick={() => setImportError("")}>Fermer</Button>}>
        <p className="text-sm text-muted">{importError}</p>
      </Modal>
    </div>
  );
}

/* ═══ Panneau « maquette d'origine » ═════════════════════════ */

function MockupDrawer({ screen, open, onClose }: { screen?: Screen; open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState(0);
  const [zoom, setZoom] = useState(false);
  if (!screen) return null;
  const m = screen.mockups[Math.min(tab, screen.mockups.length - 1)];

  return (
    <Modal open={open} onClose={onClose} drawer size="xl" title="Maquette d'origine" description={screen.title}>
      {screen.mockups.length === 0 ? (
        <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
          <p>
            Aucune maquette ne couvre cet écran. Il a été <strong>déduit</strong> pour que le parcours reste continu, dans le
            même langage visuel que les écrans voisins.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {screen.mockups.length > 1 && (
            <Tabs
              label="Maquettes de cet écran"
              tabs={screen.mockups.map((x, i) => ({ id: String(i), label: x.title }))}
              value={String(tab)}
              onChange={(id) => {
                setTab(Number(id));
                setZoom(false);
              }}
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted">
              Fichier : <span className="font-medium text-ink">MAQUETTE/{m.source}</span>
            </p>
            <div className="flex gap-2">
              <Button size="sm" icon={zoom ? ZoomOut : ZoomIn} onClick={() => setZoom((z) => !z)}>
                {zoom ? "Ajuster à la largeur" : "Taille réelle"}
              </Button>
              <a href={`/maquettes/${m.slug}.webp`} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-[13px] font-semibold text-ink hover:bg-brand-50">
                <ExternalLink aria-hidden className="size-4" />
                Ouvrir
              </a>
            </div>
          </div>
          <div className={cn("rounded-xl border border-line bg-surface", zoom ? "overflow-auto" : "overflow-hidden")}>
            <Image
              src={`/maquettes/${m.slug}.webp`}
              alt={`Maquette d'origine : ${m.title}`}
              width={1672}
              height={941}
              className={zoom ? "h-auto max-w-none" : "h-auto w-full"}
              style={zoom ? { width: 1672 } : undefined}
              priority
            />
          </div>
          <p className="flex gap-2 text-[13px] text-muted">
            <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
            L&apos;écran reproduit le langage visuel et le contenu de la maquette, avec les données de démonstration du prototype.
          </p>
        </div>
      )}
    </Modal>
  );
}

/* ═══ Palette de recherche (Ctrl + K) ════════════════════════ */

/** Montée à chaque ouverture : son état repart donc à zéro. */
function CommandPalette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const { me } = useSession();

  const entries = useMemo(() => {
    const base: Array<{ href: string; title: string; summary: string; group: string; action?: () => void }> = me ? [
      { href: "/", title: "Accueil", summary: "Ce qu'il reste à faire", group: "Général" },
      ...(can(me, "messages.use") ? [{ href: NAV_MESSAGES.href, title: NAV_MESSAGES.label, summary: "", group: "Général" }] : []),
      ...groupsFor(me.permissions).flatMap((g) => g.items.map((i) => ({ href: i.href, title: i.label, summary: "", group: g.label }))),
    ] : [
      { href: "/", title: "Accueil — présentation du parcours", summary: "Les 4 phases et les 17 écrans", group: "Général" },
      { href: "/maquettes/", title: "Maquettes d'origine", summary: "Les 20 maquettes, en galerie", group: "Général" },
      ...SCREENS.map((s) => ({ href: s.href, title: s.title, summary: s.summary, group: PHASES.find((p) => p.id === s.phase)!.label })),
      { href: "/#progression", title: "Progression de la simulation", summary: "Les étapes accomplies et la suivante", group: "Simulation" },
      { href: "", title: "Réinitialiser la simulation", summary: "Effacer les saisies et revenir aux données de départ", group: "Simulation", action: resetDemo },
    ];
    const needle = q.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    if (!needle) return base;
    return base.filter((e) =>
      (e.title + " " + e.summary + " " + e.group).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(needle),
    );
  }, [q, me]);

  const go = (i: number) => {
    const e = entries[i];
    if (!e) return;
    onClose();
    if (e.action) e.action();
    else router.push(e.href);
  };

  return (
    <Modal open onClose={onClose} title="Aller à un écran" size="md">
      <div className="space-y-3">
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(entries.length - 1, a + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(0, a - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                go(active);
              }
            }}
            placeholder="Enseignants, diagnostic, salles…"
            aria-label="Rechercher un écran"
            className="w-full rounded-lg border border-line py-3 pl-9 pr-3 text-sm focus:border-brand-600 focus:outline-none focus:ring-3 focus:ring-brand-100"
          />
        </div>
        {entries.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">Aucun écran ne correspond à « {q} ».</p>
        ) : (
          <ul className="max-h-[50vh] space-y-0.5 overflow-y-auto" role="listbox" aria-label="Résultats">
            {entries.map((e, i) => (
              <li key={e.title} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(i)}
                  className={cn("flex w-full cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 text-left", i === active ? "bg-brand-50" : "hover:bg-surface")}
                >
                  {e.action ? <RotateCcw aria-hidden className="mt-0.5 size-4 text-muted" /> : <ArrowRight aria-hidden className="mt-0.5 size-4 text-muted" />}
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink">{e.title}</span>
                    <span className="block truncate text-xs text-muted">
                      {[e.group, e.summary].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

/* ═══ Notifications éphémères ════════════════════════════════ */

function ToastHost() {
  const toast = useStore((s) => s.toast);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!toast) return;
    // rouvert à chaque message : passe au-dessus d'une fenêtre ouverte entre-temps
    const h = host.current;
    if (h?.matches(":popover-open")) h.hidePopover();
    h?.showPopover?.();
    const t = setTimeout(() => dismissToast(toast.id), 4500);
    return () => clearTimeout(t);
  }, [toast]);
  const Icon = toast?.tone === "warning" ? TriangleAlert : toast?.tone === "info" ? Info : CheckCircle2;
  return (
    <div ref={host} popover="manual" aria-live="polite" className="no-print pointer-events-none fixed inset-x-0 bottom-20 top-auto z-50 m-0 flex w-full max-w-none justify-center overflow-visible border-0 bg-transparent p-0 px-4">
      {toast && (
        <div
          key={toast.id}
          className={cn(
            "animate-toast pointer-events-auto flex max-w-lg items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-pop",
            toast.tone === "warning" ? "bg-amber-700" : toast.tone === "info" ? "bg-navy-900" : "bg-emerald-700",
          )}
        >
          <Icon aria-hidden className="size-5 shrink-0" />
          <span>{toast.message}</span>
          <button type="button" onClick={() => dismissToast(toast.id)} className="-mr-1 inline-flex size-8 cursor-pointer items-center justify-center rounded-md hover:bg-white/15" aria-label="Fermer la notification">
            <X aria-hidden className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
}
