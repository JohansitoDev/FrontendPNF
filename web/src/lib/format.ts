/** Presentación de fechas en America/Santo_Domingo (AGENTS.md: timestamps con zona). */

const TIME_ZONE = "America/Santo_Domingo";

const formatter = new Intl.DateTimeFormat("es-DO", {
  timeZone: TIME_ZONE,
  dateStyle: "medium",
  timeStyle: "short",
});

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : formatter.format(date);
}

const HOUR_FORMAT = new Intl.DateTimeFormat("es-DO", { timeZone: TIME_ZONE, hour: "numeric", hourCycle: "h23" });

/** Saludo según la hora en America/Santo_Domingo. */
export function greeting(now: Date): string {
  const hour = Number(HOUR_FORMAT.format(now));
  if (hour < 12) return "Buenos días";
  return hour < 19 ? "Buenas tardes" : "Buenas noches";
}

/** Iniciales (máximo dos) para el avatar; «?» si no hay nombre. */
export function initials(name: string | null | undefined): string {
  const words = (name ?? "").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = words[0]?.[0] ?? "";
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? "") : "";
  return (first + last).toLocaleUpperCase("es-DO");
}

/** Primer nombre para el saludo. */
export function firstName(name: string | null | undefined): string {
  return (name ?? "").trim().split(/\s+/)[0] ?? "";
}
