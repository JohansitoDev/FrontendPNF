import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ResourceEditor } from "@/components/admin/resource-editor";
import { AccessDenied, ProblemView } from "@/components/problem-view";
import { basePathOf, findResource, permissionsOf, type Option, type ResourceDef, type ResourceGroup } from "@/lib/admin-resources";
import { getRecord, loadOptions, type AdminRecord } from "@/lib/admin-data";
import { getMyPermissions } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { UUID_PATTERN } from "@/lib/ids";

type RawParams = Record<string, string | string[] | undefined>;

const OPTION_SOURCE = { brand: "brands", branch: "branches" } as const;

/** Carga las opciones de los `<select>` del formulario; incluye las referencias ya elegidas. */
async function optionsFor(def: ResourceDef, selected: Array<string | undefined>, branchId?: string) {
  const options: Record<string, Option[]> = {};
  const truncated: Record<string, boolean> = {};
  const ids = selected.filter((id): id is string => typeof id === "string" && id !== "");
  for (const field of def.fields) {
    if (!field.optionsKey || options[field.optionsKey]) continue;
    const source = field.optionsKey === "parent" ? def.apiPath : OPTION_SOURCE[field.optionsKey];
    // Padres de una ubicación: solo los de su sede (en el alta los carga el cliente al elegir la sede).
    const byBranch = field.optionsKey === "parent" && field.dependsOn === "branch_id";
    if (byBranch && !branchId) {
      options[field.optionsKey] = [];
      truncated[field.optionsKey] = false;
      continue;
    }
    const loaded = await loadOptions(source, { includeIds: ids, ...(byBranch && branchId ? { branchId } : {}) });
    options[field.optionsKey] = loaded.options;
    truncated[field.optionsKey] = loaded.truncated;
  }
  return { options, truncated };
}

function Back({ def }: { def: ResourceDef }) {
  return (
    <p>
      <Link href={basePathOf(def)} className="inline-flex items-center gap-1 text-sm text-primary underline underline-offset-2">
        <ArrowLeft aria-hidden="true" className="size-4" />
        Volver a {def.title.toLowerCase()}
      </Link>
    </p>
  );
}

/** Formulario de alta. Sin el permiso de creación muestra «Acceso denegado» (la API lo exige igualmente). */
export async function ResourceNewPage({ group, slug, searchParams }: { group: ResourceGroup; slug: string; searchParams: RawParams }) {
  const def = findResource(group, slug);
  if (!def) notFound();
  const permissions = await getMyPermissions();
  const can = permissionsOf(def, permissions.ok ? permissions.data.grants : []);
  if (!can.create) return <AccessDenied />;

  const raw = Array.isArray(searchParams.parent_id) ? searchParams.parent_id[0] : searchParams.parent_id;
  const parent = def.fields.some((f) => f.name === "parent_id") && raw && UUID_PATTERN.test(raw) ? raw : undefined;
  const { options, truncated } = await optionsFor(def, [parent]);
  return (
    <div className="max-w-3xl space-y-6">
      <Back def={def} />
      <h1 className="text-2xl font-semibold">{parent ? "Nuevo subrubro" : def.newLabel}</h1>
      <ResourceEditor def={def} mode="create" options={options} truncated={truncated} defaults={parent ? { parent_id: parent } : {}} canUpdate />
    </div>
  );
}

function titleOf(def: ResourceDef, record: AdminRecord): string {
  return def.slug === "empleados" ? `${record.first_name} ${record.last_name}` : record.name;
}

/** Detalle con edición (If-Match) y desactivar/reactivar según el permiso `update`. */
export async function ResourceDetailPage({
  group,
  slug,
  id,
  searchParams,
}: {
  group: ResourceGroup;
  slug: string;
  id: string;
  searchParams: RawParams;
}) {
  const def = findResource(group, slug);
  if (!def || !UUID_PATTERN.test(id)) notFound();
  const [found, permissions] = await Promise.all([getRecord(def, id), getMyPermissions()]);
  if (!found.ok) return <ProblemView problem={found.problem} returnTo={`${basePathOf(def)}/${id}`} />;
  const { record, etag } = found.data;
  const can = permissionsOf(def, permissions.ok ? permissions.data.grants : []);
  const { options, truncated } = await optionsFor(def, [
    typeof record.parent_id === "string" ? record.parent_id : undefined,
    typeof record.brand_id === "string" ? record.brand_id : undefined,
    typeof record.branch_id === "string" ? record.branch_id : undefined,
  ], typeof record.branch_id === "string" ? record.branch_id : undefined);
  const created = (Array.isArray(searchParams.creado) ? searchParams.creado[0] : searchParams.creado) === "1";

  return (
    <div className="max-w-3xl space-y-6">
      <Back def={def} />
      <div>
        <h1 className="text-2xl font-semibold">{titleOf(def, record)}</h1>
        <p className="text-sm text-muted-foreground">
          Código <span className="font-mono">{record.code}</span>
        </p>
      </div>
      <ResourceEditor
        def={def}
        mode="edit"
        record={record as AdminRecord & { id: string; status: string; version: number }}
        etag={etag}
        options={options}
        truncated={truncated}
        canUpdate={can.update}
        created={created}
      />
      <p className="text-xs text-muted-foreground">
        Creado: {formatDateTime(record.created_at)} · Última modificación: {formatDateTime(record.updated_at)} · Versión {record.version}
      </p>
    </div>
  );
}
