import type { NextConfig } from "next";

// Cabeceras de seguridad comunes; la CSP con nonce se fija en src/proxy.ts.
const nextConfig: NextConfig = {
  // compilación separada para pruebas E2E / previsualización (no comparte .next con el servidor de desarrollo)
  distDir: process.env.AHP_DIST_DIR || ".next",
  poweredByHeader: false,
  agentRules: false,
  devIndicators: false,
  experimental: { agentUpgrade: false },
  reactStrictMode: true,
  serverExternalPackages: ["pg", "node-forge"],
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        // privada y no indexable en cualquier ambiente (AHP-003.1 §2): además de la meta robots y de robots.txt
        { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
        // HSTS solo en la compilación de producción (en local se sirve por http)
        ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
      ],
    }];
  },
};
export default nextConfig;
