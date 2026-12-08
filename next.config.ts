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
      ],
    }];
  },
};
export default nextConfig;
