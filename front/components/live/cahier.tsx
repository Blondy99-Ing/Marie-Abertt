"use client";

import { Save } from "lucide-react";
import { useState } from "react";
import { Button, Field, Modal, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { showToast } from "@/lib/store";
import { local, longDate } from "@/lib/time";
import { useAction, useApi } from "@/lib/use-api";
import { Failure, Loading, type Occurrence } from "./common";

interface Page {
  content: string;
  homework: string | null;
}
interface Log {
  open: boolean;
  log: Page | null;
  previous: (Page & { starts_at: string }) | null;
}

/** Cahier de texte d'une séance : lu par la scolarité, écrit une fois le cours commencé. */
export function LessonLog({ o, onClose }: { o: Occurrence; onClose: () => void }) {
  const tz = useSession().me!.timezone;
  const got = useApi<Log>(`sessions/${o.session_id}/log`);
  const [draft, setDraft] = useState<{ content: string; homework: string } | null>(null);
  const act = useAction();
  const d = got.data;
  const now = draft ?? { content: d?.log?.content ?? "", homework: d?.log?.homework ?? "" };
  const start = local(o.starts_at, tz);
  return (
    <Modal
      open
      onClose={onClose}
      title="Cahier de texte"
      description={`${o.course} (${o.modality}), ${longDate(start.date)} à ${start.time}`}
      footer={
        <>
          <Button onClick={onClose}>Fermer</Button>
          {d?.open && (
            <Button
              variant="primary"
              icon={Save}
              disabled={act.busy || !draft || !now.content.trim()}
              onClick={() =>
                act.run(async () => {
                  await api(`sessions/${o.session_id}/log`, "PUT", { content: now.content.trim(), homework: now.homework.trim() });
                  showToast("Cahier de texte enregistré.");
                  onClose();
                })
              }
            >
              Enregistrer
            </Button>
          )}
        </>
      }
    >
      {got.error && <Failure error={got.error} retry={got.reload} />}
      {got.loading && !d && <Loading />}
      {d && (
        <div className="space-y-5">
          {d.previous && (
            <section className="rounded-lg border border-line bg-surface p-4">
              <h3 className="mb-1 text-[13px] font-semibold text-muted">Au cours précédent, {longDate(local(d.previous.starts_at, tz).date)}</h3>
              <Written page={d.previous} />
            </section>
          )}
          {d.open ? (
            <>
              <Field label="Ce qui a été fait" htmlFor="lc" required>
                <textarea id="lc" rows={5} maxLength={4000} className={inputClass} value={now.content} onChange={(e) => setDraft({ ...now, content: e.target.value })} placeholder="Notions vues, exercices corrigés…" />
              </Field>
              <Field label="Travail à faire" htmlFor="lh" optional>
                <textarea id="lh" rows={2} maxLength={2000} className={inputClass} value={now.homework} onChange={(e) => setDraft({ ...now, homework: e.target.value })} />
              </Field>
            </>
          ) : d.log ? (
            <Written page={d.log} />
          ) : (
            <p className="text-sm text-muted">Aucune page pour ce cours. Le cahier de texte se remplit une fois le cours commencé.</p>
          )}
        </div>
      )}
    </Modal>
  );
}

function Written({ page }: { page: Page }) {
  return (
    <div className="space-y-2 text-sm text-ink">
      <p className="whitespace-pre-wrap leading-relaxed">{page.content}</p>
      {page.homework && (
        <p className="whitespace-pre-wrap leading-relaxed">
          <strong>À faire :</strong> {page.homework}
        </p>
      )}
    </div>
  );
}
