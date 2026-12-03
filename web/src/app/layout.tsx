import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";

import { parseTheme, themeClass, THEME_COOKIE } from "@/lib/theme";

import "./globals.css";

export const metadata: Metadata = {
  title: { default: "SIGAP", template: "%s · SIGAP" },
  description: "Sistema Integrado de Gestión Administrativa y Patrimonial",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Renderizado dinámico: la CSP lleva un nonce distinto por petición (proxy.ts).
  await connection();
  // El tema viene de la cookie `sigap_theme`: la clase se escribe en el servidor, sin script inline.
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="es" className={themeClass(theme)}>
      <body>{children}</body>
    </html>
  );
}
