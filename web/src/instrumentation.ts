/** Valida la configuración del BFF al arrancar el servidor (falla rápido, sin imprimir secretos). */
import { isPreviewMode } from "./lib/config";

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (isPreviewMode()) return;
  const { getConfig } = await import("./lib/config");
  getConfig();
}
