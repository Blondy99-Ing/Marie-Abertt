"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  useEdu,
  DAYS,
  SLOTS,
  descendants,
  conflicts,
  generateSchedule,
  OrgNode,
  NodeType,
  Teacher,
  Subject,
  Session,
  scheduleCoverage,
  campaignSubjects,
} from "@/lib/store";
import { workspaceImportSchema } from "@/lib/schemas";
import { nodePath, validateNodePlacement } from "@/lib/tree-rules";
import { AuthGate } from "@/components/auth-gate";
import { DatabaseBridge } from "@/components/database-bridge";
import {
  LayoutDashboard,
  Settings2,
  Network,
  Building2,
  School,
  MapPin,
  Layers3,
  Users,
  BookOpen,
  CalendarDays,
  Clock3,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Plus,
  ChevronRight,
  ChevronDown,
  Search,
  SlidersHorizontal,
  Play,
  Download,
  Upload,
  Save,
  Trash2,
  Pencil,
  Palette,
  RotateCcw,
  ArrowRight,
  ArrowLeft,
  Check,
  Lock,
  Unlock,
  FileSpreadsheet,
  FileText,
  Eye,
  Send,
  Menu,
  X,
  Info,
  GraduationCap,
  Grid3X3,
  ClipboardList,
  RefreshCw,
  Copy,
  BarChart3,
  Archive,
  FolderOpen,
  Mail,
  Phone,
  Star,
  MoreVertical,
  Filter,
  BriefcaseBusiness,
} from "lucide-react";
const PAGES = [
  { id: "dashboard", name: "Vue d’ensemble", icon: LayoutDashboard },
  { id: "organization", name: "Fiche établissement", icon: Building2 },
  { id: "tree", name: "Organisation académique", icon: Network },
  { id: "rules", name: "Règles de fonctionnement", icon: SlidersHorizontal },
  { id: "academics", name: "Années, classes et groupes", icon: GraduationCap },
  { id: "teachers", name: "Enseignants", icon: Users },
  { id: "rooms", name: "Campus et infrastructures", icon: School },
  { id: "subjects", name: "Programmes et matières", icon: BookOpen },
  { id: "availability", name: "Disponibilités et charges", icon: Clock3 },
  { id: "assignments", name: "Affectations pédagogiques", icon: Layers3 },
  { id: "workloads", name: "Charges horaires", icon: BarChart3 },
  { id: "planning-dashboard", name: "Tableau de bord planning", icon: LayoutDashboard },
  { id: "campaign", name: "Campagnes", icon: CalendarDays },
  {
    id: "constraints",
    name: "Diagnostic et contraintes",
    icon: SlidersHorizontal,
  },
  { id: "generate", name: "Génération", icon: Play },
  { id: "calendar", name: "Calendriers", icon: Grid3X3 },
  { id: "conflicts", name: "Contrôle qualité", icon: AlertTriangle },
  { id: "publish", name: "Validation et publication", icon: ShieldCheck },
  { id: "operations", name: "Suivi et changements", icon: RefreshCw },
  { id: "theme", name: "Studio visuel", icon: Palette },
];
const NAV_GROUPS = [
  {
    label: "CONFIGURATION ÉTABLISSEMENT",
    pages: ["dashboard", "organization", "tree", "rooms", "rules"],
  },
  {
    label: "ORGANISATION PÉDAGOGIQUE",
    pages: ["academics", "subjects"],
  },
  {
    label: "RESSOURCES & AFFECTATIONS",
    pages: ["teachers", "availability", "assignments", "workloads"],
  },
  {
    label: "PLANIFICATION",
    pages: [
      "planning-dashboard",
      "campaign",
      "constraints",
      "generate",
      "calendar",
      "conflicts",
      "publish",
      "operations",
    ],
  },
  { label: "ADMINISTRATION", pages: ["theme"] },
];
const TYPES: { id: NodeType; label: string }[] = [
  { id: "groupe", label: "Groupe / Réseau" },
  { id: "etablissement", label: "Établissement" },
  { id: "campus", label: "Campus" },
  { id: "departement", label: "Département" },
  { id: "filiere", label: "Filière" },
  { id: "niveau", label: "Niveau" },
  { id: "classe", label: "Classe / Groupe" },
  { id: "autre", label: "Autre" },
];
const names = (items: { id: string; name: string }[], id: string) =>
  items.find((x) => x.id === id)?.name || "Non renseigné";
const Field = ({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) => (
  <label className="field">
    <span>{label}</span>
    {children}
    {hint && <small>{hint}</small>}
  </label>
);
const Card = ({
  title,
  icon: Icon,
  children,
  extra,
  className = "",
}: {
  title: string;
  icon?: any;
  children: React.ReactNode;
  extra?: React.ReactNode;
  className?: string;
}) => (
  <section className={"card " + className}>
    <div className="card-head">
      <h3>
        {Icon && <Icon size={20} />} {title}
      </h3>
      {extra}
    </div>
    <div className="card-body">{children}</div>
  </section>
);
const Btn = ({
  children,
  onClick,
  kind = "primary",
  disabled = false,
}: {
  children: React.ReactNode;
  onClick: () => void;
  kind?: "primary" | "secondary" | "danger" | "ghost";
  disabled?: boolean;
}) => (
  <button
    type="button"
    className={"btn " + kind}
    onClick={onClick}
    disabled={disabled}
  >
    {children}
  </button>
);
function Tree({
  parent = null,
  depth = 0,
  compact = false,
}: {
  parent?: string | null;
  depth?: number;
  compact?: boolean;
}) {
  const nodes = useEdu((s) => s.nodes),
    selected = useEdu((s) => s.selectedNode),
    setSelected = useEdu((s) => s.setSelectedNode);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  return (
    <div className="tree">
      {nodes
        .filter((n) => n.parentId === parent)
        .map((n) => {
          const hasChildren = nodes.some((x) => x.parentId === n.id);
          return (
            <div key={n.id}>
              <div
                className={"tree-node " + (selected === n.id ? "selected" : "")}
                style={{ paddingLeft: 10 + depth * 18 }}
              >
                <button
                  className="icon-button"
                  onClick={() =>
                    setCollapsed((a) =>
                      a.includes(n.id)
                        ? a.filter((x) => x !== n.id)
                        : [...a, n.id],
                    )
                  }
                >
                  {hasChildren ? (
                    collapsed.includes(n.id) ? (
                      <ChevronRight size={14} />
                    ) : (
                      <ChevronDown size={14} />
                    )
                  ) : (
                    <span style={{ width: 14 }} />
                  )}
                </button>
                <button
                  className="tree-select"
                  onClick={() => setSelected(n.id)}
                >
                  <span className="tree-symbol">
                    {n.type === "campus"
                      ? "⌖"
                      : n.type === "groupe"
                        ? "▣"
                        : n.type === "etablissement"
                          ? "▥"
                          : "▱"}
                  </span>
                  {n.name}
                </button>
                <span className="muted small">{compact ? "" : n.code}</span>
              </div>
              {!collapsed.includes(n.id) && (
                <Tree parent={n.id} depth={depth + 1} compact={compact} />
              )}
            </div>
          );
        })}
    </div>
  );
}
function App() {
  const store = useEdu();
  const [ready, setReady] = useState(false),
    [sidebar, setSidebar] = useState(true),
    [toast, setToast] = useState("");
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => setReady(true), []);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(""), 3500);
      return () => clearTimeout(t);
    }
  }, [toast]);
  const page = PAGES.find((x) => x.id === store.page);
  const go = (id: string) => {
    store.setPage(id);
    if (window.innerWidth <= 900) setSidebar(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const notify = (s: string) => setToast(s);
  const exportJSON = () => {
    const data = {
      nodes: store.nodes,
      teachers: store.teachers,
      subjects: store.subjects,
      rooms: store.rooms,
      sessions: store.sessions,
      campaign: store.campaign,
      theme: store.theme,
      published: store.published,
      approvalStatus: store.approvalStatus,
      reviewComment: store.reviewComment,
      versions: store.versions,
      changeRequests: store.changeRequests,
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "eduplan-simulation.json";
    a.click();
    URL.revokeObjectURL(url);
  };
  const importJSON = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const obj = workspaceImportSchema.parse(JSON.parse(await f.text()));
      store.load(obj);
      notify("Simulation importée et validée avec succès");
    } catch {
      notify("Fichier JSON invalide ou incompatible");
    }
    e.target.value = "";
  };
  if (!ready)
    return <div className="loading">Chargement d’EduPlan Studio…</div>;
  return (
    <div
      className={"app " + (store.theme.compact ? "compact" : "")}
      style={
        {
          "--primary": store.theme.primary,
          "--nav": store.theme.nav,
          "--radius": store.theme.radius + "px",
          fontFamily: store.theme.font,
        } as React.CSSProperties
      }
    >
      <aside className={"sidebar " + (!sidebar ? "closed" : "")}>
        <div className="logo">
          <GraduationCap size={36} />
          <div>
            <strong>{store.theme.brand}</strong>
            <small>Institut Marie-Albert</small>
          </div>
        </div>
        <div className="sidebar-content">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="side-label">{group.label}</div>
              {group.pages.map((id) => {
                const p = PAGES.find((x) => x.id === id)!;
                const Icon = p.icon;
                return (
                  <button
                    key={p.id}
                    className={
                      "nav-item " + (store.page === p.id ? "active" : "")
                    }
                    aria-current={store.page === p.id ? "page" : undefined}
                    onClick={() => go(p.id)}
                  >
                    <Icon size={18} />
                    <span>{p.name}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div className="sidebar-footer">
          <span className="status-dot" /> Mode démonstration <small>v1.0</small>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <div className="top-left">
            <button
              className="icon-button"
              aria-label="Ouvrir la navigation"
              aria-expanded={sidebar}
              onClick={() => setSidebar(!sidebar)}
            >
              <Menu size={21} />
            </button>
            <div className="breadcrumbs">
              EduPlan <ChevronRight size={14} />{" "}
              {page?.name || "Tableau de bord"}
            </div>
          </div>
          <div className="top-right">
            <span className="demo-tag">SIMULATION LOCALE</span>
            <button
              className="icon-button"
              aria-label="Exporter la simulation"
              title="Exporter la simulation"
              onClick={exportJSON}
            >
              <Download size={19} />
            </button>
            <button
              className="icon-button"
              aria-label="Importer une simulation"
              title="Importer une simulation"
              onClick={() => file.current?.click()}
            >
              <Upload size={19} />
            </button>
            <input
              ref={file}
              type="file"
              accept="application/json"
              hidden
              onChange={importJSON}
            />
            <div className="avatar">PB</div>
            <div className="profile">
              <b>Administrateur</b>
              <small>Marie-Albert</small>
            </div>
          </div>
        </header>
        <main className="content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">ESPACE DE GESTION ACADÉMIQUE</div>
              <h1>
                {store.page === "dashboard"
                  ? "Bienvenue dans EduPlan"
                  : page?.name}
              </h1>
              <p>
                {store.page === "dashboard"
                  ? "Configurez votre établissement et simulez la planification de bout en bout."
                  : "Un environnement de démonstration interactif avec sauvegarde automatique dans votre navigateur."}
              </p>
            </div>
            <div className="heading-actions">
              <Btn kind="secondary" onClick={() => go("theme")}>
                <Palette size={16} /> Personnaliser
              </Btn>
              <Btn onClick={() => go("campaign")}>
                <Plus size={16} /> Nouvelle planification
              </Btn>
            </div>
          </div>
          {store.page === "dashboard" && <Dashboard go={go} />}
          {store.page === "organization" && (
            <Organization go={go} notify={notify} />
          )}
          {store.page === "tree" && <OrganizationTree notify={notify} />}
          {store.page === "teachers" && <Teachers notify={notify} />}
          {store.page === "rooms" && <Rooms notify={notify} />}
          {store.page === "rules" && <RulesPage notify={notify} />}
          {store.page === "academics" && <AcademicsPage notify={notify} />}
          {store.page === "subjects" && <Subjects notify={notify} />}
          {store.page === "availability" && <Availability />}
          {store.page === "assignments" && <Assignments notify={notify} />}
          {store.page === "workloads" && <Workloads />}
          {store.page === "planning-dashboard" && <PlanningDashboard go={go} />}
          {store.page === "campaign" && <CampaignPage go={go} />}
          {store.page === "constraints" && <Constraints go={go} />}
          {store.page === "generate" && <Generate go={go} notify={notify} />}
          {store.page === "calendar" && <Calendar notify={notify} />}
          {store.page === "conflicts" && <Conflicts go={go} />}
          {store.page === "publish" && <Publish notify={notify} />}{" "}
          {store.page === "operations" && <Operations notify={notify} />}
          {store.page === "theme" && <ThemeStudio notify={notify} />}
        </main>
      </div>
      {toast && (
        <div className="toast">
          <Info size={18} />
          {toast}
        </div>
      )}
    </div>
  );
}
function Dashboard({ go }: { go: (p: string) => void }) {
  const s = useEdu();
  const stats = [
    ["Entités", s.nodes.length, Network],
    ["Enseignants", s.teachers.length, Users],
    ["Matières", s.subjects.length, BookOpen],
    ["Séances générées", s.sessions.length, CalendarDays],
  ] as const;
  const setup = [
    {
      id: "organization",
      name: "Informations de l’établissement",
      done: s.nodes.some((n) => n.type === "etablissement"),
    },
    { id: "tree", name: "Structure et groupes", done: s.nodes.length > 2 },
    { id: "teachers", name: "Enseignants", done: s.teachers.length > 0 },
    { id: "subjects", name: "Matières", done: s.subjects.length > 0 },
    { id: "rooms", name: "Salles", done: s.rooms.length > 0 },
    {
      id: "availability",
      name: "Disponibilités et affectations",
      done: s.teachers.length > 0 && s.subjects.length > 0,
    },
  ];
  const complete = setup.filter((x) => x.done).length;
  return (
    <>
      <div className="stats">
        {stats.map(([name, value, Icon]) => (
          <div className="stat" key={name}>
            <div className="stat-icon">
              <Icon size={23} />
            </div>
            <div>
              <span>{name}</span>
              <strong>{value}</strong>
            </div>
          </div>
        ))}
      </div>
      <div className="two-col">
        <Card title="Mise en service de l’établissement" icon={ClipboardList}>
          <p className="muted">
            Configurez à votre rythme. Chaque rubrique est indépendante et reste
            modifiable. {complete} sur {setup.length} rubriques renseignées dans
            la démonstration.
          </p>
          <div
            className="progress"
            role="progressbar"
            aria-label="Progression de la mise en service"
            aria-valuemin={0}
            aria-valuemax={setup.length}
            aria-valuenow={complete}
          >
            <i style={{ width: (complete / setup.length) * 100 + "%" }} />
          </div>
          <div className="task-list">
            {setup.map((item) => (
              <button
                className="task"
                key={item.id}
                onClick={() => go(item.id)}
              >
                <span className="task-number">
                  {item.done ? <Check size={16} /> : <ChevronRight size={16} />}
                </span>
                <span>{item.name}</span>
                <small>{item.done ? "Renseigné" : "À compléter"}</small>
                <ChevronRight size={17} />
              </button>
            ))}
          </div>
          <p className="muted small">
            Les indicateurs reflètent la présence de données fictives, pas une
            validation exhaustive de leur qualité.
          </p>
        </Card>
        <div className="stack">
          <Card title="Mes actions" icon={ClipboardList}>
            <p className="muted">
              {s.published
                ? "Un planning est publié. Vous pouvez consulter son calendrier et préparer une nouvelle campagne."
                : s.sessions.length
                  ? "Un planning de démonstration est prêt à être contrôlé et validé."
                  : "Vous pouvez préparer une campagne à partir des données existantes."}
            </p>
            <div className="button-row">
              <Btn
                onClick={() => go(s.sessions.length ? "calendar" : "campaign")}
              >
                {s.sessions.length
                  ? "Ouvrir le planning"
                  : "Préparer une campagne"}
              </Btn>
              <Btn kind="secondary" onClick={() => go("conflicts")}>
                Contrôler les conflits
              </Btn>
            </div>
          </Card>
          <Card title="État de la planification" icon={BarChart3}>
            <div className="progress-row">
              <span>Structure</span>
              <b>{s.nodes.length ? "Renseignée" : "À compléter"}</b>
            </div>
            <div className="progress">
              <i style={{ width: s.nodes.length ? "100%" : "0%" }} />
            </div>
            <div className="progress-row">
              <span>Ressources</span>
              <b>
                {s.teachers.length && s.subjects.length
                  ? "Renseignées"
                  : "À compléter"}
              </b>
            </div>
            <div className="progress">
              <i
                style={{
                  width:
                    s.teachers.length && s.subjects.length ? "100%" : "30%",
                }}
              />
            </div>
            <div className="progress-row">
              <span>Planning</span>
              <b>
                {s.published
                  ? "Publié"
                  : s.sessions.length
                    ? "Brouillon"
                    : "Non généré"}
              </b>
            </div>
            <div className="progress">
              <i
                style={{
                  width: s.published
                    ? "100%"
                    : s.sessions.length
                      ? "65%"
                      : "0%",
                }}
              />
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
// Visualisation récursive : le graphe se redessine dès qu'un nœud change dans Zustand.
function VisualHierarchy({
  nodes,
  selected,
  onSelect,
  previewId,
}: {
  nodes: OrgNode[];
  selected?: string;
  onSelect?: (id: string) => void;
  previewId?: string;
}) {
  const roots = nodes.filter(
    (n) => !n.parentId || !nodes.some((p) => p.id === n.parentId),
  );
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const render = (n: OrgNode, seen: Set<string>): React.ReactNode => {
    if (seen.has(n.id)) return null;
    const children = nodes.filter((x) => x.parentId === n.id),
      open = expanded[n.id] !== false;
    return (
      <li key={n.id}>
        <div
          className={
            "hierarchy-item " +
            (selected === n.id ? "current " : "") +
            (previewId === n.id ? "draft" : "")
          }
        >
          {children.length > 0 ? (
            <button
              className="hierarchy-toggle"
              onClick={() => setExpanded((v) => ({ ...v, [n.id]: !open }))}
              aria-label={open ? "Replier" : "Déplier"}
            >
              {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
          ) : (
            <span className="hierarchy-toggle placeholder" />
          )}
          <button className="hierarchy-select" onClick={() => onSelect?.(n.id)}>
            <span className={"hierarchy-icon type-" + n.type}>
              {n.type === "campus" ? (
                <MapPin size={17} />
              ) : n.type === "classe" ? (
                <Users size={17} />
              ) : n.type === "groupe" || n.type === "etablissement" ? (
                <Building2 size={17} />
              ) : (
                <Layers3 size={17} />
              )}
            </span>
            <span className="hierarchy-name">
              {n.name}
              <small>
                {TYPES.find((t) => t.id === n.type)?.label}
                {previewId === n.id ? " · aperçu avant création" : ""}
              </small>
            </span>
          </button>
          <span className="hierarchy-count">{children.length || ""}</span>
        </div>
        {open && children.length > 0 && (
          <ul>{children.map((x) => render(x, new Set([...seen, n.id])))}</ul>
        )}
      </li>
    );
  };
  return (
    <div className="hierarchy-canvas">
      <div className="hierarchy-caption">
        <Network size={16} /> Structure en temps réel{" "}
        <span>{nodes.length} entités</span>
      </div>
      <ul className="hierarchy-roots">
        {roots.map((n) => render(n, new Set()))}
      </ul>
      {!nodes.length && (
        <div className="empty">Commencez par créer une entité racine.</div>
      )}
    </div>
  );
}
function Organization({
  go,
  notify,
}: {
  go: (p: string) => void;
  notify: (s: string) => void;
}) {
  const s = useEdu(),
    [type, setType] = useState<NodeType>("etablissement"),
    [name, setName] = useState(""),
    [code, setCode] = useState(""),
    [parent, setParent] = useState("root"),
    [city, setCity] = useState("Douala"),
    [description, setDescription] = useState("");
  const add = () => {
    if (!name.trim()) {
      notify("Renseignez le nom de l’entité");
      return;
    }
    s.addNode({
      name,
      code: code || name.slice(0, 3).toUpperCase(),
      type,
      parentId: parent || null,
      city,
      description,
    });
    setName("");
    setCode("");
    notify("Entité créée : visible dans la structure");
    s.setWizard(1);
    go("tree");
  };
  return (
    <>
      <div className="wizard-head">
        {[
          "Informations générales",
          "Paramètres académiques",
          "Règles et héritage",
          "Confirmation",
        ].map((x, i) => (
          <button
            key={x}
            onClick={() => s.setWizard(i + 1)}
            className={s.wizard === i + 1 ? "active" : ""}
          >
            <span>{i + 1}</span>
            {x}
          </button>
        ))}
      </div>
      <div className="wizard-live">
        <div>
          <b>
            <Network size={17} /> Arborescence de l'établissement — aperçu en
            direct
          </b>
          <p>
            La nouvelle entité apparaît en pointillés sous son parent avant
            confirmation. Modifiez le nom ou le parent pour voir la structure
            évoluer.
          </p>
        </div>
        <VisualHierarchy
          nodes={[
            ...s.nodes,
            ...(name.trim()
              ? [
                  {
                    id: "__preview",
                    parentId: parent || null,
                    type,
                    name,
                    code: code || "NOUVEAU",
                    city,
                    description,
                  } as OrgNode,
                ]
              : []),
          ]}
          selected="__preview"
          previewId="__preview"
        />
        <div className="wizard-live-actions">
          <Btn kind="secondary" onClick={() => go("tree")}>
            <Network size={15} /> Ouvrir l'explorateur complet
          </Btn>
        </div>
      </div>
      {s.wizard === 1 && (
        <div className="two-col">
          <Card title="Créer un groupe / établissement" icon={Building2}>
            <div className="type-cards">
              {TYPES.slice(0, 4).map((t) => (
                <button
                  key={t.id}
                  className={"type-card " + (type === t.id ? "selected" : "")}
                  onClick={() => setType(t.id)}
                >
                  <Building2 size={21} />
                  {t.label}
                </button>
              ))}
            </div>
            <div className="form-grid">
              <Field label="Nom de l'entité *">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex. Institut Marie-Albert"
                />
              </Field>
              <Field label="Code">
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="IMA"
                />
              </Field>
              <Field label="Entité parente">
                <select
                  value={parent}
                  onChange={(e) => setParent(e.target.value)}
                >
                  <option value="">Aucune (racine)</option>
                  {s.nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Ville">
                <input value={city} onChange={(e) => setCity(e.target.value)} />
              </Field>
            </div>
            <Field label="Description">
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Présentation de l'entité…"
              />
            </Field>
            <div className="button-row end">
              <Btn onClick={() => s.setWizard(2)}>
                Suivant <ArrowRight size={16} />
              </Btn>
            </div>
          </Card>
          <Card title="Aperçu de la structure" icon={Network}>
            <Tree compact />
            <div className="hint">
              Chaque entité peut contenir autant de niveaux de sous-entités que
              nécessaire.
            </div>
          </Card>
        </div>
      )}
      {s.wizard === 2 && (
        <div className="two-col">
          <Card title="Paramètres académiques" icon={CalendarDays}>
            <div className="form-grid">
              <Field label="Année académique">
                <input defaultValue="2026 – 2027" />
              </Field>
              <Field label="Organisation">
                <select defaultValue="sem">
                  <option value="sem">Semestrielle</option>
                  <option>Trimestrielle</option>
                  <option>Annuelle</option>
                  <option>Personnalisée</option>
                </select>
              </Field>
              <Field label="Début">
                <input type="date" defaultValue="2026-09-15" />
              </Field>
              <Field label="Fin">
                <input type="date" defaultValue="2027-07-31" />
              </Field>
              <Field label="Durée de séance">
                <select>
                  <option>2 heures</option>
                  <option>1 heure</option>
                  <option>3 heures</option>
                </select>
              </Field>
              <Field label="Jours ouvrables">
                <input defaultValue="Lundi – Vendredi" />
              </Field>
            </div>
            <div className="button-row end">
              <Btn onClick={() => s.setWizard(3)}>
                Suivant <ArrowRight size={16} />
              </Btn>
            </div>
          </Card>
          <Card title="Créneaux par défaut" icon={Clock3}>
            {SLOTS.map((x, i) => (
              <div className="list-line" key={x}>
                <span>Créneau {i + 1}</span>
                <b>{x}</b>
                <span className="pill success">Actif</span>
              </div>
            ))}
            <p className="hint">
              Ces valeurs illustratives pourront être remplacées par des
              créneaux propres à chaque campus.
            </p>
          </Card>
        </div>
      )}
      {s.wizard === 3 && (
        <div className="two-col">
          <Card title="Règles et héritage" icon={Layers3}>
            <p className="muted">
              Une entité hérite des paramètres de son parent, sauf
              personnalisation explicite.
            </p>
            {[
              "Année académique",
              "Périodes",
              "Créneaux horaires",
              "Jours ouvrables",
              "Durée des cours",
              "Options pédagogiques",
            ].map((x, i) => (
              <div className="list-line" key={x}>
                <b>{x}</b>
                <select defaultValue={i === 1 ? "custom" : "inherit"}>
                  <option value="inherit">Hériter</option>
                  <option value="custom">Personnaliser</option>
                </select>
              </div>
            ))}
            <div className="button-row end">
              <Btn onClick={() => s.setWizard(4)}>
                Suivant <ArrowRight size={16} />
              </Btn>
            </div>
          </Card>
          <Card title="Contraintes fondamentales" icon={ShieldCheck}>
            {[
              "Aucun chevauchement enseignant",
              "Aucun chevauchement salle",
              "Aucun chevauchement de groupe",
              "Respect des indisponibilités strictes",
            ].map((x) => (
              <div className="list-line" key={x}>
                <CheckCircle2 size={18} color="#16a56a" />
                <span>{x}</span>
                <Lock size={15} />
              </div>
            ))}
            <div className="hint">
              Les contraintes de sécurité de planification ne peuvent pas être
              désactivées.
            </div>
          </Card>
        </div>
      )}
      {s.wizard === 4 && (
        <div className="two-col">
          <Card title="Récapitulatif et confirmation" icon={CheckCircle2}>
            <div className="summary-box">
              <CheckCircle2 size={26} color="#16a56a" />
              <div>
                <b>Configuration prête</b>
                <p>Vérifiez les informations avant la création.</p>
              </div>
            </div>
            <div className="list-line">
              <span>Type</span>
              <b>{TYPES.find((x) => x.id === type)?.label}</b>
            </div>
            <div className="list-line">
              <span>Nom</span>
              <b>{name || "Nouvelle entité"}</b>
            </div>
            <div className="list-line">
              <span>Parent</span>
              <b>{names(s.nodes, parent) || "Racine"}</b>
            </div>
            <div className="list-line">
              <span>Année académique</span>
              <b>2026 – 2027</b>
            </div>
            <div className="button-row end">
              <Btn kind="secondary" onClick={() => s.setWizard(1)}>
                Modifier
              </Btn>
              <Btn onClick={add}>
                <Check size={16} /> Créer l'entité
              </Btn>
            </div>
          </Card>
          <Card title="Arborescence actuelle" icon={Network}>
            <Tree compact />
            <Btn kind="secondary" onClick={() => go("tree")}>
              Gérer l'arborescence <ArrowRight size={15} />
            </Btn>
          </Card>
        </div>
      )}
    </>
  );
}
function OrganizationTree({ notify }: { notify: (s: string) => void }) {
  const s = useEdu(),
    node = s.nodes.find((n) => n.id === s.selectedNode);
  const [name, setName] = useState(""),
    [code, setCode] = useState(""),
    [type, setType] = useState<NodeType>("departement"),
    [search, setSearch] = useState(""),
    [mode, setMode] = useState<"arbre" | "liste">("arbre");
  useEffect(() => {
    setName("");
    setCode("");
  }, [s.selectedNode]);
  const add = () => {
    if (!name.trim()) {
      notify("Saisissez le nom du sous-groupe");
      return;
    }
    const nextCode = code.trim() || name.slice(0, 3).toUpperCase();
    const error = validateNodePlacement(s.nodes, {
      id: "__new",
      parentId: node?.id || null,
      code: nextCode,
    });
    if (error) {
      notify(error);
      return;
    }
    s.addNode({
      name: name.trim(),
      code: nextCode,
      type,
      parentId: node?.id || null,
      inheritance: "herite",
    });
    setName("");
    setCode("");
    notify("Branche ajoutée à l’arborescence en temps réel");
  };
  return (
    <div className="structure-layout">
      <div className="structure-topline">
        <div>
          <h2>Structure de votre organisation</h2>
          <p>
            Construisez des groupes, sous-groupes et sous-groupes imbriqués sans
            limite de profondeur.
          </p>
        </div>
        <div className="structure-modes">
          <button
            className={mode === "arbre" ? "active" : ""}
            onClick={() => setMode("arbre")}
          >
            <Network size={16} /> Vue arborescente
          </button>
          <button
            className={mode === "liste" ? "active" : ""}
            onClick={() => setMode("liste")}
          >
            <Layers3 size={16} /> Liste
          </button>
        </div>
      </div>
      <div className="structure-grid">
        <section className="structure-panel structure-main">
          <div className="structure-panel-head">
            <h3>
              <Network size={19} /> Arborescence interactive
            </h3>
            <span className="pill">{s.nodes.length} entités</span>
          </div>
          <div className="structure-search">
            <Search size={17} />
            <input
              placeholder="Rechercher un groupe, un campus, une filière…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {search ? (
            <div className="task-list">
              {s.nodes
                .filter(
                  (n) =>
                    n.name.toLowerCase().includes(search.toLowerCase()) ||
                    n.code.toLowerCase().includes(search.toLowerCase()),
                )
                .map((n) => (
                  <button
                    className="task"
                    key={n.id}
                    onClick={() => {
                      s.setSelectedNode(n.id);
                      setSearch("");
                    }}
                  >
                    <Layers3 size={16} />
                    {n.name}
                    <small>
                      {nodePath(s.nodes, n.id)
                        .map((x) => x.name)
                        .join(" › ")}
                    </small>
                    <ChevronRight size={15} />
                  </button>
                ))}
            </div>
          ) : mode === "arbre" ? (
            <VisualHierarchy
              nodes={s.nodes.filter((n) => !n.archived)}
              selected={s.selectedNode}
              onSelect={s.setSelectedNode}
            />
          ) : (
            <div className="task-list">
              {s.nodes
                .filter((n) => !n.archived)
                .map((n) => (
                  <button
                    key={n.id}
                    className="task"
                    onClick={() => s.setSelectedNode(n.id)}
                  >
                    {n.name}
                    <small>
                      ← {names(s.nodes, n.parentId || "") || "Racine"}
                    </small>
                    <ChevronRight size={15} />
                  </button>
                ))}
            </div>
          )}
          <div className="structure-help">
            <CheckCircle2 size={16} /> Cliquez sur une entité pour l'éditer ou
            lui ajouter une sous-entité. Chaque ajout apparaît immédiatement
            dans l'arbre.
          </div>
        </section>
        <div className="structure-side">
          <Card title="Ajouter un groupe / sous-groupe" icon={Plus}>
            <div className="parent-indicator">
              <span>Entité parente sélectionnée</span>
              <b>{node?.name || "Racine (nouveau groupe)"}</b>
            </div>
            <Field label="Nom de la nouvelle entité *">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex. Département Informatique"
              />
            </Field>
            <Field label="Type d'entité">
              <select
                value={type}
                onChange={(e) => setType(e.target.value as NodeType)}
              >
                {TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Code">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="INFO"
              />
            </Field>
            <div className="live-mini-preview">
              <span>Aperçu de la nouvelle branche</span>
              <div>
                {node?.name || "Racine"}
                <div className="mini-child">
                  <Plus size={14} />
                  {name.trim() || "Nouvelle sous-entité"}
                </div>
              </div>
            </div>
            <Btn onClick={add}>
              <Plus size={16} /> Créer et afficher dans l'arbre
            </Btn>
          </Card>
          <Card title="Propriétés de l'entité sélectionnée" icon={Settings2}>
            {node ? (
              <>
                <div className="entity-title">
                  <div className="entity-icon">
                    <Building2 />
                  </div>
                  <div>
                    <h2>{node.name}</h2>
                    <p>
                      {TYPES.find((t) => t.id === node.type)?.label} ·{" "}
                      {node.code}
                    </p>
                  </div>
                </div>
                <div className="form-grid">
                  <Field label="Nom">
                    <input
                      key={node.id + "name"}
                      defaultValue={node.name}
                      onBlur={(e) =>
                        s.updateNode(node.id, { name: e.target.value })
                      }
                    />
                  </Field>
                  <Field label="Code">
                    <input
                      key={node.id + "code"}
                      defaultValue={node.code}
                      onBlur={(e) => {
                        const error = validateNodePlacement(s.nodes, {
                          ...node,
                          code: e.target.value,
                        });
                        error
                          ? notify(error)
                          : s.updateNode(node.id, { code: e.target.value });
                      }}
                    />
                  </Field>
                  <Field label="Type">
                    <select
                      value={node.type}
                      onChange={(e) =>
                        s.updateNode(node.id, {
                          type: e.target.value as NodeType,
                        })
                      }
                    >
                      {TYPES.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Déplacer sous">
                    <select
                      value={node.parentId || ""}
                      onChange={(e) => {
                        const parentId = e.target.value || null;
                        const error = validateNodePlacement(s.nodes, {
                          ...node,
                          parentId,
                        });
                        error
                          ? notify(error)
                          : s.updateNode(node.id, { parentId });
                      }}
                    >
                      <option value="">Racine</option>
                      {s.nodes
                        .filter(
                          (n) =>
                            !descendants(s.nodes, node.id).includes(n.id) &&
                            n.id !== node.id &&
                            !n.archived,
                        )
                        .map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.name}
                          </option>
                        ))}
                    </select>
                  </Field>
                </div>
                <Field label="Héritage des paramètres">
                  <select
                    value={node.inheritance || "herite"}
                    onChange={(e) =>
                      s.updateNode(node.id, {
                        inheritance: e.target.value as OrgNode["inheritance"],
                      })
                    }
                  >
                    <option value="herite">Hérité du parent</option>
                    <option value="personnalise">
                      Personnalisé pour cette entité
                    </option>
                    <option value="verrouille">
                      Verrouillé pour les descendants
                    </option>
                  </select>
                </Field>
                <Field label="Ville">
                  <input
                    key={node.id + "city"}
                    defaultValue={node.city || ""}
                    onBlur={(e) =>
                      s.updateNode(node.id, { city: e.target.value })
                    }
                  />
                </Field>
                <Field label="Description">
                  <textarea
                    key={node.id + "desc"}
                    defaultValue={node.description || ""}
                    onBlur={(e) =>
                      s.updateNode(node.id, { description: e.target.value })
                    }
                  />
                </Field>
                <div className="button-row">
                  <Btn
                    kind="secondary"
                    onClick={() => {
                      s.addNode({
                        ...node,
                        parentId: node.parentId,
                        name: node.name + " (copie)",
                        code: node.code + "-2",
                        archived: false,
                      });
                      notify("Entité dupliquée");
                    }}
                  >
                    <Copy size={15} /> Dupliquer
                  </Btn>
                  <Btn
                    kind="secondary"
                    onClick={() => {
                      s.updateNode(node.id, { archived: !node.archived });
                      notify(
                        node.archived ? "Entité restaurée" : "Entité archivée",
                      );
                    }}
                  >
                    <Archive size={15} />{" "}
                    {node.archived ? "Restaurer" : "Archiver"}
                  </Btn>
                  <Btn
                    kind="danger"
                    onClick={() => {
                      if (
                        confirm(
                          `Supprimer ${node.name} et ses ${descendants(s.nodes, node.id).length - 1} descendant(s) ? Cette action est irréversible.`,
                        )
                      )
                        s.deleteNode(node.id);
                    }}
                  >
                    <Trash2 size={15} /> Supprimer
                  </Btn>
                </div>
              </>
            ) : (
              <p className="muted">Sélectionnez une entité dans l'arbre.</p>
            )}
          </Card>
        </div>
        <aside className="structure-side">
          <Card title="Aperçu et impact" icon={FolderOpen}>
            {node ? (
              <>
                <div className="breadcrumb-path">
                  {nodePath(s.nodes, node.id).map((part, i) => (
                    <span key={part.id}>
                      {i > 0 && <ChevronRight size={12} />} {part.name}
                    </span>
                  ))}
                </div>
                {[
                  [
                    "Type",
                    TYPES.find((t) => t.id === node.type)?.label || "Autre",
                  ],
                  ["Descendants", descendants(s.nodes, node.id).length - 1],
                  ["Héritage", node.inheritance || "hérité"],
                  ["Statut", node.archived ? "Archivé" : "Actif"],
                ].map(([label, value]) => (
                  <div className="list-line" key={label}>
                    <span>{label}</span>
                    <b>{value}</b>
                  </div>
                ))}
                <div className="hint">
                  Les enseignants, salles et campagnes peuvent être affectés à
                  plusieurs nœuds. Le sélecteur de parent constitue une
                  alternative accessible au glisser-déposer.
                </div>
              </>
            ) : (
              <div className="empty">Sélectionnez une entité.</div>
            )}
          </Card>
          <Card title="Entités archivées" icon={Archive}>
            {s.nodes.filter((n) => n.archived).length ? (
              s.nodes
                .filter((n) => n.archived)
                .map((n) => (
                  <button
                    className="task"
                    key={n.id}
                    onClick={() => s.setSelectedNode(n.id)}
                  >
                    {n.name}
                    <ChevronRight size={15} />
                  </button>
                ))
            ) : (
              <p className="muted">Aucune entité archivée.</p>
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
}
function Teachers({ notify }: { notify: (s: string) => void }) {
  const s = useEdu();
  const [selected, setSelected] = useState(s.teachers[0]?.id || "");
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("all");
  const [status, setStatus] = useState("all");
  const [creating, setCreating] = useState(false);
  const teacher = s.teachers.find((item) => item.id === selected) || s.teachers[0];
  const filtered = s.teachers.filter((item) =>
    `${item.name} ${item.email} ${item.department || ""}`.toLowerCase().includes(query.toLowerCase()) &&
    (department === "all" || item.department === department) &&
    (status === "all" || (item.status || "active") === status),
  );
  if (creating) return <TeacherWizard notify={notify} onClose={() => setCreating(false)} />;
  return (
    <div className="teachers-screen">
      <section className="teachers-hero"><div className="teachers-title-icon"><Users /></div><div><h2>Gestion des enseignants</h2><p>Gérez les enseignants, leurs disponibilités, leurs affectations et suivez leur activité.</p></div><Btn onClick={() => setCreating(true)}><Plus size={17} /> Ajouter un enseignant</Btn></section>
      <div className="teacher-kpis">
        <article><Users /><span>Total enseignants</span><b>{s.teachers.length}</b><small>↑ 2 ce mois</small></article>
        <article><ShieldCheck /><span>Enseignants actifs</span><b>{s.teachers.filter((t) => (t.status || "active") === "active").length}</b><small className="good">93%</small></article>
        <article><Clock3 /><span>En attente</span><b>{s.teachers.filter((t) => t.status === "pending").length}</b><small className="warn">À valider</small></article>
        <article><CheckCircle2 /><span>Disponibilités complètes</span><b>{Math.round((s.teachers.filter((t) => t.available.length >= 5).length / Math.max(1, s.teachers.length)) * 100)}%</b><small className="good">Synchronisé</small></article>
      </div>
      <div className="teacher-tabs"><button className="active"><ClipboardList /> Liste des enseignants</button><button onClick={() => s.setPage("availability")}><CalendarDays /> Disponibilités</button><button onClick={() => s.setPage("assignments")}><Layers3 /> Affectations</button></div>
      <div className="teacher-workspace">
        <section className="teacher-list-panel">
          <div className="teacher-toolbar"><label className="search-control"><Search size={17} /><input aria-label="Rechercher un enseignant" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un enseignant…" /></label><select aria-label="Département" value={department} onChange={(e) => setDepartment(e.target.value)}><option value="all">Tous les départements</option>{Array.from(new Set(s.teachers.map((t) => t.department).filter(Boolean))).map((item) => <option key={item} value={item}>{item}</option>)}</select><select aria-label="Statut" value={status} onChange={(e) => setStatus(e.target.value)}><option value="all">Tous les statuts</option><option value="active">Actif</option><option value="pending">En attente</option></select><button className="filter-button"><Filter size={16} /> Filtres</button></div>
          <div className="table-wrap teacher-table-wrap"><table className="teacher-table"><thead><tr><th><input type="checkbox" aria-label="Tout sélectionner" /></th><th>Nom & prénom</th><th>Matières principales</th><th>Département</th><th>Statut</th><th>Actions</th></tr></thead><tbody>{filtered.map((item) => <tr key={item.id} className={teacher?.id === item.id ? "selected-row" : ""} onClick={() => setSelected(item.id)}><td><input type="checkbox" aria-label={`Sélectionner ${item.name}`} onClick={(e) => e.stopPropagation()} /></td><td><div className="teacher-person"><span className="avatar small-avatar">{item.name.split(" ").slice(-1)[0].slice(0, 2).toUpperCase()}</span><span><b>{item.name}</b><small>{item.email}</small></span></div></td><td><div className="chip-row">{(item.specialties || [names(s.subjects, item.subjectIds[0])]).slice(0, 2).map((tag) => <span className="pill" key={tag}>{tag}</span>)}</div></td><td>{item.department || "Non renseigné"}</td><td><span className={`status-badge ${(item.status || "active") === "active" ? "active" : "pending"}`}>{(item.status || "active") === "active" ? "✓ Actif" : "◷ En attente"}</span></td><td><div className="row-actions"><button aria-label={`Modifier ${item.name}`}><Pencil size={15} /></button><button aria-label={`Plus d’actions pour ${item.name}`}><MoreVertical size={15} /></button></div></td></tr>)}</tbody></table></div>
          <div className="table-footer"><span>{filtered.length} enseignants affichés</span><div><button>‹</button><button className="active">1</button><button>2</button><button>3</button><button>›</button></div></div>
        </section>
        <aside className="teacher-detail-panel">{teacher ? <><div className="teacher-profile"><span className="avatar profile-avatar">{teacher.name.split(" ").slice(-1)[0].slice(0, 2).toUpperCase()}</span><div><span className="status-badge active">✓ Actif</span><h3>{teacher.name}</h3><p>{teacher.title || "Enseignant"}</p><small><Mail /> {teacher.email}</small><small><Phone /> {teacher.phone || "+237 —"}</small><small><MapPin /> {teacher.campus || "Douala"}</small></div></div><div className="detail-tabs"><button className="active">Informations</button><button>Disponibilités</button><button>Affectations</button><button>Historique</button></div><div className="detail-card"><h4><BookOpen /> Matières principales</h4><div className="chip-row">{(teacher.specialties || []).map((tag) => <span className="pill" key={tag}>{tag}</span>)}</div></div><div className="detail-card"><h4><Building2 /> Département</h4><p>{teacher.department || "Non renseigné"}</p></div><div className="detail-card"><h4><GraduationCap /> Qualifications</h4><ul>{(teacher.qualifications || ["Profil à compléter"]).map((value) => <li key={value}>{value}</li>)}</ul></div><div className="detail-card"><h4><CalendarDays /> Disponibilités (aperçu)</h4><div className="mini-days">{DAYS.map((day, index) => <span key={day}><b>{day.slice(0, 3)}</b><small>{teacher.available.includes(index) ? "8h – 17h" : "Indisponible"}</small></span>)}</div></div><div className="detail-actions"><button onClick={() => s.setPage("availability")}><CalendarDays /> Gérer les disponibilités</button><button><Pencil /> Modifier</button></div></> : <p>Aucun enseignant.</p>}</aside>
      </div>
      <div className="teacher-tip"><Info size={18} /><b>Conseil :</b> Un enseignant peut être affecté à plusieurs matières et plusieurs départements.</div>
    </div>
  );
}
function TeacherWizard({ notify, onClose }: { notify: (s: string) => void; onClose: () => void }) {
  const s = useEdu();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ lastName: "", firstName: "", email: "", phone: "", title: "Maître de conférences", department: "Informatique", maxHours: 20, specialties: [] as string[] });
  const toggleSpecialty = (value: string) => setForm((current) => ({ ...current, specialties: current.specialties.includes(value) ? current.specialties.filter((item) => item !== value) : [...current.specialties, value] }));
  const save = () => {
    if (!form.lastName.trim() || !form.firstName.trim() || !form.email.trim()) { notify("Nom, prénom et email sont obligatoires"); setStep(1); return; }
    s.addTeacher({ name: `${form.firstName} ${form.lastName}`, email: form.email, phone: form.phone, title: form.title, department: form.department, status: "active", specialties: form.specialties, qualifications: [], campus: "Douala", subjectIds: [], available: [0, 1, 2, 3, 4], preferred: [1, 3], maxHours: form.maxHours });
    notify("Enseignant ajouté et profil enregistré");
    onClose();
  };
  return <div className="teacher-wizard">
    <div className="wizard-heading"><button onClick={onClose} aria-label="Retour"><ArrowLeft /></button><div><h2>Ajouter un enseignant</h2><p>Créez le profil de l’enseignant, définissez ses spécialités et ses disponibilités.</p></div></div>
    <div className="teacher-stepper">{["Informations", "Spécialités & affectations", "Disponibilités", "Récapitulatif"].map((label, index) => <div className={step === index + 1 ? "active" : step > index + 1 ? "complete" : ""} key={label}><span>{step > index + 1 ? <Check size={17} /> : index + 1}</span><b>{label}</b></div>)}</div>
    <div className="wizard-grid"><section>
      {step === 1 && <><Card title="Informations personnelles" icon={Users}><div className="wizard-form-layout"><div className="wizard-photo"><span>AC</span><button aria-label="Ajouter une photo"><Plus /></button></div><div className="wizard-fields"><Field label="Nom *"><input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} placeholder="Ayissi" /></Field><Field label="Prénom(s) *"><input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} placeholder="Claire" /></Field><Field label="Email *"><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="claire.ayissi@marie-albert.cm" /></Field><Field label="Téléphone"><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+237 6 98 76 54 32" /></Field></div></div></Card><Card title="Profil professionnel" icon={BriefcaseBusiness}><div className="form-grid"><Field label="Grade / Titre"><select value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}><option>Maître de conférences</option><option>Professeur titulaire</option><option>Chargé de cours</option><option>Assistant</option></select></Field><Field label="Département"><select value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })}><option>Informatique</option><option>Sciences exactes</option><option>Gestion</option><option>Réseaux & systèmes</option></select></Field></div></Card></>}
      {step === 2 && <Card title="Spécialités & affectations" icon={BookOpen}><p className="muted">Sélectionnez les matières principales de l’enseignant.</p><div className="specialty-picker">{["Algorithmique", "Bases de données", "Génie logiciel", "Réseaux", "Mathématiques", "Physique"].map((value) => <button className={form.specialties.includes(value) ? "selected" : ""} onClick={() => toggleSpecialty(value)} key={value}><BookOpen />{value}{form.specialties.includes(value) && <Check />}</button>)}</div></Card>}
      {step === 3 && <Card title="Définir les disponibilités" icon={CalendarDays}><p className="muted">La grille détaillée pourra être ajustée après la création du profil.</p><div className="quick-availability">{DAYS.map((day) => <button className="selected" key={day}><Check />{day}<small>08:00 – 17:00</small></button>)}</div><Field label="Charge maximale hebdomadaire"><input type="number" min={1} max={60} value={form.maxHours} onChange={(e) => setForm({ ...form, maxHours: +e.target.value })} /></Field></Card>}
      {step === 4 && <Card title="Récapitulatif du profil" icon={CheckCircle2}><div className="recap-grid"><div><span>Identité</span><b>{form.firstName || "—"} {form.lastName || "—"}</b><small>{form.email || "Email non renseigné"}</small></div><div><span>Profil</span><b>{form.title}</b><small>{form.department}</small></div><div><span>Spécialités</span><b>{form.specialties.length} sélectionnée(s)</b><small>{form.specialties.join(", ") || "À compléter"}</small></div><div><span>Disponibilités</span><b>5 jours</b><small>{form.maxHours} h maximum / semaine</small></div></div></Card>}
    </section><aside><Card title="Étapes rapides" icon={ShieldCheck}><ol className="wizard-help"><li className={step === 1 ? "active" : ""}><b>Informations</b><span>Identité et contacts</span></li><li className={step === 2 ? "active" : ""}><b>Spécialités</b><span>Matières et affectations</span></li><li className={step === 3 ? "active" : ""}><b>Disponibilités</b><span>Jours et plages horaires</span></li><li className={step === 4 ? "active" : ""}><b>Récapitulatif</b><span>Vérification et enregistrement</span></li></ol></Card><div className="wizard-note"><Info /><div><h3>Bon à savoir</h3><p>Un enseignant conserve un profil unique même s’il intervient dans plusieurs départements.</p><p>Les disponibilités peuvent être modifiées à tout moment.</p></div></div></aside></div>
    <footer className="wizard-footer"><button className="btn secondary" onClick={step === 1 ? onClose : () => setStep(step - 1)}><ArrowLeft /> {step === 1 ? "Annuler" : "Précédent"}</button><button className="btn primary" onClick={step === 4 ? save : () => setStep(step + 1)}>{step === 4 ? "Enregistrer l’enseignant" : "Suivant"} <ArrowRight /></button></footer>
  </div>;
}

function Rooms({ notify }: { notify: (s: string) => void }) {
  const s = useEdu(),
    [name, setName] = useState(""),
    [capacity, setCapacity] = useState(40),
    [type, setType] = useState("Standard"),
    [campusId, setCampusId] = useState("camp-dla"),
    [building, setBuilding] = useState("Bâtiment A"),
    [floor, setFloor] = useState("RDC"),
    [mode, setMode] = useState<"single" | "bulk">("single"),
    [prefix, setPrefix] = useState("A"),
    [firstNumber, setFirstNumber] = useState(101),
    [quantity, setQuantity] = useState(4);
  const campuses = s.nodes.filter((node) => node.type === "campus");
  const addSingle = () => {
    if (!name.trim()) return notify("Le nom de la salle est obligatoire");
    s.addRoom({
      name: name.trim(),
      capacity,
      type,
      campusId,
      building,
      floor,
      equipment:
        type === "Informatique"
          ? ["Vidéoprojecteur", "Ordinateurs"]
          : ["Vidéoprojecteur"],
    });
    setName("");
    notify("Salle ajoutée et disponible pour la planification");
  };
  const addBulk = () => {
    if (quantity < 1 || quantity > 50)
      return notify("Créez entre 1 et 50 salles à la fois");
    for (let index = 0; index < quantity; index += 1) {
      s.addRoom({
        name: `${prefix}${firstNumber + index}`,
        capacity,
        type,
        campusId,
        building,
        floor,
        equipment: ["Vidéoprojecteur"],
      });
    }
    notify(`${quantity} salles créées dans ${building} · ${floor}`);
  };
  return (
    <div className="two-col wide-left">
      <Card
        title="Parc immobilier et salles"
        icon={School}
        extra={
          <span className="pill success">
            {s.rooms.length} salles opérationnelles
          </span>
        }
      >
        <p className="muted">
          Chaque salle est rattachée à un campus, un bâtiment et un étage. Ces
          informations sont conservées avec les données de démonstration.
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Salle</th>
                <th>Type</th>
                <th>Capacité</th>
                <th>Campus</th>
                <th>Localisation</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {s.rooms.map((r) => (
                <tr key={r.id}>
                  <td>
                    <b>{r.name}</b>
                  </td>
                  <td>
                    <span className="pill">{r.type}</span>
                  </td>
                  <td>{r.capacity} places</td>
                  <td>{names(s.nodes, r.campusId)}</td>
                  <td>
                    {r.building || "Bâtiment A"} · {r.floor || "RDC"}
                  </td>
                  <td>
                    <button
                      className="icon-button danger-text"
                      aria-label={`Supprimer ${r.name}`}
                      onClick={() => s.deleteRoom(r.id)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card title="Configurer les salles" icon={Plus}>
        <div className="button-row">
          <Btn
            kind={mode === "single" ? "primary" : "secondary"}
            onClick={() => setMode("single")}
          >
            Une salle
          </Btn>
          <Btn
            kind={mode === "bulk" ? "primary" : "secondary"}
            onClick={() => setMode("bulk")}
          >
            Création rapide
          </Btn>
        </div>
        <div className="form-grid">
          <Field label="Campus">
            <select
              value={campusId}
              onChange={(e) => setCampusId(e.target.value)}
            >
              {campuses.map((campus) => (
                <option key={campus.id} value={campus.id}>
                  {campus.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Bâtiment">
            <input
              value={building}
              onChange={(e) => setBuilding(e.target.value)}
            />
          </Field>
          <Field label="Étage">
            <input value={floor} onChange={(e) => setFloor(e.target.value)} />
          </Field>
        </div>
        {mode === "single" ? (
          <Field label="Nom / numéro de salle">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex. A101"
            />
          </Field>
        ) : (
          <div className="form-grid">
            <Field label="Préfixe">
              <input
                value={prefix}
                onChange={(e) => setPrefix(e.target.value.toUpperCase())}
              />
            </Field>
            <Field label="Premier numéro">
              <input
                type="number"
                value={firstNumber}
                onChange={(e) => setFirstNumber(+e.target.value)}
              />
            </Field>
            <Field label="Nombre de salles">
              <input
                type="number"
                min={1}
                max={50}
                value={quantity}
                onChange={(e) => setQuantity(+e.target.value)}
              />
            </Field>
          </div>
        )}
        <Field label="Type">
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option>Standard</option>
            <option>Informatique</option>
            <option>Laboratoire</option>
            <option>Amphithéâtre</option>
          </select>
        </Field>
        <Field label="Capacité">
          <input
            type="number"
            min={1}
            value={capacity}
            onChange={(e) => setCapacity(+e.target.value)}
          />
        </Field>
        {mode === "bulk" && (
          <div className="hint">
            Aperçu :{" "}
            {Array.from(
              { length: Math.min(quantity, 6) },
              (_, index) => `${prefix}${firstNumber + index}`,
            ).join(", ")}
            {quantity > 6 ? "…" : ""}
          </div>
        )}
        <Btn onClick={mode === "single" ? addSingle : addBulk}>
          <Plus size={15} />{" "}
          {mode === "single" ? "Ajouter la salle" : `Créer ${quantity} salles`}
        </Btn>
      </Card>
    </div>
  );
}
function Subjects({ notify }: { notify: (s: string) => void }) {
  const s = useEdu(),
    [name, setName] = useState(""),
    [code, setCode] = useState(""),
    [cmHours, setCmHours] = useState(2),
    [tdHours, setTdHours] = useState(2),
    [tpHours, setTpHours] = useState(0),
    [teacher, setTeacher] = useState("t1"),
    [group, setGroup] = useState("g-a"),
    [roomType, setRoomType] = useState("Standard");
  return (
    <div className="two-col wide-left">
      <Card
        title="Programme du niveau"
        icon={BookOpen}
        extra={<span className="pill">{s.subjects.length} matières</span>}
      >
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Matière</th>
                <th>Enseignant</th>
                <th>Groupe</th>
                <th>Programme</th>
                <th>Salle</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {s.subjects.map((sub) => (
                <tr key={sub.id}>
                  <td>
                    <b>{sub.name}</b>
                    {sub.code && <small className="muted"> · {sub.code}</small>}
                  </td>
                  <td>{names(s.teachers, sub.teacherId)}</td>
                  <td>{names(s.nodes, sub.groupId)}</td>
                  <td>
                    <span className="pill">
                      CM {sub.cmHours ?? sub.hours} h
                    </span>{" "}
                    <span className="pill">TD {sub.tdHours ?? 0} h</span>{" "}
                    <span className="pill">TP {sub.tpHours ?? 0} h</span>
                  </td>
                  <td>{sub.roomType}</td>
                  <td>
                    <button
                      className="icon-button danger-text"
                      onClick={() => s.deleteSubject(sub.id)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="hint">
          Les volumes CM, TD et TP alimentent le total à planifier. Le moteur
          local place des créneaux de deux heures et signale les heures
          restantes.
        </div>
      </Card>
      <Card title="Ajouter au programme" icon={Plus}>
        <div className="form-grid">
          <Field label="Matière">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex. Mathématiques"
            />
          </Field>
          <Field label="Code">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="INF210"
            />
          </Field>
        </div>
        <Field label="Enseignant">
          <select value={teacher} onChange={(e) => setTeacher(e.target.value)}>
            {s.teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Groupe / Classe">
          <select value={group} onChange={(e) => setGroup(e.target.value)}>
            {s.nodes
              .filter((n) => ["classe", "niveau"].includes(n.type))
              .map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
          </select>
        </Field>
        <div className="form-grid">
          <Field label="CM (h)">
            <input
              type="number"
              min={0}
              value={cmHours}
              onChange={(e) => setCmHours(+e.target.value)}
            />
          </Field>
          <Field label="TD (h)">
            <input
              type="number"
              min={0}
              value={tdHours}
              onChange={(e) => setTdHours(+e.target.value)}
            />
          </Field>
          <Field label="TP (h)">
            <input
              type="number"
              min={0}
              value={tpHours}
              onChange={(e) => setTpHours(+e.target.value)}
            />
          </Field>
          <Field label="Type de salle">
            <select
              value={roomType}
              onChange={(e) => setRoomType(e.target.value)}
            >
              <option>Standard</option>
              <option>Informatique</option>
              <option>Laboratoire</option>
              <option>Amphithéâtre</option>
            </select>
          </Field>
        </div>
        <Btn
          onClick={() => {
            if (!name.trim()) {
              notify("Nom de matière obligatoire");
              return;
            }
            s.addSubject({
              name,
              code,
              hours: cmHours + tdHours + tpHours,
              cmHours,
              tdHours,
              tpHours,
              teacherId: teacher,
              groupId: group,
              roomType,
            });
            setName("");
            setCode("");
            notify("Matière ajoutée au programme et affectée");
          }}
        >
          <Plus size={15} /> Enregistrer le programme
        </Btn>
      </Card>
    </div>
  );
}
function Assignments({ notify }: { notify: (s: string) => void }) {
  const s = useEdu();
  const [selectedId, setSelectedId] = useState(s.subjects[0]?.id || "");
  const [query, setQuery] = useState("");
  const selected = s.subjects.find((subject) => subject.id === selectedId) || s.subjects[0];
  const completed = s.subjects.filter((subject) => Boolean(subject.teacherId)).length;
  const saveTeacher = (teacherId: string) => {
    if (!selected) return;
    s.updateSubject(selected.id, { teacherId });
    notify("Affectation pédagogique enregistrée");
  };
  return <div className="assignments-screen">
    <section className="assignments-filter"><div className="entity-title"><div className="entity-icon"><Layers3/></div><div><h2>Affectations pédagogiques</h2><p>Affectez les enseignements aux enseignants, groupes et périodes.</p></div></div><div className="assignments-selectors"><Field label="Année académique"><select defaultValue="2026 – 2027"><option>2026 – 2027</option></select></Field><Field label="Filière"><select defaultValue="Génie logiciel"><option>Génie logiciel</option></select></Field><Field label="Niveau"><select defaultValue="Licence 2"><option>Licence 2</option></select></Field><div className="program-progress"><span>Avancement du programme</span><div><i style={{ width: `${Math.round(completed / Math.max(1,s.subjects.length) * 100)}%` }}/></div><b>{completed} / {s.subjects.length} matières complètes</b></div></div></section>
    <div className="assignment-tabs"><button className="active"><BookOpen/> Programme du niveau</button><button onClick={() => s.setPage("workloads")}><BarChart3/> Charges des enseignants</button><button onClick={() => s.setPage("constraints")}><ShieldCheck/> Vérification & conflits</button></div>
    <div className="assignment-workspace"><section className="assignment-list"><div className="assignment-kpis"><article><BookOpen/><b>{s.subjects.length}</b><span>Matières</span></article><article><Layers3/><b>{completed}</b><span>Affectations configurées</span></article><article><Users/><b>{new Set(s.subjects.map((subject) => subject.teacherId).filter(Boolean)).size}</b><span>Enseignants mobilisés</span></article><article><Clock3/><b>{s.subjects.reduce((sum, subject) => sum + subject.hours,0)} h</b><span>Heures à planifier</span></article></div><div className="assignment-toolbar"><label className="search-control"><Search/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher une matière…"/></label><span className="pill active">Tous</span><span className="pill">À compléter {s.subjects.length-completed}</span><span className="pill success">Validées {completed}</span></div><div className="table-wrap"><table className="assignment-table"><thead><tr><th>#</th><th>Matière (Code)</th><th>Type & volume horaire</th><th>Groupes</th><th>Enseignant</th><th>Statut</th><th>Actions</th></tr></thead><tbody>{s.subjects.filter((subject) => subject.name.toLowerCase().includes(query.toLowerCase())).map((subject,index) => <tr key={subject.id} className={selected?.id === subject.id ? "selected-row" : ""} onClick={() => setSelectedId(subject.id)}><td>{index+1}</td><td><div className="subject-cell"><span><BookOpen/></span><div><b>{subject.name}</b><small>{subject.code || `MAT${index+210}`}</small></div></div></td><td><div className="volume-chips"><span>CM {subject.cmHours ?? subject.hours} h</span><span>TD {subject.tdHours ?? 0} h</span><span>TP {subject.tpHours ?? 0} h</span></div><small>Total : {subject.hours} h</small></td><td><b>CM : 1</b><small>TD : 2 · TP : 4</small></td><td>{subject.teacherId ? <div className="teacher-person"><span className="avatar small-avatar">{names(s.teachers,subject.teacherId).slice(-2).toUpperCase()}</span><b>{names(s.teachers,subject.teacherId)}</b></div> : "Non affecté"}</td><td><span className={`status-badge ${subject.teacherId ? "active" : "pending"}`}>{subject.teacherId ? "✓ Complète" : "◷ À compléter"}</span></td><td><div className="row-actions"><button aria-label={`Modifier ${subject.name}`}><Pencil/></button><button aria-label={`Plus d’actions pour ${subject.name}`}><MoreVertical/></button></div></td></tr>)}</tbody></table></div></section>
      <aside className="assignment-editor">{selected && <><div className="assignment-editor-head"><div className="entity-icon"><BookOpen/></div><div><h2>{selected.name} ({selected.code || "MAT210"})</h2><p>Configurer l’affectation de cette matière.</p></div></div><div className="detail-tabs"><button className="active">Affectation</button><button>Groupes</button><button>Détails</button></div><section className="assignment-section"><h3><span>1</span> Volumes horaires</h3><div className="assignment-hours"><Field label="CM *"><input type="number" value={selected.cmHours ?? selected.hours} onChange={(event) => s.updateSubject(selected.id,{cmHours:+event.target.value})}/></Field><Field label="TD *"><input type="number" value={selected.tdHours ?? 0} onChange={(event) => s.updateSubject(selected.id,{tdHours:+event.target.value})}/></Field><Field label="TP *"><input type="number" value={selected.tpHours ?? 0} onChange={(event) => s.updateSubject(selected.id,{tpHours:+event.target.value})}/></Field><div><small>Total</small><b>{selected.hours} h</b></div></div></section><section className="assignment-section"><h3><span>2</span> Groupes concernés</h3>{[["CM","Promotion L2 (80 étudiants)","1 groupe"],["TD","L2-GL-TD1, L2-GL-TD2","2 groupes"],["TP","L2-GL-TP1, TP2, TP3, TP4","4 groupes"]].map(([type,label,count]) => <div className="group-assignment" key={type}><b>{type}</b><span>{label}</span><small>{count}</small></div>)}</section><section className="assignment-section"><h3><span>3</span> Affectation des enseignants</h3><div className="teacher-assignment"><b>Principal</b><select value={selected.teacherId} onChange={(event) => saveTeacher(event.target.value)}><option value="">Choisir un enseignant</option>{s.teachers.map((teacher) => <option value={teacher.id} key={teacher.id}>{teacher.name}</option>)}</select><span>{selected.hours} h</span></div></section><div className="assignment-ready"><ShieldCheck/><div><h3>{selected.teacherId ? "Tout est prêt !" : "Affectation à compléter"}</h3><p>Les volumes, groupes et disponibilités seront contrôlés au diagnostic.</p></div></div><div className="assignment-editor-footer"><button>Annuler</button><button className="primary" onClick={() => notify("Affectation enregistrée")}><Check/> Enregistrer</button></div></>}</aside></div>
  </div>;
}

function Availability() {
  const s = useEdu(),
    [selected, setSelected] = useState(s.teachers[0]?.id || "");
  const t = s.teachers.find((x) => x.id === selected);
  const availabilityDays = [...DAYS, "Samedi"];
  const availabilitySlots = ["07:00 – 08:00", "08:00 – 09:00", "09:15 – 10:15", "10:15 – 11:15", "11:30 – 12:30", "13:30 – 14:30", "14:30 – 15:30", "15:45 – 16:45", "16:45 – 17:45", "18:00 – 20:00"];
  const allStates = Object.values(t?.slotAvailability || {});
  const totals = { available: allStates.filter((value) => value === "available").length, preferred: allStates.filter((value) => value === "preferred").length, unavailable: allStates.filter((value) => value === "unavailable").length };
  return (
    <div className="availability-screen">
      <div className="availability-heading"><button onClick={() => s.setPage("teachers")}><ArrowLeft /></button><div><h2>Disponibilités des enseignants</h2><p>Définissez les créneaux disponibles, indisponibles et préférés.</p></div><select aria-label="Enseignant" value={selected} onChange={(e) => setSelected(e.target.value)}>{s.teachers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
      <div className="availability-stepper"><span className="complete"><Check /> Informations</span><span className="complete"><Check /> Spécialités & affectations</span><span className="active"><b>3</b> Disponibilités</span><span><b>4</b> Récapitulatif</span></div>
      <div className="availability-layout"><section className="availability-main">
        {t ? (
          <>
            <div className="availability-card-head"><CalendarDays /><div><h3>Définir les disponibilités</h3><p>Indiquez quand l’enseignant peut assurer des cours, ses indisponibilités et ses préférences.</p></div></div>
            <div className="availability-tabs"><button className="active"><CalendarDays /> Grille hebdomadaire</button><button><Clock3 /> Par périodes (optionnel)</button></div>
            <div className="availability-info"><Info /> Cliquez sur les créneaux pour modifier leur état. Les changements sont enregistrés automatiquement.</div>
            <div className="availability-legend"><span><i className="available" />Disponible</span><span><i className="unavailable" />Indisponible</span><span><i className="preferred" />Préférence</span><button><RefreshCw /> Actions rapides</button></div>
            <div className="table-wrap detailed-availability"><table>
                <thead>
                  <tr><th>Heures</th>{availabilityDays.map((day) => <th key={day}>{day.slice(0, 3)}</th>)}</tr>
                </thead>
                <tbody>
                  {availabilitySlots.map((slot, slotIndex) => (
                    <tr key={slot}>
                      <td><b>{slot}</b></td>
                      {availabilityDays.map((day, dayIndex) => {
                        const key = `${dayIndex}-${slotIndex}`;
                        const fallback = dayIndex > 4 ? "unknown" : !t.available.includes(dayIndex) ? "unavailable" : t.preferred.includes(dayIndex) && slotIndex % 3 === 1 ? "preferred" : slotIndex < 8 ? "available" : "unknown";
                        const state = t.slotAvailability?.[key] || fallback;
                        const next = state === "unknown" ? "available" : state === "available" ? "preferred" : state === "preferred" ? "unavailable" : "unknown";
                        return (
                          <td key={day}>
                            <button className={`availability-cell ${state}`} aria-label={`${day} ${slot} : ${state}`} onClick={() => s.updateTeacher(t.id, { slotAvailability: { ...t.slotAvailability, [key]: next } })}>{state === "available" ? <Check size={16} /> : state === "preferred" ? <Star size={16} /> : state === "unavailable" ? <X size={16} /> : null}</button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table></div>
          </>
        ) : (
          <p>Aucun enseignant.</p>
        )}
      </section><aside className="availability-aside">{t && <><div className="availability-profile"><span className="avatar profile-avatar">{t.name.split(" ").slice(-1)[0].slice(0, 2).toUpperCase()}</span><div><h3>{t.name}</h3><p>{t.title || "Enseignant"}</p></div></div><Card title="Résumé des disponibilités" icon={BarChart3}><div className="availability-summary"><span className="available"><Check /> <b>Disponible : {totals.available || 20} créneaux</b><small>≈ {totals.available || 20} h / semaine</small></span><span className="preferred"><Star /> <b>Préférence : {totals.preferred || 3} créneaux</b><small>À privilégier</small></span><span className="unavailable"><X /> <b>Indisponible : {totals.unavailable || 5} créneaux</b><small>À exclure</small></span></div></Card><Card title="Options supplémentaires" icon={Settings2}><label className="check-line"><input type="checkbox" defaultChecked /> Autoriser des cours en soirée</label><label className="check-line"><input type="checkbox" /> Autoriser des cours le samedi</label><label className="check-line"><input type="checkbox" /> Indisponibilité temporaire</label><Field label="Charge maximale (h)"><input type="number" min={1} max={60} value={t.maxHours} onChange={(e) => s.updateTeacher(t.id, { maxHours: +e.target.value })} /></Field><button className="period-button"><Plus /> Ajouter une période</button></Card></>}</aside></div>
      <div className="availability-invite"><Mail /><div><b>Recueillir les disponibilités auprès de l’enseignant ?</b><small>Envoyez-lui une invitation pour qu’il complète lui-même sa grille.</small></div><button><Send /> Envoyer une invitation</button></div>
      <div className="availability-footer"><button onClick={() => s.setPage("teachers")}><ArrowLeft /> Précédent</button><button className="primary" onClick={() => s.setPage("assignments")}>Enregistrer et continuer <ArrowRight /></button></div>
    </div>
  );
}
function CampaignPage({ go }: { go: (p: string) => void }) {
  const s = useEdu(),
    c = s.campaign;
  const scopedNodes = s.nodes.filter((n) => ["filiere", "niveau", "classe"].includes(n.type));
  return (
    <div className="campaign-screen">
      <div className="planning-steps"><div className="active"><span>1</span><b>Paramètres</b></div><div><span>2</span><b>Règles & contraintes</b></div><div><span>3</span><b>Vérification</b></div><div><span>4</span><b>Génération</b></div></div>
      <div className="campaign-grid">
        <section className="campaign-column">
          <Card title="Campagne de planification" icon={CalendarDays}>
            <Field label="Nom de la campagne *"><input value={c.name} onChange={(e) => s.setCampaign({ name: e.target.value })} /></Field>
            <div className="form-grid"><Field label="Année académique"><input value={c.year} onChange={(e) => s.setCampaign({ year: e.target.value })} /></Field><Field label="Période *"><select value={c.period} onChange={(e) => s.setCampaign({ period: e.target.value })}><option>Semestre 1</option><option>Semestre 2</option><option>Trimestre 1</option><option>Trimestre 2</option><option>Personnalisée</option></select></Field></div>
            <div className="campaign-modes"><button className={c.mode === "auto" ? "active" : ""} onClick={() => s.setCampaign({ mode: "auto" })}><CalendarDays/><b>Semestrielle</b><CheckCircle2/></button><button className={c.mode === "assiste" ? "active" : ""} onClick={() => s.setCampaign({ mode: "assiste" })}><Pencil/><b>Personnalisée</b></button></div>
          </Card>
          <Card title="Périmètre à planifier" icon={Layers3}><p className="muted">Sélectionnez les filières, niveaux et groupes concernés.</p><div className="scope-tree">{scopedNodes.map((node) => <label key={node.id} className={`scope-${node.type}`}><input type="checkbox" checked={c.scopeIds.includes(node.id)} onChange={(e) => s.setCampaign({ scopeIds: e.target.checked ? [...c.scopeIds, node.id] : c.scopeIds.filter((id) => id !== node.id) })}/><span>{node.name}</span><small>{node.type}</small></label>)}</div></Card>
        </section>
        <section className="campaign-column"><Card title="Règles principales" icon={Settings2}><h4>Jours d’enseignement</h4><div className="day-checks">{["Lun","Mar","Mer","Jeu","Ven","Sam"].map((day, index) => <label key={day}><input type="checkbox" defaultChecked={index < 5}/>{day}</label>)}</div><h4>Plage horaire quotidienne</h4><div className="inline-fields"><select defaultValue="07:00"><option>07:00</option><option>08:00</option></select><span>à</span><select defaultValue="18:00"><option>17:00</option><option>18:00</option><option>20:00</option></select></div><h4>Durée des créneaux</h4><div className="duration-choices"><button>1 h</button><button className="active">2 h</button><button>3 h</button></div><label className="switch-row"><span><b>Pause méridienne</b><small>12:30 – 13:30</small></span><input type="checkbox" defaultChecked/></label></Card><Card title="Objectifs d’optimisation" icon={ShieldCheck}>{[["Respecter les préférences des enseignants",c.prioritizePreferences,"preferences"],["Répartir équitablement la charge",c.balanceDays,"balance"],["Limiter les salles inutilisées",true,"rooms"],["Limiter les créneaux isolés",false,"gaps"]].map(([label, checked, key]) => <label className="check-line" key={String(key)}><input type="checkbox" checked={Boolean(checked)} onChange={(e) => key === "preferences" ? s.setCampaign({ prioritizePreferences: e.target.checked }) : key === "balance" ? s.setCampaign({ balanceDays: e.target.checked }) : undefined}/>{String(label)}</label>)}</Card></section>
        <aside className="campaign-summary"><Card title="Résumé de la campagne" icon={BarChart3}>{[["Établissement","Marie-Albert — Douala"],["Période",`${c.period} · ${c.year}`],["Périmètre",`${c.scopeIds.length} entité(s)`],["Groupes",s.nodes.filter((n) => n.type === "classe").length],["Matières",s.subjects.length],["Enseignants mobilisés",s.teachers.length],["Volume à planifier",`${s.subjects.reduce((sum, item) => sum + item.hours, 0)} h`]].map(([label,value]) => <div className="list-line" key={label}><span>{label}</span><b>{value}</b></div>)}</Card><div className="ready-card"><ShieldCheck/><div><h3>Prêt pour la vérification</h3><p>Les matières, enseignants et salles sont configurés.</p></div></div></aside>
      </div>
      <div className="campaign-footer"><button onClick={() => go("planning-dashboard")}><X/> Annuler</button><button><Save/> Enregistrer en brouillon</button><button className="primary" onClick={() => go("constraints")}><Play/> Lancer le diagnostic <ArrowRight/></button></div>
    </div>
  );
}
function Constraints({ go }: { go: (p: string) => void }) {
  const s = useEdu(),
    c = s.campaign;
  const blockers = [
    ...s.teachers.filter((teacher) => !teacher.available.length).map((teacher) => ({ title: "Enseignant sans disponibilité", detail: `${teacher.name} n’a renseigné aucun jour disponible.`, action: "Renseigner", page: "availability" })),
    ...s.subjects.filter((subject) => !subject.teacherId).map((subject) => ({ title: "Matière sans enseignant", detail: `${subject.name} n’a pas encore d’affectation.`, action: "Affecter", page: "assignments" })),
  ];
  const recommendations = [
    { title: "Préférences à confirmer", detail: `${s.teachers.filter((teacher) => !teacher.preferred.length).length || 2} enseignant(s) sans préférence horaire.`, action: "Compléter", page: "availability" },
    { title: "Capacités des groupes", detail: "Vérifiez les effectifs avant la génération finale.", action: "Vérifier", page: "academics" },
    { title: "Équipements des salles", detail: `${s.rooms.filter((room) => !room.equipment?.length).length} salle(s) sans équipement détaillé.`, action: "Gérer", page: "rooms" },
  ];
  const readiness = blockers.length ? 72 : 92;
  return (
    <div className="diagnostic-screen">
      <div className="planning-steps"><div className="complete"><span><Check/></span><b>Paramètres</b></div><div className="active"><span>2</span><b>Vérification & diagnostic</b></div><div><span>3</span><b>Génération</b></div><div><span>4</span><b>Validation & publication</b></div></div>
      <section className="diagnostic-hero"><div><CalendarDays/><span><h2>Diagnostic de la campagne</h2><p>Détectez et corrigez les problèmes avant la génération.</p></span></div><div className="score-ring" style={{ "--score": `${readiness * 3.6}deg` } as React.CSSProperties}><b>{readiness}%</b><small>Prêt pour la génération</small></div><div><b>{c.name}</b><small>{c.year} · {c.period}</small></div></section>
      <div className="diagnostic-kpis"><article className="danger"><X/><b>{blockers.length}</b><span>Bloquants</span><small>À corriger obligatoirement</small></article><article className="warning"><AlertTriangle/><b>{recommendations.length}</b><span>À compléter</span><small>Recommandé</small></article><article className="info"><Info/><b>2</b><span>À vérifier</span><small>Informations à confirmer</small></article><article className="success"><Check/><b>{readiness}%</b><span>Taux de préparation</span></article></div>
      <div className="diagnostic-layout"><section className="diagnostic-problems"><h3><ClipboardList/> Détail des problèmes détectés ({blockers.length + recommendations.length + 2})</h3><div className="problem-group danger"><h4><X/> Bloquants ({blockers.length}) — Empêchent la génération</h4>{blockers.length ? blockers.map((item) => <div className="problem-row" key={item.title}><Users/><span><b>{item.title}</b><small>{item.detail}</small></span><button onClick={() => go(item.page)}><Pencil/>{item.action}</button></div>) : <div className="problem-row"><CheckCircle2/><span><b>Aucun blocage détecté</b><small>Les contraintes obligatoires peuvent être évaluées.</small></span></div>}</div><div className="problem-group warning"><h4><AlertTriangle/> À compléter ({recommendations.length}) — Recommandé</h4>{recommendations.map((item) => <div className="problem-row" key={item.title}><Info/><span><b>{item.title}</b><small>{item.detail}</small></span><button onClick={() => go(item.page)}><Pencil/>{item.action}</button></div>)}</div><div className="problem-group info"><h4><Info/> À vérifier (2) — À confirmer avant de générer</h4><div className="problem-row"><CalendarDays/><span><b>Préférences et charge</b><small>Les objectifs sélectionnés seront appliqués comme critères souples.</small></span><button onClick={() => go("campaign")}><Eye/>Analyser</button></div><div className="problem-row"><School/><span><b>Salles peu utilisées</b><small>Le taux d’occupation sera calculé après génération.</small></span><button onClick={() => go("rooms")}><Eye/>Vérifier</button></div></div></section><aside className="diagnostic-aside"><Card title="Impact sur la planification" icon={BarChart3}>{[["Enseignants affectés",92],["Volumes horaires renseignés",94],["Groupes configurés",100],["Salles disponibles",85]].map(([label,value]) => <div className="coverage-row" key={String(label)}><span>{label}</span><b>{value}%</b><div><i style={{ width: `${value}%` }}/></div></div>)}</Card><div className="recommendation-card"><Info/><div><h3>Recommandations</h3><p>Corrigez les blocages avant de lancer une génération officielle.</p><p>Vous pouvez générer un brouillon pour vérifier la couverture.</p></div></div></aside></div>
      <div className="diagnostic-footer"><button onClick={() => go("campaign")}><ArrowLeft/> Retour aux paramètres</button><button><Save/> Enregistrer et quitter</button><button className="primary" onClick={() => go("generate")} disabled={blockers.length > 0}><Play/> {blockers.length ? "Résoudre les problèmes" : "Générer un brouillon"} <ArrowRight/></button></div>
    </div>
  );
}
function Generate({
  go,
  notify,
}: {
  go: (p: string) => void;
  notify: (s: string) => void;
}) {
  const s = useEdu(),
    [unplaced, setUnplaced] = useState<string[]>([]),
    [running, setRunning] = useState(false);
  const generate = () => {
    setRunning(true);
    const selectedSubjects = campaignSubjects(s.nodes, s.subjects, s.campaign);
    if (!selectedSubjects.length) {
      notify(
        "Sélectionnez un périmètre contenant des matières avant de générer.",
      );
      setRunning(false);
      return;
    }
    const result = generateSchedule(
      s.teachers,
      selectedSubjects,
      s.rooms,
      s.sessions,
      s.campaign,
    );
    s.setSessions(result.sessions);
    setUnplaced(result.unplaced);
    s.setGenerationStatus(
      result.unplaced.length
        ? `${result.unplaced.length} affectation(s) non placée(s)`
        : "Génération terminée",
    );
    setRunning(false);
    notify(`${result.sessions.length} séances positionnées`);
  };
  return (
    <div className="two-col">
      <Card title="Génération intelligente" icon={Play}>
        <div className="generator">
          <div className="generator-icon">
            <CalendarDays size={48} />
          </div>
          <h2>Prêt à générer votre emploi du temps</h2>
          <p>
            Le simulateur recherche des créneaux compatibles avec les
            enseignants, les salles et les groupes, puis favorise les
            préférences et l'équilibre des journées.
          </p>
          <Btn disabled={running || !s.subjects.length} onClick={generate}>
            <Play size={18} />{" "}
            {running ? "Calcul en cours…" : "Générer l’emploi du temps"}
          </Btn>
        </div>
        {s.generationStatus && (
          <div className="summary-box">
            <CheckCircle2 color="#16a56a" />
            <div>
              <b>{s.generationStatus}</b>
              <p>Consultez les résultats et ajustez les séances.</p>
            </div>
          </div>
        )}
        {unplaced.length > 0 && (
          <div className="hint warning">
            <AlertTriangle size={16} /> Non placées : {unplaced.join(", ")}.
            Ajoutez des salles ou assouplissez les disponibilités.
          </div>
        )}
        <div className="button-row end">
          <Btn kind="secondary" onClick={() => go("calendar")}>
            Voir le calendrier <ArrowRight size={16} />
          </Btn>
        </div>
      </Card>
      <Card title="Résumé du périmètre" icon={ClipboardList}>
        {[
          ["Campagne", s.campaign.name],
          ["Période", s.campaign.period],
          ["Enseignants", s.teachers.length],
          ["Matières", s.subjects.length],
          ["Salles", s.rooms.length],
          ["Séances planifiées", s.sessions.length],
          ["Conflits", conflicts(s.sessions).length],
        ].map(([a, b]) => (
          <div className="list-line" key={a}>
            <span>{a}</span>
            <b>{b}</b>
          </div>
        ))}
        <div className="hint">
          Ce moteur local est une démonstration heuristique : il ne prouve pas
          l'optimalité et utilise des séances de 2 heures ; les volumes impairs
          nécessitent un ajustement.
        </div>
      </Card>
    </div>
  );
}
function Calendar({ notify }: { notify: (s: string) => void }) {
  const s = useEdu(),
    [group, setGroup] = useState("g-a"),
    [selected, setSelected] = useState(""),
    [day, setDay] = useState(0),
    [slot, setSlot] = useState(0),
    [room, setRoom] = useState("r1");
  const groups = s.nodes.filter(
    (n) => n.type === "classe" || n.type === "niveau",
  );
  const current = s.sessions.find((x) => x.id === selected);
  useEffect(() => {
    if (current) {
      setDay(current.day);
      setSlot(current.slot);
      setRoom(current.roomId);
    }
  }, [selected]);
  const move = () => {
    if (!current) return;
    const trial = s.sessions.map((x) =>
      x.id === current.id ? { ...x, day, slot, roomId: room } : x,
    );
    const problems = conflicts(trial);
    if (problems.length) {
      notify("Déplacement refusé : " + problems[0]);
      return;
    }
    const teacher = s.teachers.find((t) => t.id === current.teacherId);
    if (teacher && !teacher.available.includes(day)) {
      notify("Enseignant indisponible ce jour");
      return;
    }
    s.updateSession(current.id, { day, slot, roomId: room });
    notify("Séance déplacée sans conflit");
  };
  return (
    <div className="two-col wide-left">
      <Card
        title="Calendrier hebdomadaire"
        icon={CalendarDays}
        extra={<span className="pill">{s.sessions.length} séances</span>}
      >
        <div className="toolbar">
          <Field label="Groupe">
            <select value={group} onChange={(e) => setGroup(e.target.value)}>
              {groups.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
            </select>
          </Field>
          <span className="muted">
            {s.campaign.period} · {s.campaign.year}
          </span>
        </div>
        <div className="calendar-scroll">
          <div className="calendar-grid">
            <div className="cal-head">Heure</div>
            {DAYS.map((d) => (
              <div className="cal-head" key={d}>
                {d}
              </div>
            ))}
            {SLOTS.map((time, slotIndex) => (
              <div className="calendar-row" key={time}>
                <div className="cal-time">{time}</div>
                {DAYS.map((dayName, dayIndex) => {
                  const events = s.sessions.filter(
                    (x) =>
                      x.day === dayIndex &&
                      x.slot === slotIndex &&
                      x.groupId === group,
                  );
                  return (
                    <div className="cal-cell" key={dayName}>
                      {events.map((event) => {
                        const sub = s.subjects.find(
                          (x) => x.id === event.subjectId,
                        );
                        return (
                          <button
                            className={
                              "cal-event " +
                              (selected === event.id ? "active" : "")
                            }
                            key={event.id}
                            onClick={() => setSelected(event.id)}
                          >
                            <b>{sub?.name}</b>
                            <small>{names(s.rooms, event.roomId)}</small>
                            {event.locked && <Lock size={11} />}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        <div className="hint">
          Sélectionnez une séance pour la déplacer, changer sa salle ou la
          verrouiller. Les conflits bloquants sont refusés.
        </div>
      </Card>
      <Card title="Ajustement manuel" icon={Pencil}>
        {current ? (
          <>
            <div className="summary-box">
              <CalendarDays size={20} />
              <div>
                <b>{names(s.subjects, current.subjectId)}</b>
                <p>{names(s.teachers, current.teacherId)}</p>
              </div>
            </div>
            <Field label="Jour">
              <select value={day} onChange={(e) => setDay(+e.target.value)}>
                {DAYS.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Créneau">
              <select value={slot} onChange={(e) => setSlot(+e.target.value)}>
                {SLOTS.map((x, i) => (
                  <option key={x} value={i}>
                    {x}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Salle">
              <select value={room} onChange={(e) => setRoom(e.target.value)}>
                {s.rooms
                  .filter(
                    (r) =>
                      r.type ===
                      s.subjects.find((x) => x.id === current.subjectId)
                        ?.roomType,
                  )
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
              </select>
            </Field>
            <div className="stack">
              <Btn onClick={move}>
                <Save size={15} /> Appliquer le déplacement
              </Btn>
              <Btn
                kind="secondary"
                onClick={() =>
                  s.updateSession(current.id, { locked: !current.locked })
                }
              >
                {current.locked ? <Unlock size={15} /> : <Lock size={15} />}{" "}
                {current.locked ? "Déverrouiller" : "Verrouiller la séance"}
              </Btn>
            </div>
          </>
        ) : (
          <div className="empty">
            <CalendarDays size={38} />
            <p>Sélectionnez un cours dans le calendrier pour l'ajuster.</p>
          </div>
        )}
      </Card>
    </div>
  );
}
function Conflicts({ go }: { go: (p: string) => void }) {
  const s = useEdu(),
    issues = conflicts(s.sessions),
    missing = s.subjects.filter(
      (x) => !s.sessions.some((y) => y.subjectId === x.id),
    );
  return (
    <div className="two-col">
      <Card title="Contrôles avant publication" icon={ShieldCheck}>
        <div className="stats mini">
          <div className="stat">
            <div className="stat-icon green">
              <CheckCircle2 />
            </div>
            <div>
              <span>Séances placées</span>
              <strong>{s.sessions.length}</strong>
            </div>
          </div>
          <div className="stat">
            <div className="stat-icon red">
              <AlertTriangle />
            </div>
            <div>
              <span>Conflits</span>
              <strong>{issues.length}</strong>
            </div>
          </div>
        </div>
        {issues.length ? (
          issues.map((x, i) => (
            <div className="rule-row" key={i}>
              <AlertTriangle color="#dc3c55" />
              {x}
            </div>
          ))
        ) : (
          <div className="summary-box">
            <CheckCircle2 color="#16a56a" />
            <div>
              <b>Aucun conflit de ressources</b>
              <p>Les séances générées ne se chevauchent pas.</p>
            </div>
          </div>
        )}
        {missing.length > 0 && (
          <div className="hint warning">
            <AlertTriangle size={16} /> {missing.length} matière(s) sans séance
            : {missing.map((x) => x.name).join(", ")}
          </div>
        )}
        <div className="button-row">
          <Btn kind="secondary" onClick={() => go("calendar")}>
            Corriger le calendrier
          </Btn>
          <Btn
            onClick={() => go("publish")}
            disabled={
              issues.length > 0 || missing.length > 0 || !s.sessions.length
            }
          >
            Valider <ArrowRight size={15} />
          </Btn>
        </div>
      </Card>
      <Card title="Contrôles de cohérence" icon={ClipboardList}>
        {[
          "Aucun enseignant en double réservation",
          "Aucune salle en double réservation",
          "Aucun groupe en double réservation",
          "Affectations complètes",
        ].map((x, i) => (
          <div className="rule-row" key={x}>
            {(i < 3 ? issues.length === 0 : missing.length === 0) ? (
              <CheckCircle2 color="#16a56a" />
            ) : (
              <AlertTriangle color="#d99a1a" />
            )}
            {x}
          </div>
        ))}
        <div className="hint">
          La validation de ce prototype ne remplace pas les contrôles
          pédagogiques et réglementaires du moteur de production.
        </div>
      </Card>
    </div>
  );
}
function Publish({ notify }: { notify: (s: string) => void }) {
  const s = useEdu(),
    issues = conflicts(s.sessions),
    scope = campaignSubjects(s.nodes, s.subjects, s.campaign),
    missing = scheduleCoverage(scope, s.sessions).filter((x) => x.missing > 0),
    can =
      s.sessions.length > 0 &&
      scope.length > 0 &&
      !issues.length &&
      !missing.length;
  const [reason, setReason] = useState("");
  const [publishMode, setPublishMode] = useState("now");
  const status = s.approvalStatus || "draft";
  const print = () => window.print();
  return (
    <div className="publication-screen">
      <div className="planning-steps" aria-label="Étapes de planification">
        {[
          ["Paramètres", true],
          ["Diagnostic", true],
          ["Propositions", true],
          ["Validation & publication", status === "published"],
        ].map(([label, complete], index) => (
          <div className={index === 3 ? "active" : "complete"} key={String(label)}>
            <span>{complete ? <Check size={16} /> : index + 1}</span><b>{label}</b>
          </div>
        ))}
      </div>
      <div className="campaign-banner">
        <CalendarDays size={22} />
        <div><b>Campagne : {s.campaign.name} ({s.campaign.year})</b><small>Douala · Génie logiciel · {s.campaign.period}</small></div>
        <span className="pill success">✓ Planification générée</span>
      </div>
      <div className="publication-tabs"><button className="active"><ShieldCheck/> Validation et publication</button><button><Clock3/> Versions & historique</button><button><Layers3/> Différences</button></div>
      <div className="publication-layout"><section className="publication-main">
        <div className="publication-block"><h3><span>1</span><ShieldCheck/> Proposition à valider</h3><div className="proposal-summary"><div><b>Proposition 1 — Recommandée</b><small>{status === "published" ? "Version publiée" : "Générée par le moteur de planification"}</small></div><strong>92%<small>Qualité globale</small></strong><strong>{missing.length ? 0 : 100}%<small>Heures planifiées</small></strong><strong>{issues.length}<small>Conflit</small></strong><button onClick={() => s.setPage("calendar")}><CalendarDays/> Voir le planning</button></div></div>
        <div className="publication-block"><h3><span>2</span><Users/> Circuit de validation</h3><div className="approval-flow"><article className="done"><Check/><b>Planificateur</b><small>Validé</small></article><ArrowRight/><article className={status === "review" ? "active" : status === "approved" || status === "published" ? "done" : ""}><Users/><b>Responsable pédagogique</b><small>{status === "draft" ? "À soumettre" : status === "review" ? "Validation en attente" : "Validé"}</small></article><ArrowRight/><article className={status === "approved" || status === "published" ? "done" : ""}><Clock3/><b>Direction académique</b><small>{status === "approved" || status === "published" ? "Validé" : "En attente"}</small></article><ArrowRight/><article><Lock/><b>Direction générale</b><small>Optionnel</small></article></div>{status === "review" && <div className="correction-row"><input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Motif d’une demande de correction"/><button disabled={!reason.trim()} onClick={() => {s.requestChanges(reason.trim()); setReason(""); notify("Demande de correction enregistrée");}}>Demander des corrections</button></div>}</div>
        <div className="publication-block"><h3><span>3</span><ClipboardList/> Récapitulatif avant publication</h3><div className="publication-recap"><div>{[["Filières concernées","Génie logiciel"],["Niveaux","Licence 1, Licence 2"],["Groupes",s.nodes.filter((node) => node.type === "classe").length],["Période",`${s.campaign.period} · ${s.campaign.year}`]].map(([label,value]) => <div className="list-line" key={String(label)}><span>{label}</span><b>{value}</b></div>)}</div><div className="recap-ok"><p>✓ {s.subjects.length} matières planifiées</p><p>✓ {s.sessions.length} séances générées</p><p>✓ {s.teachers.length} enseignants mobilisés</p><p>✓ {s.rooms.length} salles disponibles</p><p>✓ {issues.length ? `${issues.length} conflit(s)` : "Aucun conflit détecté"}</p></div></div></div>
        <div className="publication-block"><h3><span>4</span><Send/> Mode de publication</h3><div className="publish-modes">{[["now","Publier maintenant","Rendre l’emploi du temps disponible"],["later","Publier à une date","Choisir une date et une heure"],["draft","Enregistrer en brouillon","Conserver sans publier"]].map(([value,label,hint]) => <button className={publishMode === value ? "active" : ""} onClick={() => setPublishMode(value)} key={value}><span>{publishMode === value ? "●" : "○"}</span><b>{label}</b><small>{hint}</small></button>)}</div></div>
      </section><aside className="publication-aside"><Card title="Versions de l’emploi du temps" icon={Clock3}>{s.versions?.length ? [...s.versions].reverse().map((version) => <div className="version-row" key={version.version}><span>v{version.version}</span><div><b>{version.campaignName}</b><small>{new Date(version.publishedAt).toLocaleString("fr-FR")}</small></div><span className="status-badge active">Actuelle</span></div>) : <div className="version-row"><span>v1</span><div><b>Brouillon initial</b><small>Version de travail</small></div></div>}</Card><Card title="Notifications à la publication" icon={Send}><label className="check-line"><input type="checkbox" defaultChecked/>Informer les enseignants</label><label className="check-line"><input type="checkbox" defaultChecked/>Informer les étudiants</label><label className="check-line"><input type="checkbox" defaultChecked/>Envoyer un résumé des changements</label></Card><div className="publication-info"><Info/><div><h3>Et après la publication ?</h3><p>Le planning sera accessible dans les espaces concernés.</p><p>Chaque modification créera une nouvelle version conservée.</p></div></div></aside></div>
      {!can && <div className="hint warning"><AlertTriangle/> Corrigez les conflits et complétez les volumes horaires avant de soumettre.</div>}
      <div className="publication-footer"><button onClick={() => s.setPage("calendar")}><ArrowLeft/> Retour aux propositions</button><button onClick={print}><Save/> Enregistrer comme version</button>{status === "draft" && <button className="primary" disabled={!can} onClick={() => {s.submitReview(); notify("Planning soumis à validation (simulation)");}}><Send/> Soumettre à validation</button>}{status === "review" && <button className="primary" disabled={!can} onClick={() => {s.approve(); notify("Planning approuvé (simulation)");}}><Check/> Approuver</button>}{status === "approved" && <button className="primary" disabled={!can} onClick={() => {s.publishVersion(); notify("Nouvelle version publiée localement");}}><Send/> Publier la version</button>}{status === "published" && <span className="published-state"><CheckCircle2/> Version publiée</span>}</div>
    </div>
  );
}
function RulesPage({ notify }: { notify: (s: string) => void }) {
  const s = useEdu();
  const [template, setTemplate] = useState("Journée");
  return <div className="three-col">
    <Card title="Modèles de fonctionnement" icon={Clock3}>
      {[
        ["Journée", "08:00 – 17:15", "Lundi à vendredi"],
        ["Soirée", "17:30 – 21:30", "Lundi à samedi"],
        ["Week-end", "08:00 – 18:00", "Samedi et dimanche"],
      ].map(([name, hours, days]) => <button key={name} className={`teacher-item ${template === name ? "selected" : ""}`} onClick={() => { setTemplate(name); notify(`Modèle ${name} appliqué à la simulation`); }}><Clock3 size={20}/><span><b>{name}</b><small>{hours} · {days}</small></span><ChevronRight size={16}/></button>)}
    </Card>
    <Card title="Créneaux et pauses" icon={CalendarDays}>
      <div className="summary-box"><CalendarDays size={22}/><div><b>{template}</b><p>Règles héritées par défaut par tous les campus.</p></div></div>
      {SLOTS.map((slot, index) => <div className="list-line" key={slot}><span>Créneau {index + 1}</span><b>{slot}</b><span className="pill success">Actif</span></div>)}
      <Field label="Pause minimale entre deux blocs"><select value={s.campaign.breakMinutes} onChange={(e) => s.setCampaign({ breakMinutes: +e.target.value })}><option value={0}>Aucune</option><option value={15}>15 minutes</option><option value={30}>30 minutes</option></select></Field>
    </Card>
    <Card title="Héritage et sécurité" icon={ShieldCheck}>
      {[
        "Pas de double réservation enseignant",
        "Pas de double réservation salle",
        "Respect des indisponibilités confirmées",
        "Surcharge locale autorisée par campus",
      ].map((rule) => <div className="rule-row" key={rule}><CheckCircle2 color="#18a957"/><span>{rule}</span><Lock size={15}/></div>)}
      <div className="hint">Les règles bloquantes restent verrouillées. Les préférences sont configurées dans chaque campagne.</div>
    </Card>
  </div>;
}

function AcademicsPage({ notify }: { notify: (s: string) => void }) {
  const s = useEdu();
  const levels = s.nodes.filter((node) => node.type === "niveau");
  const classes = s.nodes.filter((node) => node.type === "classe");
  const [parentId, setParentId] = useState(levels[0]?.id || "n2");
  const [className, setClassName] = useState("L2-GL-A");
  const createClass = () => {
    if (!className.trim()) return notify("Le nom de la classe est obligatoire");
    s.addNode({ parentId, type: "classe", name: className.trim(), code: className.trim().toUpperCase(), description: "80 étudiants" });
    setClassName("");
    notify("Classe créée et disponible dans les programmes");
  };
  const splitGroups = () => {
    const parent = classes.at(-1)?.id || classes[0]?.id;
    if (!parent) return notify("Créez d’abord une classe");
    ["TD1", "TD2", "TP1", "TP2", "TP3", "TP4"].forEach((suffix) => s.addNode({ parentId: parent, type: "classe", name: `${names(s.nodes, parent)}-${suffix}`, code: suffix, description: suffix.startsWith("TD") ? "40 étudiants" : "20 étudiants" }));
    notify("2 groupes TD et 4 groupes TP ont été créés");
  };
  return <div className="two-col wide-left">
    <Card title="Année et organisation pédagogique" icon={GraduationCap} extra={<span className="pill success">2026–2027 active</span>}>
      <div className="stats mini"><div className="stat"><div className="stat-icon"><Layers3/></div><div><span>Niveaux</span><strong>{levels.length}</strong></div></div><div className="stat"><div className="stat-icon"><Users/></div><div><span>Classes et groupes</span><strong>{classes.length}</strong></div></div></div>
      <div className="table-wrap"><table><thead><tr><th>Filière / niveau</th><th>Classe ou groupe</th><th>Type</th><th>Effectif</th></tr></thead><tbody>{classes.map((node) => <tr key={node.id}><td>{names(s.nodes, node.parentId || "")}</td><td><b>{node.name}</b></td><td><span className="pill">{node.code.includes("TP") ? "TP" : node.code.includes("TD") ? "TD" : "Classe"}</span></td><td>{node.description || "À renseigner"}</td></tr>)}</tbody></table></div>
    </Card>
    <Card title="Créer une classe et ses groupes" icon={Plus}>
      <Field label="Niveau"><select value={parentId} onChange={(e) => setParentId(e.target.value)}>{levels.map((level) => <option value={level.id} key={level.id}>{level.name}</option>)}</select></Field>
      <Field label="Nom de la classe"><input value={className} onChange={(e) => setClassName(e.target.value)} placeholder="L2-GL-A"/></Field>
      <Btn onClick={createClass}><Plus size={16}/> Créer la classe</Btn>
      <div className="hint">Répartition recommandée pour 80 étudiants : 1 groupe CM, 2 groupes TD de 40 et 4 groupes TP de 20.</div>
      <Btn kind="secondary" onClick={splitGroups}><Copy size={16}/> Créer 2 TD et 4 TP</Btn>
    </Card>
  </div>;
}

function Workloads() {
  const s = useEdu();
  return <Card title="Charges horaires des enseignants" icon={BarChart3} extra={<span className="pill">Calculées depuis les affectations</span>}>
    <div className="table-wrap"><table><thead><tr><th>Enseignant</th><th>Enseignements</th><th>Charge affectée</th><th>Maximum</th><th>Occupation</th></tr></thead><tbody>{s.teachers.map((teacher) => { const items = s.subjects.filter((subject) => subject.teacherId === teacher.id); const load = items.reduce((sum, subject) => sum + subject.hours, 0); const rate = Math.min(100, Math.round(load / teacher.maxHours * 100)); return <tr key={teacher.id}><td><b>{teacher.name}</b></td><td>{items.map((item) => item.name).join(", ") || "Aucune"}</td><td>{load} h</td><td>{teacher.maxHours} h</td><td><div className="progress"><i style={{ width: `${rate}%` }}/></div><small>{rate} %</small></td></tr>; })}</tbody></table></div>
  </Card>;
}

function PlanningDashboard({ go }: { go: (page: string) => void }) {
  const s = useEdu();
  const scope = campaignSubjects(s.nodes, s.subjects, s.campaign);
  const coverage = scheduleCoverage(scope, s.sessions);
  const expected = coverage.reduce((sum, item) => sum + item.required, 0);
  const planned = coverage.reduce((sum, item) => sum + item.planned, 0);
  const issues = conflicts(s.sessions).length;
  return <>
    <div className="stats"><div className="stat"><div className="stat-icon"><CalendarDays/></div><div><span>Campagne active</span><strong>1</strong></div></div><div className="stat"><div className="stat-icon"><Clock3/></div><div><span>Heures attendues</span><strong>{expected}</strong></div></div><div className="stat"><div className="stat-icon green"><CheckCircle2/></div><div><span>Heures planifiées</span><strong>{planned}</strong></div></div><div className="stat"><div className="stat-icon red"><AlertTriangle/></div><div><span>Conflits connus</span><strong>{issues}</strong></div></div></div>
    <div className="two-col"><Card title="Campagne en cours" icon={CalendarDays}><div className="summary-box"><CalendarDays size={26}/><div><b>{s.campaign.name}</b><p>{s.campaign.year} · {s.campaign.period}</p></div></div><div className="list-line"><span>Couverture réelle</span><b>{expected ? Math.min(100, Math.round(planned / expected * 100)) : 0} %</b></div><div className="list-line"><span>Statut</span><b>{s.approvalStatus}</b></div><div className="button-row"><Btn onClick={() => go("constraints")}>Lancer le diagnostic</Btn><Btn kind="secondary" onClick={() => go("calendar")}>Ouvrir le calendrier</Btn></div></Card><Card title="Actions recommandées" icon={ClipboardList}>{!s.sessions.length ? <button className="task" onClick={() => go("campaign")}><span className="task-number">1</span><span>Préparer puis générer la campagne</span><ChevronRight/></button> : <><button className="task" onClick={() => go("conflicts")}><span className="task-number"><ShieldCheck size={16}/></span><span>Contrôler la faisabilité et la couverture</span><ChevronRight/></button><button className="task" onClick={() => go("publish")}><span className="task-number"><Send size={16}/></span><span>Soumettre la version à validation</span><ChevronRight/></button></>}</Card></div>
  </>;
}
function Operations({ notify }: { notify: (s: string) => void }) {
  const s = useEdu(),
    [sessionId, setSessionId] = useState(""),
    [kind, setKind] = useState<"absence" | "salle" | "report" | "annulation">(
      "absence",
    ),
    [reason, setReason] = useState(""),
    [day, setDay] = useState(0),
    [slot, setSlot] = useState(0),
    [roomId, setRoomId] = useState("");
  const current = s.sessions.find((x) => x.id === sessionId);
  const submit = () => {
    if (!current || !reason.trim()) {
      notify("Sélectionnez une séance et précisez le motif");
      return;
    }
    s.requestChange({
      sessionId: current.id,
      kind,
      reason: reason.trim(),
      targetDay: kind === "report" ? day : undefined,
      targetSlot: kind === "report" ? slot : undefined,
      targetRoomId: kind === "salle" ? roomId : undefined,
    });
    setReason("");
    notify("Demande enregistrée dans la simulation");
  };
  return (
    <div className="two-col">
      <Card title="Signaler un changement" icon={RefreshCw}>
        <p className="muted">
          Les modifications d'un planning publié sont préparées dans une
          nouvelle version brouillon après approbation.
        </p>
        <Field label="Séance concernée">
          <select
            value={sessionId}
            onChange={(e) => {
              const id = e.target.value;
              setSessionId(id);
              const v = s.sessions.find((x) => x.id === id);
              if (v) {
                setDay(v.day);
                setSlot(v.slot);
                setRoomId(v.roomId);
              }
            }}
          >
            <option value="">Choisir une séance</option>
            {s.sessions.map((x) => (
              <option key={x.id} value={x.id}>
                {names(s.subjects, x.subjectId)} · {DAYS[x.day]} ·{" "}
                {SLOTS[x.slot]} · {names(s.rooms, x.roomId)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Type de demande">
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as typeof kind)}
          >
            <option value="absence">
              Absence de l'enseignant (signalement)
            </option>
            <option value="salle">Changer de salle</option>
            <option value="report">Reporter une séance</option>
            <option value="annulation">Annuler une séance</option>
          </select>
        </Field>
        {kind === "report" && (
          <div className="form-grid">
            <Field label="Nouveau jour">
              <select value={day} onChange={(e) => setDay(+e.target.value)}>
                {DAYS.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Nouveau créneau">
              <select value={slot} onChange={(e) => setSlot(+e.target.value)}>
                {SLOTS.map((t, i) => (
                  <option key={t} value={i}>
                    {t}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
        {kind === "salle" && (
          <Field label="Salle proposée">
            <select value={roomId} onChange={(e) => setRoomId(e.target.value)}>
              <option value="">Choisir une salle</option>
              {s.rooms
                .filter(
                  (r) =>
                    r.type ===
                    s.subjects.find((x) => x.id === current?.subjectId)
                      ?.roomType,
                )
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
            </select>
          </Field>
        )}
        <Field label="Motif">
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Décrivez le changement nécessaire"
          />
        </Field>
        <Btn
          disabled={
            !sessionId || !reason.trim() || (kind === "salle" && !roomId)
          }
          onClick={submit}
        >
          <Plus size={16} /> Enregistrer la demande
        </Btn>
        <div className="hint">
          L'absence est un signalement uniquement : elle ne crée pas
          automatiquement un remplaçant. Aucune notification externe n'est
          envoyée.
        </div>
      </Card>
      <Card title="Demandes et décisions" icon={ClipboardList}>
        {(s.changeRequests || []).length ? (
          <div className="task-list">
            {[...(s.changeRequests || [])].reverse().map((r) => (
              <div className="task" key={r.id}>
                <div style={{ flex: 1 }}>
                  <b>
                    {r.kind === "absence"
                      ? "Absence"
                      : r.kind === "salle"
                        ? "Changement de salle"
                        : r.kind === "report"
                          ? "Report"
                          : "Annulation"}{" "}
                    ·{" "}
                    {names(
                      s.subjects,
                      s.sessions.find((x) => x.id === r.sessionId)?.subjectId ||
                        "",
                    )}
                  </b>
                  <p className="muted small">
                    {r.reason} ·{" "}
                    {r.status === "pending"
                      ? "En attente"
                      : r.status === "approved"
                        ? "Approuvée"
                        : "Rejetée"}
                  </p>
                  {r.status === "pending" && (
                    <div className="button-row">
                      <Btn
                        kind="secondary"
                        onClick={() => {
                          const result = s.resolveChange(r.id, false);
                          notify(result.message);
                        }}
                      >
                        Rejeter
                      </Btn>
                      <Btn
                        onClick={() => {
                          const result = s.resolveChange(r.id, true);
                          notify(result.message);
                        }}
                      >
                        Approuver
                      </Btn>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty">
            <ClipboardList size={32} />
            <p>Aucune demande de changement pour le moment.</p>
          </div>
        )}
        <div className="hint">
          Cette démonstration n'applique pas de séparation de rôles à
          l'approbation. Toute modification approuvée revient au brouillon et
          doit être republiée.
        </div>
      </Card>
    </div>
  );
}
function ThemeStudio({ notify }: { notify: (s: string) => void }) {
  const s = useEdu(),
    t = s.theme;
  return (
    <div className="two-col">
      <Card title="Identité visuelle" icon={Palette}>
        <Field label="Nom de la plateforme">
          <input
            value={t.brand}
            onChange={(e) => s.setTheme({ brand: e.target.value })}
          />
        </Field>
        <div className="form-grid">
          <Field label="Couleur principale">
            <input
              type="color"
              value={t.primary}
              onChange={(e) => s.setTheme({ primary: e.target.value })}
            />
          </Field>
          <Field label="Couleur du menu">
            <input
              type="color"
              value={t.nav}
              onChange={(e) => s.setTheme({ nav: e.target.value })}
            />
          </Field>
          <Field label="Arrondi des cartes">
            <input
              type="range"
              min={0}
              max={28}
              value={t.radius}
              onChange={(e) => s.setTheme({ radius: +e.target.value })}
            />
            <small>{t.radius} px</small>
          </Field>
          <Field label="Police">
            <select
              value={t.font}
              onChange={(e) => s.setTheme({ font: e.target.value })}
            >
              <option value="Inter, Arial, sans-serif">Inter / Arial</option>
              <option value="Arial, sans-serif">Arial</option>
              <option value="Georgia, serif">Georgia</option>
              <option value="system-ui, sans-serif">System UI</option>
            </select>
          </Field>
        </div>
        <label className="switch-row">
          <span>
            <b>Affichage compact</b>
            <small>Réduit les espacements de l'interface.</small>
          </span>
          <input
            type="checkbox"
            checked={t.compact}
            onChange={(e) => s.setTheme({ compact: e.target.checked })}
          />
        </label>
        <div className="button-row">
          <Btn
            kind="secondary"
            onClick={() => {
              s.setTheme({
                brand: "EduPlan",
                primary: "#075EEB",
                nav: "#061B3A",
                radius: 10,
                font: '"Plus Jakarta Sans", Inter, Arial, sans-serif',
                compact: false,
              });
              notify("Thème par défaut restauré");
            }}
          >
            <RotateCcw size={15} /> Restaurer le thème
          </Btn>
        </div>
      </Card>
      <Card title="Aperçu en direct" icon={Eye}>
        <div className="theme-preview">
          <div className="preview-nav" style={{ background: t.nav }}>
            <GraduationCap /> {t.brand}
          </div>
          <div className="preview-body">
            <div className="preview-heading">Tableau de bord</div>
            <div className="preview-card">
              <b>Campagne académique</b>
              <p>Configuration et planification intelligente</p>
              <button
                style={{ background: t.primary, borderRadius: t.radius / 2 }}
              >
                Nouvelle campagne
              </button>
            </div>
            <div className="preview-grid">
              <div />
              <div />
              <div />
            </div>
          </div>
        </div>
        <div className="hint">
          Les modifications s'appliquent instantanément à toutes les pages et
          sont conservées dans le navigateur.
        </div>
      </Card>
    </div>
  );
}
export default function Page() {
  return (
    <AuthGate>
      <DatabaseBridge />
      <App />
    </AuthGate>
  );
}
