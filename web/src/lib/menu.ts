/**
 * Menú lateral construido a partir de los permisos de `/me/permissions`.
 *
 * Es solo cosmético: muestra lo que el usuario podría usar. La autorización real sigue en la API
 * (FastAPI, AGENTS.md); un acceso directo a una vista sin permiso recibe 403/404 de la API.
 */

/** Nombre del icono de lucide (se resuelve en el cliente: los componentes no cruzan al cliente como props). */
export type MenuIcon =
  | "home"
  | "user"
  | "building"
  | "network"
  | "map-pin"
  | "users"
  | "inbox"
  | "tags"
  | "layers"
  | "ruler"
  | "bookmark"
  | "package"
  | "user-cog"
  | "shield"
  | "scroll"
  | "workflow"
  | "hash"
  | "coins"
  | "percent"
  | "calculator"
  | "file-text";

export interface MenuLink {
  label: string;
  href: string;
  icon: MenuIcon;
}

export interface MenuSection {
  label: string;
  links: MenuLink[];
}

interface MenuItemDef extends MenuLink {
  /** Permiso de lectura que habilita el enlace; null = siempre visible para un usuario autenticado. */
  permission: string | null;
}

interface MenuSectionDef {
  label: string;
  items: MenuItemDef[];
}

export const MENU: readonly MenuSectionDef[] = [
  {
    label: "Cuenta",
    items: [
      { label: "Inicio", href: "/", icon: "home", permission: null },
      { label: "Mi perfil", href: "/perfil", icon: "user", permission: null },
    ],
  },
  {
    label: "Organización",
    items: [
      { label: "Sedes", href: "/organizacion/sedes", icon: "building", permission: "organization.branch.read" },
      { label: "Departamentos", href: "/organizacion/departamentos", icon: "network", permission: "organization.department.read" },
      { label: "Ubicaciones", href: "/organizacion/ubicaciones", icon: "map-pin", permission: "organization.location.read" },
      { label: "Empleados", href: "/organizacion/empleados", icon: "users", permission: "organization.employee.read" },
    ],
  },
  {
    label: "Catálogo",
    items: [
      { label: "Rubros", href: "/catalogo/rubros", icon: "tags", permission: "catalog.rubric.read" },
      { label: "Categorías", href: "/catalogo/categorias", icon: "layers", permission: "catalog.category.read" },
      { label: "Unidades de medida", href: "/catalogo/unidades", icon: "ruler", permission: "catalog.unit.read" },
      { label: "Marcas", href: "/catalogo/marcas", icon: "bookmark", permission: "catalog.brand.read" },
      { label: "Modelos", href: "/catalogo/modelos", icon: "package", permission: "catalog.model.read" },
    ],
  },
  {
    label: "Administración",
    items: [
      { label: "Usuarios", href: "/administracion/usuarios", icon: "user-cog", permission: "identity.user.read" },
      { label: "Roles", href: "/administracion/roles", icon: "shield", permission: "identity.role.read" },
      { label: "Flujos de aprobación", href: "/administracion/flujos", icon: "workflow", permission: "workflow.definition.read" },
    ],
  },
  {
    label: "Configuración",
    items: [
      { label: "Formatos de código", href: "/administracion/configuracion/formatos-de-codigo", icon: "hash", permission: "settings.code_format.read" },
      { label: "Monedas", href: "/administracion/configuracion/monedas", icon: "coins", permission: "settings.currency.read" },
      { label: "Tasas de impuesto", href: "/administracion/configuracion/impuestos", icon: "percent", permission: "settings.tax_rate.read" },
      { label: "Redondeo", href: "/administracion/configuracion/redondeo", icon: "calculator", permission: "settings.rounding.read" },
      { label: "Documentos", href: "/administracion/configuracion/documentos", icon: "file-text", permission: "documents.policy.read" },
    ],
  },
  {
    label: "Auditoría",
    items: [{ label: "Eventos de auditoría", href: "/auditoria", icon: "scroll", permission: "audit.event.read" }],
  },
  {
    label: "Trámites",
    items: [{ label: "Bandeja de aprobación", href: "/bandeja", icon: "inbox", permission: "workflow.task.read" }],
  },
];

/** Secciones que no generan «Accesos rápidos» en Inicio (configuración de uso esporádico). */
export const QUICK_ACCESS_EXCLUDED: ReadonlySet<string> = new Set(["Configuración"]);

export function buildMenu(grants: ReadonlyArray<{ permission: string }>): MenuSection[] {
  const granted = new Set(grants.map((g) => g.permission));
  const sections: MenuSection[] = [];
  for (const section of MENU) {
    const links = section.items
      .filter((item) => item.permission === null || granted.has(item.permission))
      .map(({ label, href, icon }) => ({ label, href, icon }));
    if (links.length > 0) sections.push({ label: section.label, links });
  }
  return sections;
}

/** ¿El enlace corresponde a la ruta actual? `/` solo coincide exacto; el resto también por subrutas. */
export function isActive(href: string, pathname: string): boolean {
  const path = pathname.split("?")[0] ?? pathname;
  if (href === "/") return path === "/";
  return path === href || path.startsWith(`${href}/`);
}

/** Permiso que habilita el contador de pendientes y la tarjeta de tareas del Inicio. */
export const TASK_READ_PERMISSION = "workflow.task.read";
