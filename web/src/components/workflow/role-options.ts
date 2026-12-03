import type { RoleOut } from "@/lib/iam-data";
import { roleLabel } from "@/lib/workflow-data";

/** Opciones de rol para los pasos: los inactivos se marcan (la API exige roles activos al publicar). */
export function roleOptions(roles: readonly RoleOut[]): Array<{ value: string; label: string }> {
  return roles.map((r) => ({ value: r.id, label: r.status === "active" ? roleLabel(r) : `${roleLabel(r)} (inactivo)` }));
}
