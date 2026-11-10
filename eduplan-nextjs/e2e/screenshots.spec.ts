import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const output = resolve(process.cwd(), "artifacts", "screenshots");
test("captures des principaux écrans EduPlan", async ({ page }, testInfo) => {
  test.skip(
    testInfo.project.name !== "chromium",
    "Captures desktop uniquement",
  );
  mkdirSync(output, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Choisissez votre profil" }),
  ).toBeVisible();
  await page.screenshot({
    path: resolve(output, "01-connexion.png"),
    fullPage: true,
  });
  await page
    .getByRole("button", { name: /Administrateur organisation/ })
    .click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByRole("button", { name: "Entrer dans EduPlan" }).click();
  await expect(
    page.getByRole("heading", { name: "Bienvenue dans EduPlan" }),
  ).toBeVisible();
  await page.screenshot({
    path: resolve(output, "02-tableau-de-bord.png"),
    fullPage: true,
  });
  for (const [button, expected, file] of [
    ["Campus et infrastructures", "Parc immobilier et salles", "02a-infrastructures.png"],
    ["Règles de fonctionnement", "Modèles de fonctionnement", "02b-regles.png"],
    ["Années, classes et groupes", "Année et organisation pédagogique", "02c-pedagogie.png"],
    ["Disponibilités et charges", "Définir les disponibilités", "02d-disponibilites.png"],
    ["Tableau de bord planning", "Campagne en cours", "02e-pilotage-planning.png"],
  ] as const) {
    await page.getByRole("button", { name: button }).click();
    await expect(page.getByText(expected).first()).toBeVisible();
    await page.screenshot({ path: resolve(output, file), fullPage: true });
  }
  await page.getByRole("button", { name: "Enseignants", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Gestion des enseignants" })).toBeVisible();
  await page.screenshot({ path: resolve(output, "02f-enseignants.png"), fullPage: true });
  await page.getByRole("button", { name: /Ajouter un enseignant/ }).click();
  await expect(page.getByRole("heading", { name: "Ajouter un enseignant" })).toBeVisible();
  await page.screenshot({ path: resolve(output, "02g-ajout-enseignant.png"), fullPage: true });
  await page.getByRole("button", { name: "Affectations pédagogiques", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Affectations pédagogiques", level: 2 })).toBeVisible();
  await page.screenshot({ path: resolve(output, "02j-affectations.png"), fullPage: true });
  await page.getByRole("button", { name: "Campagnes", exact: true }).click();
  await expect(page.getByText("Campagne de planification")).toBeVisible();
  await page.screenshot({ path: resolve(output, "02h-campagne.png"), fullPage: true });
  await page.getByRole("button", { name: /Lancer le diagnostic/ }).click();
  await expect(page.getByText("Diagnostic de la campagne")).toBeVisible();
  await page.screenshot({ path: resolve(output, "02i-diagnostic.png"), fullPage: true });
  await page.getByRole("button", { name: /Organisation académique/ }).click();
  await expect(page.getByText("Arborescence interactive")).toBeVisible();
  await page.screenshot({
    path: resolve(output, "03-explorateur-arborescence.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Génération", exact: true }).click();
  await page.getByRole("button", { name: /Générer l’emploi du temps/ }).click();
  await page.getByRole("button", { name: /Voir le calendrier/ }).click();
  await expect(page.getByText("Calendrier hebdomadaire")).toBeVisible();
  await page.screenshot({
    path: resolve(output, "04-calendrier-genere.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: /Contrôle qualité/ }).click();
  await page.getByRole("button", { name: /Valider/ }).click();
  await page.getByRole("button", { name: /Soumettre à validation/ }).click();
  await page.getByRole("button", { name: /Approuver/ }).click();
  await page.getByRole("button", { name: /Publier la version/ }).click();
  await expect(
    page.locator(".published-state"),
  ).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: resolve(output, "05-publication.png"),
    fullPage: true,
  });
});
