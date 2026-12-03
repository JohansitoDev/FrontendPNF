/** Etiquetas en español para códigos técnicos de la API (solo presentación). */

const PERMISSION_LABELS: Record<string, string> = {
  "organization.institution.read": "Consultar la institución",
  "organization.branch.read": "Consultar sedes",
  "organization.branch.create": "Crear sedes",
  "organization.branch.update": "Modificar sedes",
  "organization.department.read": "Consultar departamentos",
  "organization.department.create": "Crear departamentos",
  "organization.department.update": "Modificar departamentos",
  "organization.location.read": "Consultar ubicaciones",
  "organization.location.create": "Crear ubicaciones",
  "organization.location.update": "Modificar ubicaciones",
  "organization.employee.read": "Consultar empleados",
  "organization.employee.create": "Crear empleados",
  "organization.employee.update": "Modificar empleados",
  "workflow.task.read": "Consultar tareas de aprobación",
  "workflow.task.decide": "Aprobar, devolver o rechazar tareas",
  "workflow.definition.read": "Consultar definiciones de workflow",
  "workflow.definition.create": "Crear definiciones de workflow",
  "workflow.definition.update": "Modificar borradores de workflow",
  "workflow.definition.publish": "Publicar versiones de workflow",
  "identity.user.read": "Consultar usuarios",
  "identity.role.read": "Consultar roles",
  "identity.role.create": "Crear roles",
  "identity.user_role.assign": "Asignar roles",
  "identity.permission.read": "Consultar el catálogo de permisos",
  "audit.event.read": "Consultar eventos de auditoría",
  "identity.user.update": "Modificar usuarios",
  "identity.user_role.revoke": "Revocar roles",
  "organization.assignment.create": "Crear asignaciones de empleados",
  "catalog.rubric.read": "Consultar rubros",
  "catalog.rubric.create": "Crear rubros",
  "catalog.rubric.update": "Modificar rubros",
  "catalog.category.read": "Consultar categorías",
  "catalog.category.create": "Crear categorías",
  "catalog.category.update": "Modificar categorías",
  "catalog.unit.read": "Consultar unidades de medida",
  "catalog.unit.create": "Crear unidades de medida",
  "catalog.unit.update": "Modificar unidades de medida",
  "catalog.brand.read": "Consultar marcas",
  "catalog.brand.create": "Crear marcas",
  "catalog.brand.update": "Modificar marcas",
  "catalog.model.read": "Consultar modelos",
  "catalog.model.create": "Crear modelos",
  "catalog.model.update": "Modificar modelos",
  "settings.code_format.read": "Consultar formatos de código",
  "settings.code_format.manage": "Administrar formatos de código",
  "settings.currency.read": "Consultar monedas",
  "settings.currency.manage": "Administrar monedas",
  "settings.tax_rate.read": "Consultar tasas de impuesto",
  "settings.tax_rate.manage": "Administrar tasas de impuesto",
  "settings.rounding.read": "Consultar la política de redondeo",
  "settings.rounding.manage": "Administrar la política de redondeo",
  "documents.policy.read": "Consultar la política de documentos",
  "documents.policy.manage": "Administrar la política de documentos",
  "documents.file.upload": "Subir archivos y versiones propias",
  "documents.file.manage": "Gestionar archivos de la institución",
};

export function permissionLabel(code: string): string {
  return PERMISSION_LABELS[code] ?? code;
}

/** ¿Existe etiqueta en español para el permiso? (para avisar de códigos nuevos sin traducir). */
export function hasPermissionLabel(code: string): boolean {
  return code in PERMISSION_LABELS;
}

const MODULE_LABELS: Record<string, string> = {
  organization: "Organización",
  workflow: "Trámites y aprobaciones",
  identity: "Identidad y accesos",
  audit: "Auditoría",
  catalog: "Catálogo",
  settings: "Configuración",
  documents: "Documentos",
};

export function moduleLabel(permissionCode: string): string {
  const prefix = permissionCode.split(".")[0] ?? "";
  return MODULE_LABELS[prefix] ?? prefix;
}

/** Orden de presentación de los módulos en «Mis permisos». */
const MODULE_ORDER = ["organization", "workflow", "catalog", "settings", "documents", "identity", "audit"];

export interface PermissionGroup {
  /** Prefijo técnico del módulo (`organization`). */
  module: string;
  label: string;
  items: Array<{ code: string; label: string; scope: string }>;
}

/**
 * Agrupa los permisos por módulo con nombres legibles. El código técnico se conserva solo como
 * texto secundario. Duplicados (mismo permiso y alcance) se muestran una vez; módulos desconocidos
 * van al final con su prefijo.
 */
export function groupPermissions(grants: ReadonlyArray<{ permission: string; scope_type: string }>): PermissionGroup[] {
  const groups = new Map<string, PermissionGroup>();
  for (const grant of grants) {
    const moduleKey = grant.permission.split(".")[0] ?? "";
    const group = groups.get(moduleKey) ?? { module: moduleKey, label: moduleLabel(grant.permission), items: [] };
    const scope = SCOPE_LABELS[grant.scope_type] ?? grant.scope_type;
    if (!group.items.some((i) => i.code === grant.permission && i.scope === scope)) {
      group.items.push({ code: grant.permission, label: permissionLabel(grant.permission), scope });
    }
    groups.set(moduleKey, group);
  }
  const rank = (module: string) => {
    const index = MODULE_ORDER.indexOf(module);
    return index === -1 ? MODULE_ORDER.length : index;
  };
  return [...groups.values()]
    .sort((a, b) => rank(a.module) - rank(b.module) || a.label.localeCompare(b.label, "es"))
    .map((g) => ({ ...g, items: [...g.items].sort((x, y) => x.label.localeCompare(y.label, "es") || x.scope.localeCompare(y.scope, "es")) }));
}

export interface RolePermissionGroup {
  module: string;
  label: string;
  items: Array<{ code: string; label: string }>;
}

/**
 * Agrupa códigos de permiso (sin alcance) por módulo con nombres en español, para el detalle de un
 * rol y el selector de permisos. Un código sin etiqueta propia usa `descriptions[code]` (la
 * descripción del catálogo de la API) y, si tampoco existe, el propio código.
 */
export function groupPermissionCodes(codes: readonly string[], descriptions: Readonly<Record<string, string>> = {}): RolePermissionGroup[] {
  const groups = new Map<string, RolePermissionGroup>();
  for (const code of new Set(codes)) {
    const moduleKey = code.split(".")[0] ?? "";
    const group = groups.get(moduleKey) ?? { module: moduleKey, label: moduleLabel(code), items: [] };
    group.items.push({ code, label: hasPermissionLabel(code) ? permissionLabel(code) : (descriptions[code] ?? code) });
    groups.set(moduleKey, group);
  }
  const rank = (module: string) => {
    const index = MODULE_ORDER.indexOf(module);
    return index === -1 ? MODULE_ORDER.length : index;
  };
  return [...groups.values()]
    .sort((a, b) => rank(a.module) - rank(b.module) || a.label.localeCompare(b.label, "es"))
    .map((g) => ({ ...g, items: [...g.items].sort((x, y) => x.label.localeCompare(y.label, "es") || x.code.localeCompare(y.code)) }));
}

export const SCOPE_LABELS: Record<string, string> = {
  institution: "Toda la institución",
  branch: "Una sede",
  department: "Un departamento",
};

export const INSTANCE_STATUS_LABELS: Record<string, string> = {
  in_progress: "En curso",
  approved: "Aprobado",
  rejected: "Rechazado",
  returned: "Devuelto",
};

export const TASK_STATUS_LABELS: Record<string, string> = {
  open: "Abierta",
  completed: "Completada",
  cancelled: "Cancelada",
};

export const DECISION_LABELS: Record<string, string> = {
  approve: "Aprobada",
  return: "Devuelta",
  reject: "Rechazada",
};

export const HISTORY_EVENT_LABELS: Record<string, string> = {
  instance_started: "Trámite iniciado",
  task_created: "Tarea creada",
  task_decided: "Tarea decidida",
  instance_completed: "Trámite concluido",
  instance_resubmitted: "Trámite reenviado",
};

export const ENTITY_STATUS_LABELS: Record<string, string> = {
  active: "Activo",
  inactive: "Inactivo",
};
