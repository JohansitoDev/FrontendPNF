import { Plus, SearchX } from "lucide-react";
import Link from "next/link";

import { ListFilters, type FilterSelect } from "@/components/admin/list-filters";
import { Pager } from "@/components/pager";
import { ProblemView } from "@/components/problem-view";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableCell, TableHead, TableRow } from "@/components/ui/table";
import { getMyPermissions } from "@/lib/api";
import { parseCursor, parseHistory, parseSearch } from "@/lib/filters";
import { formatDateTime } from "@/lib/format";
import { ENTITY_STATUS_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { institutionPermissions } from "@/lib/workflow";
import { listDefinitions } from "@/lib/workflow-data";

type RawParams = Record<string, string | string[] | undefined>;

const BASE = "/administracion/flujos";
const PAGE_SIZE = 20;

/** Listado de definiciones de workflow (flujos de aprobación) con búsqueda y estado. */
export async function DefinitionsList({ searchParams }: { searchParams: RawParams }) {
  const search = parseSearch(searchParams.q);
  const cursor = parseCursor(searchParams.cursor);
  const history = parseHistory(searchParams.prev);
  const raw = Array.isArray(searchParams.status) ? searchParams.status[0] : searchParams.status;
  const status = raw === "active" || raw === "inactive" ? raw : undefined;

  const [result, permissions] = await Promise.all([
    listDefinitions({ limit: PAGE_SIZE, ...(search ? { q: search } : {}), ...(cursor ? { cursor } : {}), ...(status ? { status } : {}) }),
    getMyPermissions(),
  ]);
  // Solo comodidad de la UI: la API exige alcance de institución y decide (puede responder 403).
  const canCreate = permissions.ok && institutionPermissions(permissions.data.grants).has("workflow.definition.create");
  const selects: FilterSelect[] = [
    {
      name: "status",
      label: "Estado",
      value: status ?? "",
      options: [
        { value: "", label: "Todos" },
        { value: "active", label: "Activos" },
        { value: "inactive", label: "Inactivos" },
      ],
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Flujos de aprobación</h1>
        {canCreate ? (
          <Link href={`${BASE}/nuevo`} className={cn(buttonVariants())} data-testid="boton-nuevo">
            <Plus aria-hidden="true" className="size-4" />
            Nuevo flujo
          </Link>
        ) : null}
      </div>
      <p className="max-w-3xl text-sm text-muted-foreground">
        Un flujo define los pasos de aprobación de un trámite. Cada cambio se hace en un borrador; al publicarlo la versión queda congelada y los trámites en curso conservan la versión con la que empezaron.
      </p>
      <ListFilters key={String(status)} basePath={BASE} initial={search ?? ""} title="Flujos de aprobación" selects={selects} />
      {!result.ok ? (
        <ProblemView problem={result.problem} returnTo={BASE} />
      ) : result.data.items.length === 0 ? (
        <div role="status" className="flex items-start gap-3 rounded-md border border-border bg-muted p-4 text-sm" data-testid="sin-resultados">
          <SearchX aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <p className="font-semibold">{search || status ? "No hay flujos con esos filtros." : "No hay flujos de aprobación todavía."}</p>
        </div>
      ) : (
        <>
          <p role="status" className="text-sm text-muted-foreground" data-testid="contador-resultados">
            {result.data.items.length === 1 ? "1 flujo en esta página" : `${result.data.items.length} flujos en esta página`}
            {result.data.nextCursor ? " (hay más páginas)" : ""}
          </p>
          <Table>
            <caption className="sr-only">Flujos de aprobación</caption>
            <thead role="rowgroup">
              <TableRow>
                {["Código", "Nombre", "Estado", "Actualizado"].map((h) => (
                  <TableHead key={h}>{h}</TableHead>
                ))}
              </TableRow>
            </thead>
            <tbody role="rowgroup">
              {result.data.items.map((definition) => (
                <TableRow key={definition.id} data-testid={`flujo-${definition.code}`}>
                  <TableCell label="Código">
                    <Link href={`${BASE}/${definition.id}`} className="font-mono text-primary underline underline-offset-2">
                      {definition.code}
                    </Link>
                  </TableCell>
                  <TableCell label="Nombre">
                    {definition.name}
                    {definition.description ? <p className="text-xs text-muted-foreground">{definition.description}</p> : null}
                  </TableCell>
                  <TableCell label="Estado">
                    <Badge variant={definition.status === "active" ? "success" : "default"}>{ENTITY_STATUS_LABELS[definition.status] ?? definition.status}</Badge>
                  </TableCell>
                  <TableCell label="Actualizado">{formatDateTime(definition.updated_at)}</TableCell>
                </TableRow>
              ))}
            </tbody>
          </Table>
          <Pager basePath={BASE} query={{ q: search, status }} cursor={cursor} history={history} nextCursor={result.data.nextCursor} />
        </>
      )}
    </div>
  );
}
