"use client";

import { useRouter } from "next/navigation";
import { ArrowRight, Building, CircleHelp, ImagePlus, Lightbulb, Save } from "lucide-react";
import { useState } from "react";
import { ActionBar, Button, Callout, Card, CardHeader, CheckList, Field, Modal, PageHeader, ProgressBar, Select, inputClass } from "@/components/ui";
import { markStep, selectOrg, showToast, updateOrgNode, usePersisted, useStore } from "@/lib/store";
import { ConfigStepper } from "./steppers";

const IDENTITY_DEFAULTS = {
  kind: "Groupe d'établissements",
  country: "Cameroun",
  city: "Douala",
  tz: "Africa/Douala (UTC+1)",
  lang: "Français",
  year: "2026 – 2027",
  email: "contact@marie-albert.cm",
  phone: "+237 6 99 00 12 34",
};

export function IdentiteScreen() {
  const router = useRouter();
  const root = useStore((s) => s.org.find((n) => n.parentId === null)!);
  const [saved, setSaved] = usePersisted("identite.form", IDENTITY_DEFAULTS);
  const [f, setF] = useState({ name: root.name, code: root.code, ...saved });
  const [touched, setTouched] = useState(false);
  const [help, setHelp] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const errors = {
    name: !f.name.trim() ? "Indiquez le nom de l'établissement." : "",
    code: !/^[A-Z0-9-]{2,10}$/.test(f.code.trim()) ? "Le code doit contenir 2 à 10 lettres majuscules, chiffres ou tirets." : "",
    email: f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email) ? "Cette adresse courriel est incomplète." : "",
  };
  const filled = Object.values(f).filter((v) => v.trim()).length;
  const completion = Math.round((filled / Object.keys(f).length) * 100);
  const valid = !errors.name && !errors.code && !errors.email;

  const save = () => {
    setTouched(true);
    if (!valid) return false;
    updateOrgNode(root.id, { name: f.name.trim(), code: f.code.trim() });
    setSaved({ kind: f.kind, country: f.country, city: f.city, tz: f.tz, lang: f.lang, year: f.year, email: f.email, phone: f.phone });
    markStep("identite");
    return true;
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        icon={Building}
        title="Configuration de votre établissement"
        subtitle="Étape 1 : renseignez l'identité de l'établissement. Ces informations s'appliquent à tous les campus."
        inferred
        actions={
          <Button icon={CircleHelp} onClick={() => setHelp(true)}>
            Aide
          </Button>
        }
      />
      <ConfigStepper current={0} />

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <Card>
          <CardHeader icon={Building} title="Identité de l'établissement" subtitle="Les champs marqués d'un astérisque sont obligatoires." />
          <div className="grid gap-5 p-5 md:grid-cols-2">
            <Field label="Nom de l'établissement" required htmlFor="id-name" error={touched ? errors.name : ""}>
              <input id="id-name" className={inputClass} value={f.name} onChange={set("name")} aria-invalid={touched && !!errors.name} />
            </Field>
            <Field label="Code" required htmlFor="id-code" hint="Utilisé dans les exports et les identifiants." error={touched ? errors.code : ""}>
              <input id="id-code" className={inputClass} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} aria-invalid={touched && !!errors.code} />
            </Field>
            <Field label="Type d'établissement" required htmlFor="id-kind">
              <Select id="id-kind" value={f.kind} onChange={set("kind")}>
                <option>Groupe d&apos;établissements</option>
                <option>Établissement unique</option>
                <option>Université</option>
                <option>École</option>
              </Select>
            </Field>
            <Field label="Année académique de départ" required htmlFor="id-year">
              <Select id="id-year" value={f.year} onChange={set("year")}>
                <option>2025 – 2026</option>
                <option>2026 – 2027</option>
                <option>2027 – 2028</option>
              </Select>
            </Field>
            <Field label="Pays" htmlFor="id-country">
              <Select id="id-country" value={f.country} onChange={set("country")}>
                <option>Cameroun</option>
                <option>Côte d&apos;Ivoire</option>
                <option>Sénégal</option>
                <option>Gabon</option>
                <option>France</option>
              </Select>
            </Field>
            <Field label="Ville du siège" htmlFor="id-city">
              <input id="id-city" className={inputClass} value={f.city} onChange={set("city")} />
            </Field>
            <Field label="Fuseau horaire" htmlFor="id-tz">
              <Select id="id-tz" value={f.tz} onChange={set("tz")}>
                <option>Africa/Douala (UTC+1)</option>
                <option>Africa/Abidjan (UTC+0)</option>
                <option>Europe/Paris (UTC+1)</option>
              </Select>
            </Field>
            <Field label="Langue de l'interface" htmlFor="id-lang">
              <Select id="id-lang" value={f.lang} onChange={set("lang")}>
                <option>Français</option>
                <option>English</option>
              </Select>
            </Field>
            <Field label="Courriel de contact" optional htmlFor="id-email" error={touched ? errors.email : ""}>
              <input id="id-email" type="email" className={inputClass} value={f.email} onChange={set("email")} aria-invalid={touched && !!errors.email} />
            </Field>
            <Field label="Téléphone" optional htmlFor="id-phone">
              <input id="id-phone" className={inputClass} value={f.phone} onChange={set("phone")} />
            </Field>
            <div className="md:col-span-2">
              <p className="mb-1.5 text-[13px] font-semibold text-ink">Logo</p>
              <div className="flex items-center gap-4 rounded-xl border border-dashed border-line bg-surface px-4 py-4">
                <span className="inline-flex size-14 items-center justify-center rounded-xl bg-white text-brand-600 shadow-card">
                  <ImagePlus aria-hidden className="size-6" />
                </span>
                <p className="text-sm text-muted">PNG ou SVG, 512 × 512 px conseillé. L&apos;import de fichier n&apos;est pas actif dans ce prototype.</p>
              </div>
            </div>
          </div>
        </Card>

        <div className="space-y-5">
          <Card className="p-5">
            <h2 className="text-[15px] font-bold text-ink">Complétude de l&apos;identité</h2>
            <p className="mt-1 text-sm text-muted">
              {filled} champs sur {Object.keys(f).length} renseignés.
            </p>
            <div className="mt-3 flex items-center gap-3">
              <ProgressBar value={completion} label="Complétude de l'identité" />
              <span className="text-sm font-bold text-ink">{completion} %</span>
            </div>
          </Card>
          <Callout tone="green" icon={Lightbulb} title="Bon à savoir">
            <CheckList
              items={[
                "Le nom et le code apparaissent en tête de l'arborescence à l'étape suivante.",
                "Le fuseau horaire sert à dater les séances et les publications.",
                "Tout reste modifiable après la mise en service.",
              ]}
            />
          </Callout>
        </div>
      </div>

      <ActionBar
        right={
          <>
            <Button
              icon={Save}
              onClick={() => {
                if (save()) showToast("Identité de l'établissement enregistrée.");
              }}
            >
              Enregistrer
            </Button>
            <Button
              variant="primary"
              iconRight={ArrowRight}
              onClick={() => {
                if (save()) {
                  selectOrg(root.id);
                  router.push("/configuration/organisation/");
                }
              }}
            >
              Suivant : Organisation
            </Button>
          </>
        }
      />

      <Modal open={help} onClose={() => setHelp(false)} title="Aide — identité de l'établissement" size="sm" footer={<Button variant="primary" onClick={() => setHelp(false)}>J&apos;ai compris</Button>}>
        <CheckList
          items={[
            "Un « groupe d'établissements » réunit plusieurs campus sous une même direction.",
            "Le code est court et unique : il préfixe les codes des entités créées ensuite.",
            "L'année académique de départ prérègle le calendrier de l'étape 5.",
          ]}
        />
      </Modal>
    </div>
  );
}
