import { Plus, SearchX } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ListFilters, type FilterSelect } from "@/components/admin/list-filters";
import { Pager } from "@/components/pager";
import { ProblemView } from "@/components/problem-view";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableCell, TableHead, TableRow } from "@/components/ui/table";
import { basePathOf, findResource, permissionsOf, type ResourceGroup } from "@/lib/admin-resources";
import { getRecord, listRecords, loadOptions, type AdminRecord, type ListQuery } from "@/lib/admin-data";
import { getMyPermissions } from "@/lib/api";
import { parseCursor, parseHistory, parseSearch, withQuery } from "@/lib/filters";
import { UUID_PATTERN } from "@/lib/ids";
import { ENTITY_STATUS_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;

type RawParams = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function uuidParam(value: string | string[] | undefined): string | undefined {
  const raw = one(value);
  return raw && UUID_PATTERN.test(raw) ? raw : undefined;
}

function statusParam(value: string | string[] | undefined): "active" | "inactive" | undefined {
  const raw = one(value);
  return raw === "active" || raw === "inactive" ? raw : undefined;
}

function statusBadge(status: string) {
  return <Badge variant={status === "active" ? "success" : "default"}>{ENTITY_STATUS_LABELS[status] ?? status}</Badge>;
}

const STATUS_OPTIONS = [
  { value: "", label: "Todos" },
  { value: "active", label: "Activos" },
  { value: "inactive", label: "Inactivos" },
];

/** Columnas por recurso; `lookup` resuelve nombres de referencias (marca, rubro padre). */
function columnsFor(slug: string, lookup: Map<string, string>, base: string) {
  const status = { header: "Estado", cell: (r: AdminRecord) => statusBadge(r.status) };
  const text = (key: string) => (r: AdminRecord) => (typeof r[key] === "string" && r[key] ? (r[key] as string) : "—");
  const ref = (key: string) => (r: AdminRecord) => {
    const id = r[key];
    return typeof id === "string" ? (lookup.get(id) ?? "—") : "—";
  };
  switch (slug) {
    case "rubros":
      return [
        { header: "Nombre", cell: text("name") },
        { header: "Rubro padre", cell: ref("parent_id") },
        status,
        {
          header: "Subrubros",
          cell: (r: AdminRecord) => (
            <Link href={withQuery(base, { parent_id: r.id })} className="text-primary underline underline-offset-2" aria-label={`Ver subrubros de ${r.name}`}>
              Ver subrubros
            </Link>
          ),
        },
      ];
    case "unidades":
      return [{ header: "Nombre", cell: text("name") }, { header: "Símbolo", cell: text("symbol") }, status];
    case "modelos":
      return [{ header: "Nombre", cell: text("name") }, { header: "Marca", cell: ref("brand_id") }, status];
    case "ubicaciones":
      return [{ header: "Nombre", cell: text("name") }, { header: "Tipo", cell: text("kind") }, status];
    case "empleados":
      return [
        { header: "Nombre", cell: (r: AdminRecord) => `${r.first_name} ${r.last_name}` },
        { header: "Correo institucional", cell: text("email") },
        status,
      ];
    default:
      return [{ header: "Nombre", cell: text("name") }, status];
  }
}

export function resourceTitle(group: ResourceGroup, slug: string): string {
  return findResource(group, slug)?.title ?? (group === "catalogo" ? "Catálogo" : "Organización");
}

/** Listado paginado de un recurso administrable, con búsqueda, filtros y botón «Nuevo» según permisos. */
export async function ResourceList({ group, slug, searchParams }: { group: ResourceGroup; slug: string; searchParams: RawParams }) {
  const def = findResource(group, slug);
  if (!def) notFound();
  const base = basePathOf(def);
  const search = parseSearch(searchParams.q);
  const cursor = parseCursor(searchParams.cursor);
  const history = parseHistory(searchParams.prev);
  const status = statusParam(searchParams.status);
  const parentId = slug === "rubros" ? uuidParam(searchParams.parent_id) : undefined;
  const brandId = slug === "modelos" ? uuidParam(searchParams.brand_id) : undefined;

  const query: ListQuery = {
    limit: PAGE_SIZE,
    ...(search ? { q: search } : {}),
    ...(cursor ? { cursor } : {}),
    ...(status ? { status } : {}),
    ...(parentId ? { parent_id: parentId } : {}),
    ...(brandId ? { brand_id: brandId } : {}),
  };
  const [result, permissions] = await Promise.all([listRecords(def, query), getMyPermissions()]);
  const can = permissionsOf(def, permissions.ok ? permissions.data.grants : []);

  const selects: FilterSelect[] = [{ name: "status", label: "Estado", value: status ?? "", options: STATUS_OPTIONS }];
  let lookup = new Map<string, string>();
  if (slug === "modelos") {
    const brands = await loadOptions("brands", { includeIds: brandId ? [brandId] : [] });
    selects.push({
      name: "brand_id",
      label: "Marca",
      value: brandId ?? "",
      options: [{ value: "", label: "Todas las marcas" }, ...brands.options.map((o) => ({ value: o.value, label: o.label }))],
    });
    lookup = new Map(brands.options.map((o) => [o.value, o.label]));
    if (result.ok) {
      const missing = result.data.items.map((i) => String(i.brand_id)).filter((id) => !lookup.has(id));
      if (missing.length > 0) {
        const extra = await loadOptions("brands", { includeIds: [...new Set(missing)] });
        for (const o of extra.options) lookup.set(o.value, o.label);
      }
    }
  }
  let trail: Array<{ id: string; name: string }> = [];
  if (slug === "rubros") {
    const parents = result.ok ? [...new Set(result.data.items.map((i) => i.parent_id).filter((id): id is string => typeof id === "string"))] : [];
    const names = await loadOptions("rubrics", { includeIds: parents });
    lookup = new Map(names.options.map((o) => [o.value, o.label]));
    if (parentId) trail = await ancestry(parentId);
  }

  const columns = columnsFor(slug, lookup, base);
  const headers = ["Código", ...columns.map((c) => c.header)];
  const keepQuery = { q: search, status, parent_id: parentId, brand_id: brandId };
  const newHref = parentId ? withQuery(`${base}/nuevo`, { parent_id: parentId }) : `${base}/nuevo`;
  const newLabel = parentId ? "Nuevo subrubro" : def.newLabel;
  const currentParent = trail[trail.length - 1];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{def.title}</h1>
        {can.create ? (
          <Link href={newHref} className={cn(buttonVariants())} data-testid="boton-nuevo">
            <Plus aria-hidden="true" className="size-4" />
            {newLabel}
          </Link>
        ) : null}
      </div>

      {slug === "rubros" ? (
        <nav aria-label="Ruta del rubro" data-testid="ruta-rubros">
          <ol className="flex flex-wrap items-center gap-1 text-sm">
            <li>
              {parentId ? (
                <Link href={withQuery(base, { q: search, status })} className="text-primary underline underline-offset-2">
                  Todos los rubros
                </Link>
              ) : (
                <span aria-current="page" className="font-medium">
                  Todos los rubros
                </span>
              )}
            </li>
            {trail.map((item, index) => (
              <li key={item.id} className="flex items-center gap-1">
                <span aria-hidden="true">/</span>
                {index === trail.length - 1 ? (
                  <span aria-current="page" className="font-medium">
                    Subrubros de {item.name}
                  </span>
                ) : (
                  <Link href={withQuery(base, { parent_id: item.id, status })} className="text-primary underline underline-offset-2">
                    {item.name}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </nav>
      ) : null}

      <ListFilters
        key={JSON.stringify([status, parentId, brandId])}
        basePath={base}
        initial={search ?? ""}
        title={def.title}
        selects={selects}
        preserved={{ parent_id: parentId }}
      />

      {!result.ok ? (
        <ProblemView problem={result.problem} returnTo={base} />
      ) : result.data.items.length === 0 ? (
        <div role="status" className="flex items-start gap-3 rounded-md border border-border bg-muted p-4 text-sm" data-testid="sin-resultados">
          <SearchX aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <p className="font-semibold">
              {search ? `No hay registros que coincidan con «${search}».` : status || parentId || brandId ? "No hay registros con esos filtros." : "No hay registros todavía."}
            </p>
            {search || status || parentId || brandId ? (
              <p>
                Revise los filtros o{" "}
                <Link href={parentId ? withQuery(base, { parent_id: parentId }) : base} className="text-primary underline underline-offset-2">
                  limpie la búsqueda
                </Link>
                .
              </p>
            ) : can.create ? (
              <p>Use «{newLabel}» para crear el primero.</p>
            ) : null}
            {currentParent && !search && !status ? <p>{currentParent.name} no tiene subrubros.</p> : null}
          </div>
        </div>
      ) : (
        <>
          <p role="status" className="text-sm text-muted-foreground" data-testid="contador-resultados">
            {result.data.items.length === 1 ? "1 registro en esta página" : `${result.data.items.length} registros en esta página`}
            {result.data.nextCursor ? " (hay más páginas)" : ""}
          </p>
          <Table>
            <caption className="sr-only">{def.title}</caption>
            <thead role="rowgroup">
              <TableRow>
                {headers.map((h) => (
                  <TableHead key={h}>{h}</TableHead>
                ))}
              </TableRow>
            </thead>
            <tbody role="rowgroup">
              {result.data.items.map((row) => (
                <TableRow key={row.id}>
                  <TableCell label="Código">
                    <Link href={`${base}/${row.id}`} className="text-primary underline underline-offset-2">
                      {row.code}
                    </Link>
                  </TableCell>
                  {columns.map((column) => (
                    <TableCell key={column.header} label={column.header}>
                      {column.cell(row)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </tbody>
          </Table>
          <Pager basePath={base} query={keepQuery} cursor={cursor} history={history} nextCursor={result.data.nextCursor} />
        </>
      )}
    </div>
  );
}

/** Cadena de rubros desde la raíz hasta `id` (máx. 12 niveles; un error corta la cadena). */
async function ancestry(id: string): Promise<Array<{ id: string; name: string }>> {
  const def = findResource("catalogo", "rubros");
  if (!def) return [];
  const chain: Array<{ id: string; name: string }> = [];
  let next: string | undefined = id;
  for (let depth = 0; next && depth < 12; depth += 1) {
    const found = await getRecord(def, next);
    if (!found.ok) break;
    chain.unshift({ id: found.data.record.id, name: found.data.record.name });
    next = typeof found.data.record.parent_id === "string" ? found.data.record.parent_id : undefined;
  }
  return chain;
}
