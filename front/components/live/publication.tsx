"use client";

import { ArrowLeft, CalendarDays, Check, CircleCheck, Clock, Send, X } from "lucide-react";
import { useState } from "react";
import { ActionBar, Badge, Button, ButtonLink, Callout, Card, CardHeader, Field, Modal, PageHeader, inputClass } from "@/components/ui";
import { PlanStepper } from "@/components/screens/steppers";
import { api } from "@/lib/api";
import { can, useSession } from "@/lib/session";
import { showToast } from "@/lib/store";
import { local, longDate } from "@/lib/time";
import { useAction, useApi, useCampaign } from "@/lib/use-api";
import { CampaignBar, Failure, Loading, StateBadge, type Version } from "./common";
import type { Member } from "./utilisateurs";

interface Step {
  id: string;
  step_order: number;
  role__code: string;
  decision: "pending" | "approved" | "rejected";
  decided_at: string | null;
  comment: string | null;
}
interface Detail {
  id: string;
  state: string;
  open_conflicts: number;
  occurrences: number;
  steps: Step[];
}
interface Pending {
  id: string;
  version: string | null;
  change_request: string | null;
}

const ROLE: Record<string, string> = { responsable: "Responsable pédagogique", direction: "Direction académique" };

export function LivePublication() {
  const c = useCampaign();
  const versions = useApi<Version[]>(c.campaign ? `versions?campaign=${c.campaign.id}` : null, true);
  const { me } = useSession();
  const queue = useApi<Pending[]>(can(me, "planning.approve") ? "approval-steps" : null);
  const list = [...(versions.data ?? [])].sort((a, b) => b.version_no - a.version_no);
  const live = list.filter((v) => ["submitted", "approved", "rejected"].includes(v.state));
  const history = list.filter((v) => ["published", "superseded"].includes(v.state));
  const reload = () => {
    versions.reload();
    queue.reload();
  };
  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <PageHeader icon={Send} title="Validation et publication" subtitle="Deux approbations, puis une publication qui ne touche que ce qui change." />
      <PlanStepper current={3} />
      <CampaignBar c={c} />
      {versions.error && <Failure error={versions.error} retry={versions.reload} />}
      {versions.loading && !versions.data && <Loading />}
      {versions.data && live.length === 0 && (
        <Callout tone="blue" icon={Clock} title="Aucune version en validation">
          Soumettez une version depuis l&apos;écran Propositions.
        </Callout>
      )}
      {live.map((v) => (
        <Item key={v.id} v={v} mine={(queue.data ?? []).find((q) => q.version === v.id)} onDone={reload} />
      ))}
      {history.length > 0 && (
        <Card>
          <CardHeader icon={CircleCheck} title="Historique" />
          <ul className="divide-y divide-line">
            {history.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <span className="font-semibold text-ink">
                  v{v.version_no} {v.label ? `– ${v.label}` : ""}
                </span>
                <span className="text-muted">{v.published_at && me ? `${longDate(local(v.published_at, me.timezone).date)}, ${local(v.published_at, me.timezone).time}` : ""}</span>
                <StateBadge state={v.state} />
              </li>
            ))}
          </ul>
        </Card>
      )}
      <ActionBar
        left={
          <ButtonLink href="/planification/propositions/" icon={ArrowLeft}>
            Propositions
          </ButtonLink>
        }
      />
    </div>
  );
}

function Item({ v, mine, onDone }: { v: Version; mine?: Pending; onDone: () => void }) {
  const { me } = useSession();
  const d = useApi<Detail>(`versions/${v.id}`);
  const act = useAction();
  const members = useApi<Member[]>(v.state === "submitted" && can(me, "users.manage") ? "members" : null);
  const next = d.data?.steps.find((s) => s.decision === "pending");
  const deciders = next && members.data ? members.data.filter((m) => m.status === "active" && m.roles.some((r) => r.role === next.role__code)) : null;
  const [rejecting, setRejecting] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [comment, setComment] = useState("");
  const done = () => {
    d.reload();
    onDone();
  };
  const decide = (decision: "approved" | "rejected") =>
    act.run(async () => {
      await api(`approval-steps/${mine!.id}/decide`, "POST", { decision, comment });
      showToast(decision === "approved" ? "Version approuvée." : "Version refusée.", decision === "approved" ? "success" : "info");
      setRejecting(false);
      setComment("");
      done();
    });
  return (
    <Card>
      <CardHeader title={`Version ${v.version_no}${v.label ? ` – ${v.label}` : ""}`} subtitle={d.data ? `${d.data.occurrences} séances datées` : undefined} right={<StateBadge state={v.state} />} />
      <div className="space-y-4 p-5">
        {d.error && <Failure error={d.error} retry={d.reload} />}
        {!d.data && d.loading && <Loading />}
        <ol className="space-y-2">
          {(d.data?.steps ?? []).map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-line px-4 py-3 text-sm">
              <span className="font-semibold text-ink">
                {s.step_order}. {ROLE[s.role__code] ?? s.role__code}
              </span>
              <Badge tone={s.decision === "approved" ? "green" : s.decision === "rejected" ? "red" : "gray"}>{s.decision === "approved" ? "Approuvé" : s.decision === "rejected" ? "Refusé" : "En attente"}</Badge>
              {s.comment && <span className="text-muted">« {s.comment} »</span>}
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/planification/propositions/" icon={CalendarDays}>
            Voir l&apos;emploi du temps
          </ButtonLink>
          {mine && (
            <>
              <Button variant="success" icon={Check} disabled={act.busy} onClick={() => decide("approved")}>
                Approuver
              </Button>
              <Button variant="danger" icon={X} disabled={act.busy} onClick={() => setRejecting(true)}>
                Refuser
              </Button>
            </>
          )}
          {v.state === "approved" && can(me, "planning.publish") && (
            <Button variant="primary" icon={Send} disabled={act.busy} onClick={() => setConfirm(true)}>
              Publier
            </Button>
          )}
          {v.state === "submitted" && !mine && next && deciders?.length !== 0 && (
            <p className="text-sm text-muted">
              En attente de la décision : {ROLE[next.role__code] ?? next.role__code}
              {deciders && ` (${deciders.map((m) => m.email).join(", ")})`}.
            </p>
          )}
        </div>
        {next && deciders?.length === 0 && (
          <Callout tone="orange" icon={Clock} title={`Personne n'a le rôle « ${ROLE[next.role__code] ?? next.role__code} »`}>
            <p>Tant que ce rôle n&apos;est pas attribué, la version ne peut pas avancer.</p>
            <ButtonLink href="/configuration/utilisateurs/" size="sm" className="mt-2">
              Attribuer le rôle
            </ButtonLink>
          </Callout>
        )}
      </div>
      <Modal
        open={rejecting}
        onClose={() => setRejecting(false)}
        size="sm"
        title="Refuser la version"
        footer={
          <>
            <Button onClick={() => setRejecting(false)}>Annuler</Button>
            <Button variant="danger" disabled={!comment.trim() || act.busy} onClick={() => decide("rejected")}>
              Refuser
            </Button>
          </>
        }
      >
        <Field label="Motif" htmlFor={`rj-${v.id}`} required>
          <textarea id={`rj-${v.id}`} rows={3} className={inputClass} value={comment} onChange={(e) => setComment(e.target.value)} />
        </Field>
      </Modal>
      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        size="sm"
        title="Publier cette version ?"
        footer={
          <>
            <Button onClick={() => setConfirm(false)}>Annuler</Button>
            <Button
              variant="primary"
              icon={Send}
              disabled={act.busy}
              onClick={() =>
                act.run(async () => {
                  const r = await api<{ added: number; released: number; kept: number }>(`versions/${v.id}/publish`, "POST", {});
                  showToast(`Publiée : ${r.added} réservations ajoutées, ${r.released} libérées, ${r.kept} inchangées.`);
                  setConfirm(false);
                  done();
                })
              }
            >
              Publier
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">Elle devient l&apos;emploi du temps officiel et n&apos;est plus modifiable. Les versions préparées sur la précédente ne pourront plus être publiées.</p>
      </Modal>
    </Card>
  );
}
