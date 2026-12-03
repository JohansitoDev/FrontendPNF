/** Migas de pan a partir de la ruta (solo presentación; los títulos son los del menú). */

export interface Crumb {
  label: string;
  /** Sin `href` = no es una página (o es la actual). */
  href?: string;
}

const ORGANIZATION: Record<string, string> = {
  sedes: "Sedes",
  departamentos: "Departamentos",
  ubicaciones: "Ubicaciones",
  empleados: "Empleados",
};

const CATALOG: Record<string, string> = {
  rubros: "Rubros",
  categorias: "Categorías",
  unidades: "Unidades de medida",
  marcas: "Marcas",
  modelos: "Modelos",
};

/** Migas de un recurso administrable: lista, «Nuevo» o detalle. `Catálogo`/`Organización` no son páginas. */
function resourceCrumbs(home: Crumb, group: string, labels: Record<string, string>, segments: string[]): Crumb[] {
  const [, slug, third] = segments;
  const resource = (slug && labels[slug]) || "Listado";
  const trail: Crumb[] = [home, { label: group }];
  if (!third) return [...trail, { label: resource }];
  return [...trail, { label: resource, href: `/${segments[0]}/${slug}` }, { label: third === "nuevo" ? "Nuevo" : "Detalle" }];
}

const ADMINISTRATION: Record<string, string> = {
  usuarios: "Usuarios",
  roles: "Roles",
  flujos: "Flujos de aprobación",
};

/** Migas de los flujos de aprobación: listado, alta, definición, versión y edición del borrador. */
function workflowCrumbs(home: Crumb, segments: string[]): Crumb[] {
  const [, , id, section, versionId, action] = segments;
  const trail: Crumb[] = [home, { label: "Administración" }];
  const list = "/administracion/flujos";
  if (!id) return [...trail, { label: "Flujos de aprobación" }];
  const root: Crumb = { label: "Flujos de aprobación", href: list };
  if (id === "nuevo") return [...trail, root, { label: "Nuevo" }];
  if (!section) return [...trail, root, { label: "Detalle" }];
  const detail: Crumb = { label: "Detalle", href: `${list}/${id}` };
  if (section === "versiones" && versionId && action === "editar") return [...trail, root, detail, { label: "Versión", href: `${list}/${id}/versiones/${versionId}` }, { label: "Editar borrador" }];
  return [...trail, root, detail, { label: "Versión" }];
}

const SETTINGS: Record<string, string> = {
  "formatos-de-codigo": "Formatos de código",
  monedas: "Monedas",
  impuestos: "Tasas de impuesto",
  redondeo: "Redondeo",
  documentos: "Documentos",
};

export function breadcrumbsFor(pathname: string): Crumb[] {
  const path = pathname.split("?")[0] ?? "/";
  const segments = path.split("/").filter(Boolean);
  const home: Crumb = { label: "Inicio", href: "/" };
  const [first, second] = segments;
  if (!first) return [{ label: "Inicio" }];
  switch (first) {
    case "perfil":
      return [home, { label: "Mi perfil" }];
    case "novedades":
      return [home, { label: "Novedades" }];
    case "bandeja":
      return second
        ? [home, { label: "Bandeja de aprobación", href: "/bandeja" }, { label: "Detalle de tarea" }]
        : [home, { label: "Bandeja de aprobación" }];
    case "organizacion":
      return resourceCrumbs(home, "Organización", ORGANIZATION, segments);
    case "catalogo":
      return resourceCrumbs(home, "Catálogo", CATALOG, segments);
    case "administracion":
      if (second === "flujos") return workflowCrumbs(home, segments);
      if (second === "configuracion") {
        const [, , slug] = segments;
        return [home, { label: "Administración" }, { label: "Configuración" }, { label: (slug && SETTINGS[slug]) || "Listado" }];
      }
      return resourceCrumbs(home, "Administración", ADMINISTRATION, segments);
    case "auditoria":
      return [home, { label: "Auditoría" }];
    default:
      return [home];
  }
}
