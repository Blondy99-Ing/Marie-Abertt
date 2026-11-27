"use client";

import { ArrowRight, CalendarRange, Info, Plus, Save, Users } from "lucide-react";
import { useState } from "react";
import { ActionBar, Badge, Button, ButtonLink, Callout, Card, CardHeader, Checkbox, EmptyState, Field, Modal, PageHeader, Select, inputClass } from "@/components/ui";
import { PlanStepper } from "@/components/screens/steppers";
import { api } from "@/lib/api";
import { can, useSession } from "@/lib/session";
import { showToast } from "@/lib/store";
import { addDays, longDate, today } from "@/lib/time";
import { useAction, useApi, useCampaign, type Campaign } from "@/lib/use-api";
import { CampaignBar, Failure, Loading } from "./common";

interface Period {
  id: string;
  name: string;
  starts_on: string;
  ends_on: string;
}
interface Scope {
  id: string;
  cohort: string | null;
  program: string | null;
  node: string | null;
  teaching_group: string | null;
  scope_mode: string;
}
interface Cohort {
  id: string;
  label: string;
  code: string;
}

export function LiveCampagne() {
  const { me } = useSession();
  const c = useCampaign();
  const periods = useApi<Period[]>("periods", true);
  const cohorts = useApi<Cohort[]>(can(me, "academics.read") ? "cohorts" : null, true);
  const [creating, setCreating] = useState(false);
  const manage = can(me, "planning.manage");
  const period = periods.data?.find((p) => p.id === c.campaign?.period);
  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <PageHeader
        icon={CalendarRange}
        title="Campagne de planification"
        subtitle="Choisissez la période, la date d'effet et les promotions concernées."
        actions={
          manage && (
            <Button icon={Plus} variant="soft" onClick={() => setCreating(true)} disabled={!periods.data}>
              Nouvelle campagne
            </Button>
          )
        }
      />
      <PlanStepper current={0} />
      {!c.loading && !c.error && !c.campaign && <EmptyState icon={CalendarRange} title="Aucune campagne" text="Créez une campagne pour commencer." />}
      <CampaignBar c={c} />
      {c.campaign && period && <Details key={c.campaign.id + c.campaign.effective_from} campaign={c.campaign} period={period} cohorts={cohorts.data ?? []} manage={manage} onSaved={c.reload} />}
      {creating && periods.data && (
        <Create
          periods={periods.data}
          cohorts={cohorts.data ?? []}
          onClose={() => setCreating(false)}
          onDone={(id) => {
            setCreating(false);
            c.choose(id);
            c.reload();
          }}
        />
      )}
      {c.campaign && (
        <ActionBar
          right={
            <ButtonLink href="/planification/diagnostic/" variant="primary" iconRight={ArrowRight}>
              Suivant : Diagnostic
            </ButtonLink>
          }
        />
      )}
    </div>
  );
}

function Details({ campaign, period, cohorts, manage, onSaved }: { campaign: Campaign; period: Period; cohorts: Cohort[]; manage: boolean; onSaved: () => void }) {
  const { me } = useSession();
  const tz = me!.timezone;
  const scopes = useApi<Scope[]>(`campaign-scopes?campaign=${campaign.id}`, true);
  const groups = useAction();
  const save = useAction();
  const now = today(tz);
  const [eff, setEff] = useState(campaign.effective_from ?? "");
  const started = period.starts_on <= now;
  const min = started ? addDays(now, 1) : period.starts_on;
  const error = eff && (eff < min || eff > period.ends_on) ? `Choisissez une date entre le ${longDate(min)} et le ${longDate(period.ends_on)}.` : "";
  const name = (s: Scope) => cohorts.find((x) => x.id === s.cohort)?.label ?? (s.program ? "Programme" : s.node ? "Unité" : "Groupe");
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader icon={CalendarRange} title="Période et date d'effet" subtitle={`${period.name} : du ${longDate(period.starts_on)} au ${longDate(period.ends_on)}`} />
        <div className="space-y-4 p-5">
          {started && !campaign.effective_from && (
            <Callout tone="orange" icon={Info} title="La période a commencé">
              Choisissez une date d&apos;effet future. Les séances déjà publiées avant cette date seront conservées telles quelles.
            </Callout>
          )}
          <Field label="Date d'effet" htmlFor="eff" optional={!started} hint={started ? "Rien n'est planifié avant cette date." : "Vide : dès le début de la période."} error={error}>
            <input id="eff" type="date" className={inputClass} min={min} max={period.ends_on} value={eff} disabled={!manage} onChange={(e) => setEff(e.target.value)} />
          </Field>
          {manage && (
            <Button
              variant="primary"
              icon={Save}
              disabled={save.busy || !!error || eff === (campaign.effective_from ?? "")}
              onClick={() =>
                save.run(async () => {
                  await api(`campaigns/${campaign.id}`, "PATCH", { effective_from: eff || null });
                  showToast("Date d'effet enregistrée.");
                  onSaved();
                })
              }
            >
              Enregistrer
            </Button>
          )}
        </div>
      </Card>
      <Card>
        <CardHeader icon={Users} title="Périmètre" subtitle="Les groupes sont figés avant le calcul." />
        <div className="space-y-4 p-5">
          {scopes.error && <Failure error={scopes.error} retry={scopes.reload} />}
          {scopes.loading && !scopes.data ? (
            <Loading />
          ) : (
            <ul className="flex flex-wrap gap-2">
              {(scopes.data ?? []).map((s) => (
                <li key={s.id}>
                  <Badge tone={s.scope_mode === "exclude" ? "red" : "blue"}>
                    {s.scope_mode === "exclude" ? "Sauf " : ""}
                    {name(s)}
                  </Badge>
                </li>
              ))}
              {scopes.data?.length === 0 && <li className="text-sm text-muted">Aucun périmètre.</li>}
            </ul>
          )}
          {manage && (
            <Button
              disabled={groups.busy || !scopes.data?.length}
              onClick={() =>
                groups.run(async () => {
                  const r = await api<{ groups: number }>(`campaigns/${campaign.id}/freeze`, "POST", {});
                  showToast(`${r.groups} groupes figés.`);
                })
              }
            >
              Figer les groupes
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}

function Create({ periods, cohorts, onClose, onDone }: { periods: Period[]; cohorts: Cohort[]; onClose: () => void; onDone: (id: string) => void }) {
  const nodes = useApi<Array<{ id: string; name: string }>>("nodes", true);
  const [name, setName] = useState("");
  const [period, setPeriod] = useState(periods[0]?.id ?? "");
  const [node, setNode] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const act = useAction();
  const owner = node || nodes.data?.[0]?.id || "";
  return (
    <Modal
      open
      onClose={onClose}
      title="Nouvelle campagne"
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            disabled={act.busy || !name.trim() || !period || !owner || picked.length === 0}
            onClick={() =>
              act.run(async () => {
                const c = await api<{ id: string }>("campaigns", "POST", { name: name.trim(), kind: "custom", period, owner_node: owner });
                for (const cohort of picked) await api("campaign-scopes", "POST", { campaign: c.id, cohort });
                await api(`campaigns/${c.id}/freeze`, "POST", {});
                showToast("Campagne créée.");
                onDone(c.id);
              })
            }
          >
            Créer
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Nom" htmlFor="cn" required>
          <input id="cn" className={inputClass} maxLength={180} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Période" htmlFor="cp" required>
          <Select id="cp" value={period} onChange={(e) => setPeriod(e.target.value)}>
            {periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Unité responsable" htmlFor="cu" required>
          <Select id="cu" value={owner} onChange={(e) => setNode(e.target.value)}>
            {(nodes.data ?? []).map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </Select>
        </Field>
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-semibold text-ink">Promotions</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {cohorts.map((x) => (
              <Checkbox key={x.id} label={x.label} checked={picked.includes(x.id)} onChange={(on) => setPicked(on ? [...picked, x.id] : picked.filter((y) => y !== x.id))} />
            ))}
          </div>
        </fieldset>
      </div>
    </Modal>
  );
}
