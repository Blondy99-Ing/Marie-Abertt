"use client";

import Link from "next/link";
import { Check, ChevronDown, X, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { avatarTone, initials } from "@/lib/format";

/* ═══ Boutons ════════════════════════════════════════════════ */

type Variant = "primary" | "secondary" | "ghost" | "danger" | "success" | "soft";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-linear-to-b from-brand-600 to-brand-700 text-white shadow-button hover:shadow-button-hover hover:brightness-110 disabled:from-brand-200 disabled:to-brand-200 disabled:text-white disabled:shadow-none disabled:brightness-100",
  secondary: "border border-line bg-white text-ink shadow-xs hover:border-brand-200 hover:bg-brand-50 hover:shadow-card disabled:text-muted/60 disabled:shadow-none",
  ghost: "text-muted hover:bg-brand-50 hover:text-ink",
  danger: "border border-red-200 bg-white text-red-700 shadow-xs hover:border-red-300 hover:bg-red-50",
  success: "bg-linear-to-b from-emerald-600 to-emerald-700 text-white shadow-button hover:brightness-110",
  soft: "border border-brand-200 bg-brand-50 text-brand-700 hover:border-brand-600/40 hover:bg-brand-100",
};
const SIZES: Record<Size, string> = {
  sm: "min-h-9 px-3 text-[13px] gap-1.5",
  md: "min-h-11 md:min-h-10 px-4 text-sm gap-2",
  lg: "min-h-12 px-5 text-[15px] gap-2",
};

export function buttonClass(variant: Variant = "secondary", size: Size = "md", extra?: string) {
  return cn(
    "inline-flex cursor-pointer items-center justify-center rounded-lg font-semibold active:scale-[0.97] disabled:cursor-not-allowed disabled:active:scale-100",
    VARIANTS[variant],
    SIZES[size],
    extra,
  );
}

export function Button({
  variant = "secondary",
  size = "md",
  icon: Icon,
  iconRight: IconRight,
  className,
  children,
  type = "button",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  icon?: LucideIcon;
  iconRight?: LucideIcon;
}) {
  return (
    <button type={type} data-variant={variant} className={buttonClass(variant, size, className)} {...rest}>
      {Icon && <Icon aria-hidden className="size-4 shrink-0" />}
      {children}
      {IconRight && <IconRight aria-hidden className="size-4 shrink-0" />}
    </button>
  );
}

export function ButtonLink({
  href,
  variant = "secondary",
  size = "md",
  icon: Icon,
  iconRight: IconRight,
  className,
  children,
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  icon?: LucideIcon;
  iconRight?: LucideIcon;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)}>
      {Icon && <Icon aria-hidden className="size-4 shrink-0" />}
      {children}
      {IconRight && <IconRight aria-hidden className="size-4 shrink-0" />}
    </Link>
  );
}

/* ═══ Badges, tuiles, avatars ════════════════════════════════ */

export type Tone = "blue" | "green" | "orange" | "red" | "violet" | "gray" | "navy";

const BADGE: Record<Tone, string> = {
  blue: "bg-brand-50 text-brand-700 ring-brand-100",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-100",
  orange: "bg-amber-50 text-amber-800 ring-amber-100",
  red: "bg-red-50 text-red-700 ring-red-100",
  violet: "bg-violet-50 text-violet-700 ring-violet-100",
  gray: "bg-slate-100 text-slate-700 ring-slate-200",
  navy: "bg-navy-900 text-white ring-navy-900",
};

export function Badge({
  tone = "blue",
  icon: Icon,
  children,
  className,
}: {
  tone?: Tone;
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset",
        BADGE[tone],
        className,
      )}
    >
      {Icon && <Icon aria-hidden className="size-3.5" />}
      {children}
    </span>
  );
}

const TILE: Record<Tone, string> = {
  blue: "bg-brand-50 text-brand-600",
  green: "bg-emerald-50 text-emerald-600",
  orange: "bg-amber-50 text-amber-600",
  red: "bg-red-50 text-red-600",
  violet: "bg-violet-50 text-violet-600",
  gray: "bg-slate-100 text-slate-600",
  navy: "bg-navy-900 text-white",
};

export function IconTile({ icon: Icon, tone = "blue", size = "md" }: { icon: LucideIcon; tone?: Tone; size?: "sm" | "md" | "lg" }) {
  const box = size === "sm" ? "size-8 rounded-lg" : size === "lg" ? "size-12 rounded-xl" : "size-10 rounded-xl";
  const ic = size === "sm" ? "size-4" : size === "lg" ? "size-6" : "size-5";
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center ring-1 ring-inset ring-current/10", box, TILE[tone])}>
      <Icon aria-hidden className={ic} />
    </span>
  );
}

export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" | "xl" }) {
  const s = { sm: "size-7 text-[11px]", md: "size-9 text-xs", lg: "size-12 text-sm", xl: "size-20 text-xl" }[size];
  return (
    <span
      aria-hidden
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-bold", s, avatarTone(name))}
    >
      {initials(name)}
    </span>
  );
}

/* ═══ Cartes et en-têtes ═════════════════════════════════════ */

export function Card({ className, children, as: As = "section", id }: { className?: string; children: ReactNode; as?: "section" | "div" | "article" | "aside"; id?: string }) {
  return (
    <As id={id} className={cn("rounded-xl border border-line bg-white shadow-card transition-[box-shadow,border-color] duration-200", className)}>
      {children}
    </As>
  );
}

export function CardHeader({
  icon,
  title,
  subtitle,
  right,
  className,
  level = 2,
}: {
  icon?: LucideIcon;
  title: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  className?: string;
  level?: 2 | 3;
}) {
  const H = level === 2 ? "h2" : "h3";
  const Icon = icon;
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4", className)}>
      <div className="flex min-w-0 items-start gap-3">
        {Icon && <IconTile icon={Icon} size="sm" />}
        <div className="min-w-0 self-center">
          <H className="text-[15px] font-bold leading-6 text-ink">{title}</H>
          {subtitle && <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p>}
        </div>
      </div>
      {right && <div className="flex shrink-0 flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

export function PageHeader({
  icon,
  title,
  subtitle,
  actions,
  inferred,
}: {
  icon?: LucideIcon;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  inferred?: boolean;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-4">
        {icon && (
          <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-brand-600 to-navy-800 text-white shadow-button">
            {(() => { const I = icon; return <I aria-hidden className="size-6" />; })()}
          </span>
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-ink md:text-[26px]">{title}</h1>
            {inferred && <InferredBadge />}
          </div>
          {subtitle && <p className="mt-1 max-w-3xl text-[15px] text-muted">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function InferredBadge() {
  return (
    <span
      title="Cet écran n'existe pas dans les maquettes : il a été ajouté pour garder le parcours continu."
      className="inline-flex items-center rounded-md border border-dashed border-amber-400 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800"
    >
      Écran déduit — pas de maquette
    </span>
  );
}

export function SectionNumber({ n }: { n: number }) {
  return (
    <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-brand-600 text-[13px] font-bold text-brand-600">
      {n}
    </span>
  );
}

/* ═══ Formulaires ════════════════════════════════════════════ */

export const inputClass =
  "w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-ink shadow-xs placeholder:text-muted/70 transition-[border-color,box-shadow,background-color] duration-150 hover:border-navy-200 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:bg-slate-50 disabled:text-muted disabled:shadow-none disabled:hover:border-line aria-invalid:border-red-400";

export function Field({
  label,
  required,
  optional,
  hint,
  error,
  children,
  htmlFor,
  className,
}: {
  label: string;
  required?: boolean;
  optional?: boolean;
  hint?: string;
  error?: string;
  children: ReactNode;
  htmlFor: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-semibold text-ink">
        {label}
        {required && <span className="text-red-600"> *</span>}
        {optional && <span className="font-normal text-muted"> (optionnel)</span>}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-err`} className="mt-1.5 text-[13px] font-medium text-red-700">
          {error}
        </p>
      ) : (
        hint && <p className="mt-1.5 text-[13px] text-muted">{hint}</p>
      )}
    </div>
  );
}

export function Select({ className, children, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select className={cn(inputClass, "cursor-pointer appearance-none pr-9", className)} {...rest}>
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors",
          checked ? "bg-brand-600" : "bg-slate-300",
        )}
      >
        <span
          aria-hidden
          className={cn("inline-block size-5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-5.5" : "translate-x-0.5")}
        />
        <span className="sr-only">{label}</span>
      </button>
      <span className="text-sm">
        <span className="font-semibold text-ink">{label}</span>
        {description && <span className="mt-0.5 block text-[13px] text-muted">{description}</span>}
      </span>
    </label>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  indeterminate,
  className,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  indeterminate?: boolean;
  className?: string;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = Boolean(indeterminate);
  }, [indeterminate]);
  return (
    <label className={cn("flex cursor-pointer items-center gap-2.5 text-sm text-ink", disabled && "cursor-not-allowed opacity-60", className)}>
      <input
        ref={ref}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="size-[18px] shrink-0 cursor-pointer rounded accent-brand-600"
      />
      <span>{label}</span>
    </label>
  );
}

export function Radio({
  checked,
  onChange,
  label,
  name,
  className,
}: {
  checked: boolean;
  onChange: () => void;
  label: ReactNode;
  name: string;
  className?: string;
}) {
  return (
    <label className={cn("flex cursor-pointer items-center gap-2.5 text-sm text-ink", className)}>
      <input type="radio" name={name} checked={checked} onChange={onChange} className="size-[18px] shrink-0 cursor-pointer accent-brand-600" />
      <span>{label}</span>
    </label>
  );
}

/** Carte sélectionnable (type de salle, type de planification…). */
export function ChoiceCard({
  selected,
  onSelect,
  icon: Icon,
  title,
  subtitle,
  name,
}: {
  selected: boolean;
  onSelect: () => void;
  icon?: LucideIcon;
  title: string;
  subtitle?: string;
  name: string;
}) {
  return (
    <label
      className={cn(
        "relative flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border px-3 py-3 text-center transition-[border-color,background-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-card",
        selected ? "border-brand-600 bg-brand-50 text-brand-700 ring-1 ring-brand-600" : "border-line bg-white text-ink hover:border-brand-200",
      )}
    >
      <input type="radio" name={name} checked={selected} onChange={onSelect} className="sr-only" />
      {Icon && <Icon aria-hidden className="size-5" />}
      <span className="text-[13px] font-semibold leading-tight">{title}</span>
      {subtitle && <span className="text-xs text-muted">{subtitle}</span>}
      {selected && (
        <span className="absolute right-1.5 top-1.5 inline-flex size-4 items-center justify-center rounded-full bg-brand-600 text-white">
          <Check aria-hidden className="size-3" />
        </span>
      )}
    </label>
  );
}

/* ═══ Onglets ════════════════════════════════════════════════ */

export interface TabItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  count?: number;
}

export function Tabs({
  tabs,
  value,
  onChange,
  className,
  label,
}: {
  tabs: TabItem[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
  label: string;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next = (i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    onChange(tabs[next].id);
    refs.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className={cn("flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line", className)}>
      {tabs.map((t, i) => {
        const active = t.id === value;
        const Icon = t.icon;
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="tab"
            type="button"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKey(e, i)}
            className={cn(
              "-mb-px inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-t-lg border-b-2 px-3.5 py-3 text-sm font-semibold",
              active ? "border-brand-600 text-brand-700" : "border-transparent text-muted hover:border-navy-200 hover:bg-brand-50/70 hover:text-ink",
            )}
          >
            {Icon && <Icon aria-hidden className="size-4" />}
            {t.label}
            {t.count !== undefined && (
              <span className={cn("rounded-full px-1.5 text-xs", active ? "bg-brand-600 text-white" : "bg-amber-100 text-amber-800")}>{t.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ═══ Stepper (assistants) ═══════════════════════════════════ */

export function Stepper({
  steps,
  current,
  onStep,
  className,
}: {
  steps: Array<{ label: string; sub?: string; href?: string }>;
  current: number;
  onStep?: (i: number) => void;
  className?: string;
}) {
  return (
    <nav aria-label="Étapes" className={cn("rounded-xl border border-line bg-white px-3 py-3 shadow-card md:px-5", className)} data-stepper>
      <ol className="flex items-center gap-2 overflow-x-auto">
        {steps.map((s, i) => {
          const done = i < current;
          const active = i === current;
          const content = (
            <>
              <span
                className={cn(
                  "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                  done && "bg-emerald-600 text-white",
                  active && "bg-brand-600 text-white ring-4 ring-brand-100",
                  !done && !active && "border-2 border-line text-muted",
                )}
              >
                {done ? <Check aria-hidden className="size-4" /> : i + 1}
              </span>
              <span className="min-w-0 text-left">
                <span className={cn("block whitespace-nowrap text-sm font-semibold", active ? "text-brand-700" : "text-ink")}>{s.label}</span>
                {s.sub && <span className="block whitespace-nowrap text-xs text-muted">{s.sub}</span>}
              </span>
            </>
          );
          const cls = "flex shrink-0 items-center gap-2.5 rounded-lg px-1 py-0.5";
          return (
            <li key={s.label} className="flex shrink-0 items-center gap-2" aria-current={active ? "step" : undefined}>
              {s.href ? (
                <Link href={s.href} className={cn(cls, "hover:bg-brand-50")}>
                  {content}
                </Link>
              ) : onStep && i < current ? (
                <button type="button" onClick={() => onStep(i)} className={cn(cls, "cursor-pointer hover:bg-brand-50")}>
                  {content}
                </button>
              ) : (
                <span className={cls}>{content}</span>
              )}
              {i < steps.length - 1 && <span aria-hidden className={cn("h-0.5 w-6 shrink-0 rounded md:w-12", done ? "bg-emerald-400" : "bg-line")} />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/* ═══ Indicateurs ════════════════════════════════════════════ */

export function ProgressBar({ value, tone = "green", label }: { value: number; tone?: "green" | "blue" | "orange"; label: string }) {
  const bar = { green: "bg-emerald-500", blue: "bg-brand-600", orange: "bg-amber-500" }[tone];
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
      <div className={cn("h-full rounded-full transition-[width] duration-500", bar)} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

export function Ring({ value, size = 96, stroke = 10, label, sub }: { value: number; size?: number; stroke?: number; label?: string; sub?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e8edf6" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#16a34a"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(100, value) / 100)}
          className="transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <span className="absolute text-center">
        <span className="block text-xl font-extrabold text-ink">{label ?? `${Math.round(value)} %`}</span>
        {sub && <span className="block text-[11px] text-muted">{sub}</span>}
      </span>
    </div>
  );
}

export function Gauge({ value, caption }: { value: number; caption: string }) {
  const r = 70;
  const half = Math.PI * r;
  return (
    <div className="relative inline-flex w-[180px] flex-col items-center">
      <svg viewBox="0 0 180 100" className="w-full" aria-hidden>
        <path d="M 20 90 A 70 70 0 0 1 160 90" fill="none" stroke="#e8edf6" strokeWidth="16" strokeLinecap="round" />
        <path
          d="M 20 90 A 70 70 0 0 1 160 90"
          fill="none"
          stroke="#16a34a"
          strokeWidth="16"
          strokeLinecap="round"
          strokeDasharray={half}
          strokeDashoffset={half * (1 - Math.min(100, value) / 100)}
          className="transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <span className="absolute bottom-0 text-center">
        <span className="block text-3xl font-extrabold text-ink">{Math.round(value)} %</span>
        <span className="block text-xs text-muted">{caption}</span>
      </span>
    </div>
  );
}

export function Kpi({
  icon,
  tone = "blue",
  value,
  label,
  extra,
}: {
  icon: LucideIcon;
  tone?: Tone;
  value: ReactNode;
  label: ReactNode;
  extra?: ReactNode;
}) {
  return (
    <Card as="div" className="flex items-center gap-4 p-4 hover:border-brand-200 hover:shadow-raised">
      <IconTile icon={icon} tone={tone} size="lg" />
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="text-2xl font-extrabold leading-none tracking-tight text-ink tabular-nums">{value}</span>
          {extra}
        </div>
        <p className="mt-1 text-[13px] text-muted">{label}</p>
      </div>
    </Card>
  );
}

export function EmptyState({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-navy-200 bg-white/70 px-6 py-10 text-center">
      <IconTile icon={Icon} size="lg" />
      <p className="font-semibold text-ink">{title}</p>
      <p className="max-w-sm text-sm text-muted">{text}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Callout({
  tone = "blue",
  icon: Icon,
  title,
  children,
  className,
}: {
  tone?: "blue" | "green" | "orange" | "red";
  icon?: LucideIcon;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const t = {
    blue: "border-brand-100 bg-brand-50 text-brand-800",
    green: "border-emerald-200 bg-emerald-50 text-emerald-900",
    orange: "border-amber-200 bg-amber-50 text-amber-900",
    red: "border-red-200 bg-red-50 text-red-900",
  }[tone];
  return (
    <div className={cn("flex gap-3 rounded-xl border px-4 py-3 text-sm", t, className)}>
      {Icon && <Icon aria-hidden className="mt-0.5 size-5 shrink-0" />}
      <div className="min-w-0">
        {title && <p className="font-bold">{title}</p>}
        {children && <div className={cn(title ? "mt-1" : "", "leading-relaxed")}>{children}</div>}
      </div>
    </div>
  );
}

export function CheckList({ items, tone = "green" }: { items: ReactNode[]; tone?: "green" | "orange" }) {
  return (
    <ul className="space-y-2">
      {items.map((it, i) => (
        <li key={i} className="flex gap-2 text-sm">
          <Check aria-hidden className={cn("mt-0.5 size-4 shrink-0", tone === "green" ? "text-emerald-600" : "text-amber-600")} />
          <span>{it}</span>
        </li>
      ))}
    </ul>
  );
}

/* ═══ Fenêtres modales et panneaux ═══════════════════════════ */

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  drawer = false,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  drawer?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // sinon le navigateur active la croix de fermeture
      const body = d.querySelector("[data-modal-body]");
      (body?.querySelector<HTMLElement>("[autofocus]") ?? body?.querySelector<HTMLElement>("input:not([disabled],[readonly],[type=checkbox],[type=radio]), select:not([disabled]), textarea:not([disabled])"))?.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);
  const width = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl", xl: "max-w-6xl" }[size];
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      onKeyDown={(e) => {
        // Entrée dans un champ simple = bouton principal de la fenêtre
        const t = e.target as HTMLInputElement;
        if (e.key !== "Enter" || e.defaultPrevented || e.nativeEvent.isComposing || t.tagName !== "INPUT" || t.type === "checkbox" || t.type === "radio" || t.closest("form")) return;
        const main = ref.current?.querySelector<HTMLButtonElement>("[data-modal-footer] button[data-variant=primary]:not(:disabled)");
        if (!main) return;
        e.preventDefault();
        main.click();
      }}
      className={cn(
        drawer
          ? "drawer fixed inset-y-0 right-0 left-auto m-0 h-full max-h-none w-full rounded-none border-l border-line bg-white p-0 shadow-pop"
          : "m-auto w-[calc(100%-2rem)] rounded-2xl border border-line bg-white p-0 shadow-pop",
        width,
      )}
    >
      {open && (
        <div className={cn("flex flex-col", drawer ? "h-full" : "max-h-[calc(100dvh-2rem)]")}>
          <div className="flex items-start justify-between gap-4 border-b border-line bg-linear-to-b from-surface to-white px-6 py-4">
            <div>
              <h2 id={titleId} className="text-lg font-bold text-ink">
                {title}
              </h2>
              {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
            </div>
            <button type="button" onClick={onClose} className="-mr-2 inline-flex size-10 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-slate-100 hover:text-ink" aria-label="Fermer">
              <X aria-hidden className="size-5" />
            </button>
          </div>
          <div data-modal-body className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
          {footer && <div data-modal-footer className="flex flex-wrap justify-end gap-2 border-t border-line bg-surface/70 px-6 py-4">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

/** Menu déroulant léger (se ferme au clic extérieur ou sur Échap). */
export function Menu({
  label,
  items,
  align = "right",
  buttonVariant = "secondary",
  icon,
  size = "md",
}: {
  label: string;
  items: Array<{ label: string; icon?: LucideIcon; onSelect: () => void; danger?: boolean }>;
  align?: "left" | "right";
  buttonVariant?: Variant;
  icon?: LucideIcon;
  size?: Size;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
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
  return (
    <div ref={ref} className="relative">
      <Button variant={buttonVariant} size={size} icon={icon} iconRight={ChevronDown} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {label}
      </Button>
      {open && (
        <div role="menu" className={cn("animate-menu absolute z-30 mt-1.5 min-w-56 rounded-xl border border-line bg-white p-1 shadow-pop", align === "right" ? "right-0 origin-top-right" : "left-0 origin-top-left")}>
          {items.map((it) => {
            const Icon = it.icon;
            return (
              <button
                key={it.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  it.onSelect();
                }}
                className={cn("flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-brand-50", it.danger ? "text-red-700 hover:bg-red-50" : "text-ink")}
              >
                {Icon && <Icon aria-hidden className="size-4 text-muted" />}
                {it.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Barre d'actions de bas d'écran (Précédent / Suivant). */
export function ActionBar({ left, right }: { left?: ReactNode; right?: ReactNode }) {
  return (
    <div className="no-print sticky bottom-0 z-20 -mx-4 mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-white/95 px-4 py-3 backdrop-blur md:-mx-8 md:px-8">
      <div className="flex flex-wrap gap-2">{left}</div>
      <div className="flex flex-wrap gap-2">{right}</div>
    </div>
  );
}
