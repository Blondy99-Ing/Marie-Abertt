// Sert l'export statique (dossier out/) sans aucune dépendance.
// Usage : node scripts/serve.mjs [port]   (port par défaut : 3100)
import { createServer } from "node:http";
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

createServer(async (req, res) => {
  const file = await resolveFile(req.url ?? "/");
  if (!file) {
    console.log(`404 ${req.url}`);
    const notFound = join(root, "404.html");
    res.writeHead(404, { "content-type": TYPES[".html"] });
    res.end(await readFile(notFound).catch(() => "404"));
    return;
  }
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  res.end(await readFile(file));
}).listen(port, () => {
  console.log(`EduPlan (export statique) : http://localhost:${port}`);
});
