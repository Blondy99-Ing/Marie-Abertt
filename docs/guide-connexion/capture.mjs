#!/usr/bin/env node
// Captures réelles des parcours de connexion, pour le guide (docs/guide-connexion/).
// Une session Chrome par parcours : EduPlan → Keycloak → retour, comme un vrai utilisateur.
//
//   node docs/guide-connexion/capture.mjs            (pile démarrée, comptes de démonstration créés)
// env : CHROME=chemin, EDUPLAN_DEMO_PASSWORD (sinon lu dans backend/tools/demo.py)
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, "images");
mkdirSync(OUT, { recursive: true });
const PW = process.env.EDUPLAN_DEMO_PASSWORD || readFileSync(join(here, "../../backend/tools/demo.py"), "utf8").match(/"(Demo-[^"]+)"/)[1];
const CHROME = process.env.CHROME || ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome"].find(existsSync);
const W = 1440, H = 900;

async function session() {
  const port = 9300 + Math.floor(Math.random() * 600), profile = join(tmpdir(), `guide-${process.pid}-${port}`);
  const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, "--no-first-run", "--no-default-browser-check", `--user-data-dir=${profile}`, `--window-size=${W},${H}`, "--hide-scrollbars", "--lang=fr-FR", "about:blank"], { stdio: "ignore" });
  let v;
  for (let i = 0; i < 150 && !v; i++) { try { v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch { await sleep(100); } }
  const ws = new WebSocket(v.webSocketDebuggerUrl);
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
  let seq = 0; const pending = new Map(), errors = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.fail(new Error(m.error.message)) : p.ok(m.result); }
    else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  };
  const send = (method, params = {}, sessionId) => new Promise((ok, fail) => { const id = ++seq; pending.set(id, { ok, fail }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const cdp = (m, p) => send(m, p, sessionId);
  await cdp("Page.enable"); await cdp("Runtime.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  const js = async (expr) => { const r = await cdp("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? `ERREUR ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}` : r.result?.value; };
  const until = async (expr, what, ms = 20000) => {
    for (let t = 0; t < ms; t += 250) { await sleep(250); if (await js(`(()=>{try{return !!(${expr})}catch{return false}})()`)) return; }
    throw new Error(`attente dépassée : ${what} (${await js("location.href")})`);
  };
  return {
    js, until, errors,
    go: async (url) => { await cdp("Page.navigate", { url }); await sleep(500); },
    shot: async (name, caption) => {
      await sleep(700);
      const { data } = await cdp("Page.captureScreenshot", { format: "jpeg", quality: 82 });
      writeFileSync(join(OUT, `${name}.jpg`), Buffer.from(data, "base64"));
      console.log(`  ${name}.jpg  ${caption}`);
    },
    close: () => { try { chrome.kill(); } catch {} try { rmSync(profile, { recursive: true, force: true }); } catch {} },
  };
}

// champs de la page Keycloak (formulaire HTML classique)
const fill = (sel, v) => `(()=>{const e=document.querySelector(${JSON.stringify(sel)}); e.value=${JSON.stringify(v)}; e.dispatchEvent(new Event('input',{bubbles:true})); return true})()`;
const click = (text) => `(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.trim().startsWith(${JSON.stringify(text)})); b.click(); return true})()`;
// champs React : passer par le setter natif
const fillReact = (sel, v) => `(()=>{const e=document.querySelector(${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(v)}); e.dispatchEvent(new Event('input',{bubbles:true})); return true})()`;

async function keycloakLogin(s, email, prefix, n) {
  await s.until("location.host.startsWith('localhost:8080') && document.querySelector('#username')", "page Keycloak");
  await s.js(fill("#username", email));
  await s.shot(`${prefix}-${n}-keycloak-courriel`, "Keycloak demande d'abord le courriel");
  await s.js("document.querySelector('#kc-login').click()");
  await s.until("document.querySelector('#password')", "étape mot de passe");
  await s.js(fill("#password", PW));
  await s.shot(`${prefix}-${n + 1}-keycloak-mot-de-passe`, "puis le mot de passe");
  await s.js("document.querySelector('#kc-login').click()");
}

console.log("Console de la plateforme");
{
  const s = await session();
  await s.go("http://control.localhost:3200/");
  await s.until("[...document.querySelectorAll('button')].some(b=>b.innerText.trim()==='Se connecter')", "page de connexion console");
  await s.shot("console-1-connexion", "Page de connexion de la console");
  await s.js(click("Se connecter"));
  await keycloakLogin(s, "super@eduplan.local", "console", 2);
  await s.until("location.host==='control.localhost:3200' && document.querySelector('tbody tr')", "liste des établissements");
  await s.shot("console-4-etablissements", "Console : liste des établissements");
  await s.js("[...document.querySelectorAll('tbody tr')].find(r=>r.innerText.includes('Marie-Albert')).click()");
  await s.shot("console-5-fiche", "Fiche d'un établissement et ses actions");
  await s.js(click("Nouvel établissement"));
  await s.until("document.querySelector('#tn')", "formulaire de création");
  await s.js(fillReact("#tn", "Collège Démo du Guide"));
  await s.js(fillReact("#ta", "directrice@college-guide.test"));
  await s.shot("console-6-creation", "Création d'un établissement");
  await s.js("[...document.querySelectorAll('dialog[open] button')].find(b=>b.innerText.trim()==='Créer').click()");
  await s.until("document.querySelector('dialog[open] input[readonly]') && /prêt/.test(document.querySelector('dialog[open]').innerText)", "établissement prêt", 60000);
  await s.shot("console-7-invitation", "Établissement prêt et lien d'invitation de son administrateur");
  const link = await s.js("document.querySelector('dialog[open] input[readonly]').value");
  writeFileSync(join(tmpdir(), "guide-invitation.txt"), link);
  if (s.errors.length) console.log("  erreurs de page :", s.errors);
  s.close();
}

console.log("Invitation (première connexion d'un administrateur)");
{
  const s = await session();
  await s.go(readFileSync(join(tmpdir(), "guide-invitation.txt"), "utf8"));
  rmSync(join(tmpdir(), "guide-invitation.txt"));
  await s.until("document.querySelector('#np')", "page d'invitation");
  await s.js(fillReact("#np", PW));
  await s.js(fillReact("#np2", PW));
  await s.shot("invitation-1-mot-de-passe", "L'invité choisit son mot de passe");
  await s.js("document.querySelector('form button[type=submit]').click()");
  await s.until("document.querySelector('[aria-label=\"Se déconnecter\"]')", "espace de l'établissement");
  await s.shot("invitation-2-connecte", "Il arrive dans son établissement");
  if (s.errors.length) console.log("  erreurs de page :", s.errors);
  s.close();
}

console.log("Établissement (connexion habituelle)");
{
  const s = await session();
  await s.go("http://marie-albert.localhost:3200/");
  await s.until("[...document.querySelectorAll('button')].some(b=>b.innerText.trim()==='Se connecter')", "page de connexion établissement");
  await s.shot("etablissement-1-connexion", "Page de connexion de l'établissement");
  await s.js(click("Se connecter"));
  await keycloakLogin(s, "planificateur@eduplan.local", "etablissement", 2);
  await s.until("location.host.startsWith('marie-albert') && document.querySelector('[aria-label=\"Se déconnecter\"]')", "espace connecté");
  await s.shot("etablissement-4-accueil", "Accueil de l'établissement, connecté");
  await s.go("http://marie-albert.localhost:3200/planification/publication/");
  await s.until("/Historique|Aucune version/.test(document.querySelector('main')?.innerText||'')", "écran publication");
  await s.shot("etablissement-5-ecran", "Un écran relié aux vraies données");
  if (s.errors.length) console.log("  erreurs de page :", s.errors);
  s.close();
}
console.log("Terminé :", OUT);
