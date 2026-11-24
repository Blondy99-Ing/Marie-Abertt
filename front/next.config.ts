import type { NextConfig } from "next";

/**
 * Export entièrement statique : `npm run build` produit le dossier `out/`,
 * à servir par n'importe quel hébergement de fichiers (aucun serveur Node requis).
 */
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
};

export default nextConfig;
