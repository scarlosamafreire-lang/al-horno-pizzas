import type { MetadataRoute } from "next";

// Sitio privado: ningún buscador debe rastrearlo (AHP-003.1 §2). Complementa X-Robots-Tag y la meta robots.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
