import { CheckCircle2, Clock, SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Pager } from "@/components/pager";
import { ProblemView } from "@/components/problem-view";
import { Badge } from "@/components/ui/badge";
import { Table, TableCell, TableHead, TableRow } from "@/components/ui/table";
import { getApi, getTaskSummary, safeCall } from "@/lib/api";
import { AGING_THRESHOLD_DAYS, ageLabel, isAging } from "@/lib/age";
import { hasFilters, parseCursor, parseHistory, parseInboxFilters } from "@/lib/filters";
import { formatDateTime } from "@/lib/format";
import { INSTANCE_STATUS_LABELS } from "@/lib/labels";

import { InboxFilters } from "./inbox-filters";

export const metadata: Metadata = { title: "Bandeja de aprobación" };

type SearchParams = Record<string, string | string[] | undefined>;

export default async function InboxPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const filters = parseInboxFilters(params);
  const cursor = parseCursor(params.cursor);
  const history = parseHistory(params.prev);
  const filtered = hasFilters(filters);
  const api = await getApi();
  const [result, summary] = await Promise.all([
    safeCall(() =>
      api.GET("/api/v1/workflow/tasks", {
        params: { query: { status: "open", limit: 20, ...filters, ...(cursor ? { cursor } : {}) } },
      }),
    ),
    getTaskSummary(),
  ]);
  const now = new Date();

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Bandeja de aprobación</h1>
        <p className="text-sm text-muted-foreground">
          Tareas abiertas que puede decidir, de la más antigua a la más nueva.
        </p>
      </div>
      <InboxFilters
        values={filters}
        definitions={result.ok ? [...new Set(result.data.items.map((t) => t.instance.definition_code))] : []}
        subjects={result.ok ? [...new Set(result.data.items.map((t) => t.instance.subject_type))] : []}
      />
      {!result.ok ? (
        <ProblemView problem={result.problem} returnTo="/bandeja" />
      ) : result.data.items.length === 0 ? (
        <div role="status" className="flex items-start gap-3 rounded-md border border-border bg-muted p-4 text-sm" data-testid="bandeja-vacia">
          {filtered ? (
            <SearchX aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          ) : (
            <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          )}
          <div>
            <p className="font-semibold">{filtered ? "Ninguna tarea coincide con los filtros." : "Al día: no tiene tareas abiertas."}</p>
            {filtered ? (
              <p>
                Pruebe con otro código o{" "}
                <Link href="/bandeja" className="text-primary underline underline-offset-2">
                  limpie los filtros
                </Link>
                .
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          <p role="status" className="text-sm text-muted-foreground" data-testid="contador-resultados">
            {result.data.items.length === 1 ? "1 tarea en esta página" : `${result.data.items.length} tareas en esta página`}
            {result.data.next_cursor ? " (hay más páginas)" : ""}
            {summary.ok ? ` · ${summary.data.open} abiertas en total` : ""}
          </p>
          <Table>
            <caption className="sr-only">Tareas abiertas</caption>
            <thead role="rowgroup">
              <TableRow>
                <TableHead>Trámite</TableHead>
                <TableHead>Paso</TableHead>
                <TableHead>Estado del trámite</TableHead>
                <TableHead>Creada</TableHead>
                <TableHead>
                  <span className="sr-only">Acciones</span>
                </TableHead>
              </TableRow>
            </thead>
            <tbody role="rowgroup">
              {result.data.items.map((task) => {
                // Umbral solo de presentación (docs/10, D17): no existe SLA ni tareas «vencidas».
                const aging = isAging(task.created_at, now);
                return (
                  <TableRow key={task.id}>
                    <TableCell label="Trámite">
                      <span>
                        {task.instance.definition_code} <span className="text-muted-foreground">({task.instance.subject_type})</span>
                      </span>
                    </TableCell>
                    <TableCell label="Paso">{task.step.name}</TableCell>
                    <TableCell label="Estado del trámite">
                      <Badge variant="warning">{INSTANCE_STATUS_LABELS[task.instance.status] ?? task.instance.status}</Badge>
                    </TableCell>
                    <TableCell label="Creada">
                      <span className="flex flex-col gap-1 md:items-start">
                        <span>{formatDateTime(task.created_at)}</span>
                        <span className="text-xs text-muted-foreground">{ageLabel(task.created_at, now)}</span>
                        {aging ? (
                          <Badge variant="warning" data-testid="tarea-antigua">
                            <Clock aria-hidden="true" className="size-3" />
                            Más de {AGING_THRESHOLD_DAYS} días
                          </Badge>
                        ) : null}
                      </span>
                    </TableCell>
                    <TableCell label="">
                      <Link
                        href={`/bandeja/${task.id}`}
                        className="font-medium text-primary underline underline-offset-2"
                        aria-label={`Abrir tarea ${task.step.name} de ${task.instance.definition_code}`}
                      >
                        Abrir
                      </Link>
                    </TableCell>
                  </TableRow>
                );
              })}
            </tbody>
          </Table>
          <Pager basePath="/bandeja" query={{ ...filters }} cursor={cursor} history={history} nextCursor={result.data.next_cursor} />
        </>
      )}
    </div>
  );
}
