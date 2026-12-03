/**
 * Antigüedad de las tareas y tiempo relativo (solo presentación).
 *
 * El umbral de resalte NO es un SLA ni define tareas «vencidas»: el negocio no ha definido plazos
 * (docs/10, D17). Es una ayuda visual provisional; cuando D17 se resuelva se sustituye o se elimina.
 */

export const AGING_THRESHOLD_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Días completos transcurridos desde `iso` hasta `now` (nunca negativos; fecha inválida = 0). */
export function daysSince(iso: string, now: Date): number {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return 0;
  return Math.max(0, Math.floor((now.getTime() - time) / DAY_MS));
}

export function isAging(iso: string, now: Date, threshold: number = AGING_THRESHOLD_DAYS): boolean {
  return daysSince(iso, now) > threshold;
}

/** «hoy», «hace 1 día», «hace N días». */
export function ageLabel(iso: string, now: Date): string {
  const days = daysSince(iso, now);
  if (days === 0) return "hoy";
  return days === 1 ? "hace 1 día" : `hace ${days} días`;
}

/** «hace unos segundos», «hace N minutos», «hace N horas» (para «Actualizado …»). */
export function relativeTime(from: Date, now: Date): string {
  const seconds = Math.max(0, Math.floor((now.getTime() - from.getTime()) / 1000));
  if (seconds < 45) return "hace unos segundos";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return minutes === 1 ? "hace 1 minuto" : `hace ${minutes} minutos`;
  const hours = Math.floor(minutes / 60);
  return hours === 1 ? "hace 1 hora" : `hace ${hours} horas`;
}
