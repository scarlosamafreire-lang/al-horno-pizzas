import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = { title: { default: "Al Horno", template: "%s · Al Horno" }, robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#2e5b3b", width: "device-width", initialScale: 1 };

export default function Raiz({ children }: { children: React.ReactNode }) {
  return <html lang="es"><body>{children}</body></html>;
}
