// Sert l'export statique (dossier out/) sans aucune dépendance, et relaie /api/ vers le backend.
// API_ORIGIN (ex. http://host.docker.internal:8000) ; sans lui, l'application reste en mode démonstration.
// Usage : node scripts/serve.mjs [port]   (port par défaut : 3100)
import { createServer, request as httpRequest } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("../out", import.meta.url)));
const port = Number(process.argv[2] ?? process.env.PORT ?? 3100);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

async function exists(file) {
  try {
    const s = await stat(file);
    return s.isDirectory() ? ((await exists(join(file, "index.html"))) ? join(file, "index.html") : null) : file;
  } catch {
    return null;
  }
}

/**
 * Le client Next demande les segments de préchargement sous un nom « à plat »
 * (__next.ressources.enseignants.__PAGE__.txt) alors que l'export les range en
 * dossiers (__next.ressources/enseignants/__PAGE__.txt). On traduit l'un en l'autre.
 */
function segmentPath(urlPath) {
  const m = urlPath.match(/^(.*\/)__next\.(.+)\.txt$/);
  if (!m) return null;
  const [first, ...rest] = m[2].split(".");
  return rest.length ? `${m[1]}__next.${first}/${rest.join("/")}.txt` : null;
}

async function resolveFile(urlPath) {
  const clean = normalize(decodeURIComponent(urlPath.split("?")[0])).replace(/\\/g, "/").replace(/^(\.\.\/)+/, "");
  const file = join(root, clean);
  if (!file.startsWith(root)) return null;
  const found = await exists(file);
  if (found) return found;
  const seg = segmentPath(clean);
  return seg ? exists(join(root, seg)) : null;
}

const api = process.env.API_ORIGIN ? new URL(process.env.API_ORIGIN) : null;
// Passerelle mobile (réseau local) : l'hôte de l'établissement est imposé, seuls son API et le téléchargement de l'application sont servis.
const tenantHost = process.env.TENANT_HOST || null;
const apk = process.env.APK_FILE || null;

async function gateway(req, res) {
  const url = (req.url ?? "/").split("?")[0];
  if (url.startsWith("/api/v1/")) return proxy(req, res);
  const file = apk ? await exists(apk) : null;
  if (url === "/eduplan.apk" && file) {
    res.writeHead(200, { "content-type": "application/vnd.android.package-archive", "content-disposition": 'attachment; filename="eduplan.apk"', "cache-control": "no-cache" });
    return res.end(await readFile(file));
  }
  res.writeHead(url === "/" ? 200 : 404, { "content-type": TYPES[".html"], "cache-control": "no-cache" });
  res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>EduPlan mobile</title><body style="font:18px system-ui;max-width:28rem;margin:3rem auto;padding:0 1rem"><h1>EduPlan</h1><p>Le serveur répond.</p>${file ? '<p><a href="/eduplan.apk" style="display:inline-block;background:#1d5ce5;color:#fff;padding:14px 22px;border-radius:10px;text-decoration:none">Télécharger l\'application Android</a></p>' : "<p>Application non disponible.</p>"}</body>`);
}

/** L'hôte d'origine est conservé : c'est lui qui désigne le client côté API. */
function proxy(req, res) {
  const headers = { ...req.headers };
  if (tenantHost) headers.host = tenantHost;
  for (const h of ["connection", "keep-alive", "upgrade", "transfer-encoding", "x-forwarded-for", "x-forwarded-host", "x-forwarded-proto"]) delete headers[h];
  // une connexion par requête : réutiliser celles que Gunicorn ferme après 2 s donnait des 502 au hasard
  const up = httpRequest({ hostname: api.hostname, port: api.port || 80, path: req.url, method: req.method, headers, agent: false, timeout: 130_000 }, (r) => {
    const out = { ...r.headers };
    delete out.connection;
    delete out["transfer-encoding"];
    res.writeHead(r.statusCode ?? 502, out);
    r.pipe(res);
  });
  up.on("timeout", () => up.destroy(new Error("délai dépassé")));
  up.on("error", (e) => {
    console.log(`relais ${req.method} ${(req.url ?? "").split("?")[0]} : ${e.message}`);
    if (res.headersSent) return res.destroy();
    res.writeHead(502, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ code: "unavailable", message: "Le serveur EduPlan ne répond pas.", details: null }));
  });
  req.pipe(up);
}

createServer(async (req, res) => {
  if (tenantHost && api) return gateway(req, res);
  if (api && /^\/(api|control)\/v1\//.test(req.url ?? "")) return proxy(req, res); // control : servi par l'API sur l'hôte de contrôle seulement
  const file = await resolveFile(req.url ?? "/").catch(() => null); // adresse mal formée
  if (!file) {
    console.log(`404 ${req.url}`);
    const notFound = join(root, "404.html");
    res.writeHead(404, { "content-type": TYPES[".html"] });
    res.end(await readFile(notFound).catch(() => "404"));
    return;
  }
  // fichiers à empreinte : cache long ; pages : toujours revalidées, sinon une mise à jour reste invisible
  const cache = (req.url ?? "").startsWith("/_next/static/") ? "public, max-age=31536000, immutable" : "no-cache";
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": cache });
  res.end(await readFile(file));
}).listen(port, () => {
  console.log(`EduPlan (export statique) : http://localhost:${port}`);
});
