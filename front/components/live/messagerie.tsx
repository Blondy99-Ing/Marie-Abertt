"use client";

import { ArrowLeft, MessagesSquare, PenLine, Search, SendHorizontal, Users } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { Avatar, Button, Callout, Card, Checkbox, EmptyState, Field, IconTile, Modal, PageHeader, inputClass } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { refreshInbox, usePolling } from "@/lib/inbox";
import { useSession } from "@/lib/session";
import { ago, local, longDate, today } from "@/lib/time";
import { useAction, useApi } from "@/lib/use-api";
import { Failure, Loading } from "./common";

interface Person {
  id: string;
  name: string;
  role: string;
}
interface Conversation {
  id: string;
  kind: "direct" | "group";
  title: string;
  role: string;
  members: Person[];
  at: string;
  last: string;
  last_mine: boolean;
  last_by: string;
  unread: number;
  seen_at: string | null;
}
interface Message {
  id: string;
  mine: boolean;
  by: string;
  body: string;
  at: string;
}
interface ThreadData extends Conversation {
  more: boolean;
  messages: Message[];
}

const LIMIT = 4000;

export function LiveMessagerie() {
  const tz = useSession().me!.timezone;
  const list = useApi<Conversation[]>("conversations");
  const [open, setOpen] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const { reload } = list;
  usePolling(reload, 8_000);
  const found = list.data ?? [];
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className={cn(open && "max-lg:hidden")}>
        <PageHeader
          icon={MessagesSquare}
          title="Messagerie"
          subtitle="Échanges internes entre la scolarité, la direction et les enseignants."
          actions={
            <Button variant="primary" icon={PenLine} onClick={() => setWriting(true)}>
              Nouveau message
            </Button>
          }
        />
      </div>
      {list.error && !list.data && <Failure error={list.error} retry={reload} />}
      {list.loading && !list.data && <Loading />}
      {list.data?.length === 0 && !open && <EmptyState icon={MessagesSquare} title="Aucune conversation" text="Écrivez à une personne, ou à plusieurs si votre rôle le permet." />}
      {(found.length > 0 || open) && (
        <Card className={cn("grid min-h-96 overflow-hidden lg:h-[calc(100dvh-13rem)] lg:grid-cols-[340px_minmax(0,1fr)]", open ? "h-[calc(100dvh-7rem)]" : "h-[calc(100dvh-17rem)]")}>
          <ul aria-label="Conversations" className={cn("divide-y divide-line overflow-y-auto border-line lg:border-r", open && "hidden lg:block")}>
            {found.map((c) => (
              <li key={c.id}>
                <button type="button" aria-current={open === c.id || undefined} onClick={() => setOpen(c.id)} className={cn("flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left hover:bg-brand-50", open === c.id && "bg-brand-50")}>
                  {c.kind === "group" ? <IconTile icon={Users} /> : <Avatar name={c.title} />}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-bold text-ink">{c.title}</span>
                      <span className="shrink-0 text-xs text-muted">{ago(c.at, tz)}</span>
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span className={cn("truncate text-[13px]", c.unread ? "font-semibold text-ink" : "text-muted")}>
                        {c.last_mine ? "Vous : " : c.kind === "group" ? `${c.last_by} : ` : ""}
                        {c.last}
                      </span>
                      {c.unread > 0 && (
                        <span className="shrink-0 rounded-full bg-brand-600 px-1.5 text-[11px] font-bold leading-4.5 text-white tabular-nums" aria-label={`${c.unread} non lu${c.unread > 1 ? "s" : ""}`}>
                          {c.unread}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {open ? (
            <Thread key={open} id={open} tz={tz} onBack={() => setOpen(null)} onChange={reload} />
          ) : (
            <p className="hidden place-items-center text-sm text-muted lg:grid">Choisissez une conversation.</p>
          )}
        </Card>
      )}
      {writing && (
        <Compose
          onClose={() => setWriting(false)}
          onDone={(id) => {
            setWriting(false);
            setOpen(id);
            reload();
          }}
        />
      )}
    </div>
  );
}

function Thread({ id, tz, onBack, onChange }: { id: string; tz: string; onBack: () => void; onChange: () => void }) {
  const [head, setHead] = useState<Conversation | null>(null);
  const [byId, setById] = useState<Record<string, Message>>({});
  const [more, setMore] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [text, setText] = useState("");
  const act = useAction();
  const last = useRef<string | null>(null);
  const busy = useRef(false);
  const read = useRef<string | null>(null);

  const take = useCallback((got: ThreadData) => {
    setHead(got);
    setById((m) => ({ ...m, ...Object.fromEntries(got.messages.map((x) => [x.id, x])) }));
  }, []);

  const poll = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const got = await api<ThreadData>(`conversations/${id}${last.current ? `?after=${last.current}` : ""}`);
      if (!last.current) setMore(got.more);
      take(got);
      setError(null);
      const newest = got.messages.at(-1);
      if (newest) last.current = newest.id;
      if (newest && !newest.mine && read.current !== newest.id) {
        read.current = newest.id;
        await api(`conversations/${id}/read`, "POST", { message: newest.id });
        void refreshInbox();
        onChange();
      }
    } catch (e) {
      if (e instanceof ApiError) setError(e);
    } finally {
      busy.current = false;
    }
  }, [id, take, onChange]);
  usePolling(poll, 3_000);

  const messages = Object.values(byId).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const older = () =>
    act.run(async () => {
      const got = await api<ThreadData>(`conversations/${id}?before=${messages[0].id}`);
      take(got);
      setMore(got.more);
    });
  const send = () => {
    const body = text.trim();
    if (!body || act.busy) return;
    void act.run(async () => {
      const m = await api<Message>(`conversations/${id}`, "POST", { body });
      setById((all) => ({ ...all, [m.id]: m }));
      setText("");
      onChange();
    });
  };
  const newest = messages.at(-1);
  const seen = newest?.mine && head?.seen_at && Date.parse(head.seen_at) >= Date.parse(newest.at);

  return (
    <div className="flex min-h-0 min-w-0 flex-col">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <button type="button" onClick={onBack} aria-label="Retour aux conversations" className="-ml-2 inline-flex size-10 cursor-pointer items-center justify-center rounded-lg hover:bg-brand-50 lg:hidden">
          <ArrowLeft aria-hidden className="size-5" />
        </button>
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-bold text-ink">{head?.title ?? "…"}</h2>
          <p className="truncate text-[13px] text-muted" title={head?.kind === "group" ? head.members.map((p) => p.name).join(", ") : undefined}>
            {head?.role}
          </p>
        </div>
      </header>
      {error && <Callout tone="orange" className="m-3">Conversation non actualisée : {error.message}</Callout>}
      {/* colonne inversée : reste ancrée sur le dernier message */}
      <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto px-4 py-3">
        <ol className="space-y-1.5" aria-live="polite">
          {more && (
            <li className="text-center">
              <Button size="sm" variant="ghost" disabled={act.busy} onClick={older}>
                Messages précédents
              </Button>
            </li>
          )}
          {messages.map((m, i) => {
            const at = local(m.at, tz);
            const newDay = i === 0 || local(messages[i - 1].at, tz).date !== at.date;
            return (
              <li key={m.id}>
                {newDay && <p className="py-3 text-center text-xs text-muted first-letter:uppercase">{at.date === today(tz) ? "Aujourd'hui" : longDate(at.date)}</p>}
                <div className={cn("flex", m.mine && "justify-end")}>
                  <div className={cn("max-w-[min(34rem,82%)] rounded-2xl px-3.5 py-2 text-sm", m.mine ? "rounded-br-sm bg-brand-600 text-white" : "rounded-bl-sm border border-line bg-surface text-ink")}>
                    {!m.mine && head?.kind === "group" && <p className="text-xs font-bold text-brand-700">{m.by}</p>}
                    <p className="whitespace-pre-wrap break-words leading-relaxed">{m.body}</p>
                    <p className={cn("mt-0.5 text-[11px] tabular-nums", m.mine ? "text-white/85" : "text-muted")}>
                      {at.time}
                      {seen && m.id === newest?.id && " · Lu"}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
      <form
        className="flex items-end gap-2 border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          aria-label="Votre message"
          placeholder={head?.kind === "group" ? "Écrire à tout le groupe" : "Votre message"}
          className={cn(inputClass, "field-sizing-content max-h-40 min-h-11 resize-none")}
          maxLength={LIMIT}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
        />
        <Button type="submit" variant="primary" icon={SendHorizontal} disabled={act.busy || !text.trim()} className="min-h-11" aria-label="Envoyer">
          <span className="hidden sm:inline">Envoyer</span>
        </Button>
      </form>
    </div>
  );
}

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

function Compose({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const contacts = useApi<{ broadcast: boolean; people: Person[] }>("contacts");
  const [query, setQuery] = useState("");
  const [to, setTo] = useState<string[]>([]);
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const act = useAction();
  const many = contacts.data?.broadcast ?? false;
  const shown = (contacts.data?.people ?? []).filter((p) => plain(`${p.name} ${p.role}`).includes(plain(query.trim())));
  const all = shown.length > 0 && shown.every((p) => to.includes(p.id));
  const pick = (id: string) => setTo((x) => (x.includes(id) ? x.filter((y) => y !== id) : many ? [...x, id] : [id]));
  const group = to.length > 1;
  const ok = to.length > 0 && text.trim() && (!group || subject.trim());
  return (
    <Modal
      open
      onClose={onClose}
      title="Nouveau message"
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" icon={SendHorizontal} disabled={!ok || act.busy} onClick={() => act.run(async () => onDone((await api<Conversation>("conversations", "POST", { members: to, body: text.trim(), ...(group ? { subject: subject.trim() } : {}) })).id))}>
            {group ? `Envoyer à ${to.length} personnes` : "Envoyer"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {contacts.error && <Failure error={contacts.error} retry={contacts.reload} />}
        {contacts.loading && !contacts.data && <Loading />}
        {contacts.data && (
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-semibold text-ink">{many ? "Destinataires" : "Destinataire"}</legend>
            <div className="relative">
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input aria-label="Chercher un nom ou une fonction" placeholder="Nom ou fonction" className={cn(inputClass, "pl-9")} value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <div className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-line">
              {many && shown.length > 1 && (
                <div className="border-b border-line bg-surface px-3 py-2">
                  <Checkbox checked={all} onChange={(on) => setTo((x) => (on ? [...new Set([...x, ...shown.map((p) => p.id)])] : x.filter((id) => !shown.some((p) => p.id === id))))} label={`Tous ceux de la liste (${shown.length})`} />
                </div>
              )}
              <ul className="divide-y divide-line">
                {shown.map((p) => (
                  <li key={p.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-brand-50">
                      <input type={many ? "checkbox" : "radio"} name="to" className="size-4 accent-brand-600" checked={to.includes(p.id)} onChange={() => pick(p.id)} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-ink">{p.name}</span>
                        <span className="block truncate text-xs text-muted">{p.role}</span>
                      </span>
                    </label>
                  </li>
                ))}
                {!shown.length && <li className="px-3 py-4 text-sm text-muted">Personne ne correspond.</li>}
              </ul>
            </div>
          </fieldset>
        )}
        {group && (
          <Field label="Objet" htmlFor="ms" required hint="Tous les participants voient les réponses de chacun.">
            <input id="ms" className={inputClass} maxLength={160} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Ex. : Réunion de rentrée" />
          </Field>
        )}
        <Field label="Message" htmlFor="mb" required>
          <textarea id="mb" rows={4} maxLength={LIMIT} className={inputClass} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

