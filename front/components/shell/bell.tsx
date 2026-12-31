"use client";

import { Bell, BellOff, MessagesSquare } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Failure, Loading } from "@/components/live/common";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { clearInbox, refreshInbox, useInbox, usePolling } from "@/lib/inbox";
import { can, useSession } from "@/lib/session";
import { ago, local } from "@/lib/time";
import { useApi } from "@/lib/use-api";

interface Note {
  id: string;
  kind: string;
  title: string;
  body: string;
  screen: "planning" | "changes" | "absences" | "approvals";
  date: string | null;
  at: string;
  read: boolean;
}

function target(n: Note, teacherOnly: boolean, tz: string): string {
  if (teacherOnly) return `/enseignant/?onglet=${n.screen === "approvals" ? "planning" : n.screen}`;
  if (n.screen === "changes") return "/exploitation/changements/";
  if (n.screen === "approvals") return "/planification/publication/";
  return `/exploitation/suivi/${n.date ? `?semaine=${local(n.date, tz).date}` : ""}`;
}

const badge = "absolute right-0.5 top-0.5 inline-flex min-w-4.5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold leading-4.5 text-white ring-2 ring-white tabular-nums";
const icon = "relative inline-flex size-11 cursor-pointer items-center justify-center rounded-lg text-ink hover:bg-brand-50";
const said = (what: string, n: number) => (n ? `${what} : ${n} non lu${n > 1 ? "s" : ""}` : what);

export function InboxButtons({ teacherOnly }: { teacherOnly: boolean }) {
  const { me } = useSession();
  const counts = useInbox();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  usePolling(refreshInbox, 20_000);
  useEffect(() => clearInbox, []);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div className="flex items-center">
      {can(me, "messages.use") && (
        <Link href="/messagerie/" className={icon} aria-label={said("Messagerie", counts.messages)} title="Messagerie">
          <MessagesSquare aria-hidden className="size-5" />
          {counts.messages > 0 && <span aria-hidden className={badge}>{counts.messages > 99 ? "99+" : counts.messages}</span>}
        </Link>
      )}
      <div ref={ref} className="static sm:relative">
        <button type="button" className={icon} aria-expanded={open} aria-label={said("Notifications", counts.notifications)} title="Notifications" onClick={() => setOpen((o) => !o)}>
          <Bell aria-hidden className="size-5" />
          {counts.notifications > 0 && <span aria-hidden className={badge}>{counts.notifications > 99 ? "99+" : counts.notifications}</span>}
        </button>
        {open && <Notes teacherOnly={teacherOnly} tz={me!.timezone} onClose={() => setOpen(false)} />}
      </div>
    </div>
  );
}

function Notes({ teacherOnly, tz, onClose }: { teacherOnly: boolean; tz: string; onClose: () => void }) {
  const router = useRouter();
  const list = useApi<Note[]>("me/notifications");
  // affichées, donc lues ; elles restent marquées tant que le panneau est ouvert
  useEffect(() => {
    const ids = (list.data ?? []).filter((n) => !n.read).map((n) => n.id);
    if (ids.length) void api("me/notifications", "POST", { ids }).then(refreshInbox, () => undefined);
  }, [list.data]);
  return (
    <section aria-label="Notifications" className="absolute inset-x-3 top-full z-30 mt-1 overflow-hidden rounded-xl border border-line bg-white shadow-pop sm:inset-x-auto sm:right-0 sm:w-96">
      <h2 className="border-b border-line px-4 py-3 text-[15px] font-bold text-ink">Notifications</h2>
      <div className="max-h-[min(28rem,70dvh)] overflow-y-auto">
        {list.loading && !list.data && <Loading />}
        {list.error && <div className="p-3"><Failure error={list.error} retry={list.reload} /></div>}
        {list.data?.length === 0 && (
          <p className="flex items-center gap-2 px-4 py-6 text-sm text-muted">
            <BellOff aria-hidden className="size-4" /> Aucune notification.
          </p>
        )}
        <ul className="divide-y divide-line">
          {(list.data ?? []).map((n) => (
            <li key={n.id}>
              <button
                type="button"
                className={cn("block w-full cursor-pointer px-4 py-3 text-left hover:bg-brand-50", !n.read && "bg-brand-50/60")}
                onClick={() => {
                  onClose();
                  router.push(target(n, teacherOnly, tz));
                }}
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className={cn("text-sm text-ink", n.read ? "font-semibold" : "font-bold")}>
                    {!n.read && <span className="mr-1.5 inline-block size-2 rounded-full bg-brand-600 align-middle" role="img" aria-label="Nouvelle" />}
                    {n.title}
                  </span>
                  <span className="shrink-0 text-xs text-muted">{ago(n.at, tz)}</span>
                </span>
                <span className="mt-0.5 block whitespace-pre-line text-[13px] leading-relaxed text-muted">{n.body}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
