/**
 * Definición declarativa de los recursos administrables (Catálogo y Organización, U12).
 *
 * Es solo presentación y validación de conveniencia: la API valida y autoriza siempre. Los campos
 * `immutable` solo se envían al crear (el código, la marca de un modelo, la sede de una ubicación y
 * la referencia externa de un empleado no se pueden cambiar después, ADR 0010 / docs/11 §7).
 */

export type FieldKind = "text" | "textarea" | "email" | "select";

export interface FieldDef {
  /** Nombre del campo en la API (inglés). */
  name: string;
  /** Etiqueta visible (español). */
  label: string;
  kind: FieldKind;
  required?: boolean;
  maxLength?: number;
  help?: string;
  /** Solo se envía al crear; en edición se muestra de solo lectura. */
  immutable?: boolean;
  /** Es el código humano (se normaliza a mayúsculas y se valida el formato). */
  isCode?: boolean;
  /** Clave de las opciones del `<select>` (las carga el servidor desde la API). */
  optionsKey?: "parent" | "branch" | "brand";
  /** Texto de la opción vacía de un `<select>` opcional. */
  emptyLabel?: string;
  /** Campo del formulario del que depende el filtrado de las opciones (misma sede). */
  dependsOn?: string;
}

/** Opción de un `<select>` cargada por el servidor desde la API. */
export interface Option {
  value: string;
  label: string;
  /** Agrupador (la sede de una ubicación) para filtrar opciones dependientes. */
  group?: string;
}

export type ResourceGroup = "catalogo" | "organizacion";

export interface ResourceDef {
  group: ResourceGroup;
  /** Segmento de la ruta en español: `/catalogo/<slug>` o `/organizacion/<slug>`. */
  slug: string;
  /** Recurso de la API (`/api/v1/<apiPath>`). */
  apiPath: string;
  title: string;
  /** Nombre singular en minúscula, para mensajes («el rubro»). */
  singular: string;
  newLabel: string;
  /** Prefijo de permisos: `<prefijo>.read|create|update`. */
  permission: string;
  /** Mensajes con concordancia de género. */
  feminine: boolean;
  fields: FieldDef[];
}

const CODE: FieldDef = {
  name: "code",
  label: "Código",
  kind: "text",
  required: true,
  maxLength: 32,
  immutable: true,
  isCode: true,
  help: "Mayúsculas, dígitos, punto, guion y guion bajo (1 a 32). No se puede cambiar después de crear.",
};

const NAME: FieldDef = { name: "name", label: "Nombre", kind: "text", required: true, maxLength: 200 };

const DESCRIPTION: FieldDef = { name: "description", label: "Descripción", kind: "textarea", maxLength: 1000 };

export const RESOURCES: readonly ResourceDef[] = [
  {
    group: "catalogo",
    slug: "rubros",
    apiPath: "rubrics",
    title: "Rubros",
    singular: "rubro",
    newLabel: "Nuevo rubro",
    permission: "catalog.rubric",
    feminine: false,
    fields: [
      CODE,
      NAME,
      { name: "parent_id", label: "Rubro padre", kind: "select", optionsKey: "parent", emptyLabel: "Sin rubro padre (raíz)" },
      DESCRIPTION,
    ],
  },
  {
    group: "catalogo",
    slug: "categorias",
    apiPath: "categories",
    title: "Categorías",
    singular: "categoría",
    newLabel: "Nueva categoría",
    permission: "catalog.category",
    feminine: true,
    fields: [CODE, NAME, DESCRIPTION],
  },
  {
    group: "catalogo",
    slug: "unidades",
    apiPath: "units",
    title: "Unidades de medida",
    singular: "unidad de medida",
    newLabel: "Nueva unidad de medida",
    permission: "catalog.unit",
    feminine: true,
    fields: [
      CODE,
      NAME,
      { name: "symbol", label: "Símbolo", kind: "text", required: true, maxLength: 16, help: "Por ejemplo: kg. Único en la institución." },
      DESCRIPTION,
    ],
  },
  {
    group: "catalogo",
    slug: "marcas",
    apiPath: "brands",
    title: "Marcas",
    singular: "marca",
    newLabel: "Nueva marca",
    permission: "catalog.brand",
    feminine: true,
    fields: [CODE, NAME, DESCRIPTION],
  },
  {
    group: "catalogo",
    slug: "modelos",
    apiPath: "models",
    title: "Modelos",
    singular: "modelo",
    newLabel: "Nuevo modelo",
    permission: "catalog.model",
    feminine: false,
    fields: [
      CODE,
      NAME,
      {
        name: "brand_id",
        label: "Marca",
        kind: "select",
        required: true,
        immutable: true,
        optionsKey: "brand",
        emptyLabel: "Seleccione una marca",
        help: "No se puede cambiar después de crear.",
      },
      DESCRIPTION,
    ],
  },
  {
    group: "organizacion",
    slug: "sedes",
    apiPath: "branches",
    title: "Sedes",
    singular: "sede",
    newLabel: "Nueva sede",
    permission: "organization.branch",
    feminine: true,
    fields: [CODE, NAME],
  },
  {
    group: "organizacion",
    slug: "departamentos",
    apiPath: "departments",
    title: "Departamentos",
    singular: "departamento",
    newLabel: "Nuevo departamento",
    permission: "organization.department",
    feminine: false,
    fields: [
      CODE,
      NAME,
      { name: "parent_id", label: "Departamento padre", kind: "select", optionsKey: "parent", emptyLabel: "Sin departamento padre (raíz)" },
    ],
  },
  {
    group: "organizacion",
    slug: "ubicaciones",
    apiPath: "locations",
    title: "Ubicaciones",
    singular: "ubicación",
    newLabel: "Nueva ubicación",
    permission: "organization.location",
    feminine: true,
    fields: [
      CODE,
      NAME,
      {
        name: "branch_id",
        label: "Sede",
        kind: "select",
        required: true,
        immutable: true,
        optionsKey: "branch",
        emptyLabel: "Seleccione una sede",
        help: "No se puede cambiar después de crear.",
      },
      {
        name: "parent_id",
        label: "Ubicación padre",
        kind: "select",
        optionsKey: "parent",
        emptyLabel: "Sin ubicación padre (raíz de la sede)",
        dependsOn: "branch_id",
        help: "Solo ubicaciones de la misma sede.",
      },
      { name: "kind", label: "Tipo", kind: "text", maxLength: 50, help: "Etiqueta libre (edificio, piso, oficina…); los tipos oficiales están pendientes de definición." },
    ],
  },
  {
    group: "organizacion",
    slug: "empleados",
    apiPath: "employees",
    title: "Empleados",
    singular: "empleado",
    newLabel: "Nuevo empleado",
    permission: "organization.employee",
    feminine: false,
    fields: [
      CODE,
      { name: "first_name", label: "Nombres", kind: "text", required: true, maxLength: 100 },
      { name: "last_name", label: "Apellidos", kind: "text", required: true, maxLength: 100 },
      { name: "email", label: "Correo institucional", kind: "email", maxLength: 254 },
      { name: "external_id", label: "Referencia externa", kind: "text", maxLength: 100, immutable: true, help: "Referencia de RRHH o directorio; única en la institución. No se puede cambiar después de crear." },
    ],
  },
];

export const CATALOG_RESOURCES = RESOURCES.filter((r) => r.group === "catalogo").map((r) => r.slug);

export function findResource(group: ResourceGroup, slug: string): ResourceDef | undefined {
  return RESOURCES.find((r) => r.group === group && r.slug === slug);
}

export function basePathOf(def: ResourceDef): string {
  return `/${def.group}/${def.slug}`;
}

export function permissionsOf(def: ResourceDef, grants: ReadonlyArray<{ permission: string }>) {
  const granted = new Set(grants.map((g) => g.permission));
  return {
    read: granted.has(`${def.permission}.read`),
    create: granted.has(`${def.permission}.create`),
    update: granted.has(`${def.permission}.update`),
  };
}
