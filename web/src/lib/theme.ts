/**
 * Tema claro/oscuro/sistema. La preferencia vive en la cookie `sigap_theme` (no HttpOnly: la escribe
 * el conmutador; SameSite=Lax). El servidor la lee en el layout raíz y pone la clase en `<html>`, así
 * no hay parpadeo ni hace falta ningún script inline (CSP con nonce, ADR 0011). «Sistema» no lleva
 * clase: lo resuelve `prefers-color-scheme` en CSS.
 */

export const THEME_COOKIE = "sigap_theme";
export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** Valor desconocido o ausente = «sistema» (nunca se confía en el contenido de la cookie). */
export function parseTheme(value: string | null | undefined): Theme {
  return (THEMES as readonly string[]).includes(value ?? "") ? (value as Theme) : "system";
}

/** Clase de `<html>` para un tema: «sistema» no lleva clase. */
export function themeClass(theme: Theme): string | undefined {
  return theme === "system" ? undefined : theme;
}

/** Texto de la cookie (se asigna a `document.cookie`); `Secure` solo bajo HTTPS. */
export function themeCookie(theme: Theme, secure: boolean): string {
  return `${THEME_COOKIE}=${theme}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

/** Aplica el tema al elemento `<html>` (cliente). */
export function applyTheme(root: { classList: DOMTokenList }, theme: Theme): void {
  root.classList.remove("light", "dark");
  const cls = themeClass(theme);
  if (cls) root.classList.add(cls);
}

/** Guarda la preferencia (cliente): escribe la cookie y aplica la clase de inmediato. */
export function persistTheme(theme: Theme): void {
  document.cookie = themeCookie(theme, window.location.protocol === "https:");
  applyTheme(document.documentElement, theme);
}
