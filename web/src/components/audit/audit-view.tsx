import { SearchX } from "lucide-react";
import Link from "next/link";

import { Pager } from "@/components/pager";
import { ProblemView } from "@/components/problem-view";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableCell, TableHead, TableRow } from "@/components/ui/table";
import { auditApiQuery, changeLines, FILTER_MAX_LENGTH, hasAuditFilters, OUTCOME_LABELS, OUTCOMES, parseAuditFiltersDetailed, type AuditFilters, type Outcome } from "@/lib/audit";
import { parseCursor, parseHistory, withQuery } from "@/lib/filters";
import { formatDateTime } from "@/lib/format";
import { listAuditEvents, type AuditEventOut } from "@/lib/iam-data";
import { cn } from "@/lib/utils";

type RawParams = Record<string, string | string[] | undefined>;

const BASE = "/auditoria";
const PAGE_SIZE = 25;
const OUTCOME_VARIANT: Record<Outcome, "success" | "warning" | "destructive"> = { success: "success", denied: "warning", failure: "destructive" };

function toQuery(filters: AuditFilters): Record<string, string | undefined> {
  return { ...filters };
}

/** Consulta de eventos de auditoría con filtros en la URL, paginación por cursor y detalle expandible. */
export async function AuditView({ searchParams }: { searchParams: RawParams }) {
  const { filters, ignored, invertedRange } = parseAuditFiltersDetailed(searchParams);
  const cursor = parseCursor(searchParams.cursor);
  const history = parseHistory(searchParams.prev);
  const result = await listAuditEvents({ limit: PAGE_SIZE, ...(cursor ? { cursor } : {}), ...auditApiQuery(filters) });
  const query = toQuery(filters);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Auditoría</h1>
      <p className="max-w-3xl text-sm text-muted-foreground">
        Eventos de la institución, los más recientes primero. Las fechas se interpretan en hora de Santo Domingo. La exportación aún no está disponible.
      </p>

      <div role="status" className="space-y-2 empty:hidden" data-testid="avisos-filtros">
        {ignored.length > 0 ? (
          <Alert>
            <p>No se aplicaron estos filtros por no ser válidos: {ignored.join(", ")}.</p>
          </Alert>
        ) : null}
        {invertedRange ? (
          <Alert variant="destructive">
            <p>La fecha «Desde» es posterior a «Hasta»: el rango de fechas no se aplicó.</p>
          </Alert>
        ) : null}
      </div>

      <form method="get" action={BASE} role="search" aria-label="Filtrar eventos de auditoría" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field id="f-resource-type" name="resource_type" label="Tipo de recurso" value={filters.resource_type} placeholder="user_role" />
        <Field id="f-resource-id" name="resource_id" label="Id del recurso" value={filters.resource_id} />
        <Field id="f-action" name="action" label="Acción" value={filters.action} placeholder="identity.role.create" />
        <div>
          <Label htmlFor="f-outcome">Resultado</Label>
          <select id="f-outcome" name="outcome" defaultValue={filters.outcome ?? ""} className="min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
            <option value="">Todos</option>
            {OUTCOMES.map((o) => (
              <option key={o} value={o}>
                {OUTCOME_LABELS[o]}
              </option>
            ))}
          </select>
        </div>
        <Field id="f-actor" name="actor_id" label="Id del actor" value={filters.actor_id} />
        <Field id="f-correlation" name="correlation_id" label="Correlación" value={filters.correlation_id} />
        <div>
          <Label htmlFor="f-desde">Desde</Label>
          <Input id="f-desde" name="desde" type="date" defaultValue={filters.desde ?? ""} max={filters.hasta} />
        </div>
        <div>
          <Label htmlFor="f-hasta">Hasta (inclusive)</Label>
          <Input id="f-hasta" name="hasta" type="date" defaultValue={filters.hasta ?? ""} min={filters.desde} />
        </div>
        <div className="flex flex-wrap items-end gap-3 sm:col-span-2 lg:col-span-4">
          <Button type="submit">Consultar</Button>
          {hasAuditFilters(filters) ? (
            <Link href={BASE} className={cn(buttonVariants({ variant: "outline" }))}>
              Limpiar filtros
            </Link>
          ) : null}
        </div>
      </form>

      {!result.ok ? (
        <ProblemView problem={result.problem} returnTo={withQuery(BASE, query)} />
      ) : result.data.items.length === 0 ? (
        <div role="status" className="flex items-start gap-3 rounded-md border border-border bg-muted p-4 text-sm" data-testid="sin-resultados">
          <SearchX aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <p className="font-semibold">{hasAuditFilters(filters) ? "No hay eventos con esos filtros." : "No hay eventos registrados."}</p>
        </div>
      ) : (
        <>
          <p role="status" className="text-sm text-muted-foreground" data-testid="contador-resultados">
            {result.data.items.length === 1 ? "1 evento en esta página" : `${result.data.items.length} eventos en esta página`}
            {result.data.nextCursor ? " (hay más páginas)" : ""}
          </p>
          <Table>
            <caption className="sr-only">Eventos de auditoría</caption>
            <thead role="rowgroup">
              <TableRow>
                {["Fecha", "Actor", "Acción", "Recurso", "Resultado", "Detalle"].map((h) => (
                  <TableHead key={h}>{h}</TableHead>
                ))}
              </TableRow>
            </thead>
            <tbody role="rowgroup">
              {result.data.items.map((event) => (
                <EventRow key={event.id} event={event} filters={filters} />
              ))}
            </tbody>
          </Table>
          <Pager basePath={BASE} query={query} cursor={cursor} history={history} nextCursor={result.data.nextCursor} />
        </>
      )}
    </div>
  );
}

function Field({ id, name, label, value, placeholder }: { id: string; name: string; label: string; value: string | undefined; placeholder?: string }) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={name} defaultValue={value ?? ""} placeholder={placeholder} autoComplete="off" spellCheck={false} maxLength={FILTER_MAX_LENGTH[name as keyof typeof FILTER_MAX_LENGTH]} />
    </div>
  );
}

function EventRow({ event, filters }: { event: AuditEventOut; filters: AuditFilters }) {
  const lines = changeLines(event.changes);
  const outcome = (OUTCOMES as readonly string[]).includes(event.outcome) ? (event.outcome as Outcome) : null;
  return (
    <TableRow data-testid="evento-auditoria">
      <TableCell label="Fecha">{formatDateTime(event.occurred_at)}</TableCell>
      <TableCell label="Actor">
        {event.actor_label}
        {event.actor_id ? (
          <p className="text-xs">
            <Link href={withQuery(BASE, { ...toQuery(filters), actor_id: event.actor_id })} className="text-primary underline underline-offset-2">
              Filtrar por este actor
            </Link>
          </p>
        ) : null}
      </TableCell>
      <TableCell label="Acción">
        <span className="font-mono text-xs">{event.action}</span>
      </TableCell>
      <TableCell label="Recurso">
        {event.resource_type}
        {event.resource_id ? <p className="break-all font-mono text-xs text-muted-foreground">{event.resource_id}</p> : null}
      </TableCell>
      <TableCell label="Resultado">
        <Badge variant={outcome ? OUTCOME_VARIANT[outcome] : "default"}>{outcome ? OUTCOME_LABELS[outcome] : event.outcome}</Badge>
      </TableCell>
      <TableCell label="Detalle">
        <details data-testid="detalle-evento">
          <summary className="cursor-pointer text-primary underline underline-offset-2">
            Ver detalle<span className="sr-only"> del evento {event.action}</span>
          </summary>
          <dl className="mt-2 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[8rem_1fr]">
            <dt className="font-medium">Motivo</dt>
            <dd>{event.reason ?? "—"}</dd>
            <dt className="font-medium">Correlación</dt>
            <dd className="break-all font-mono">{event.correlation_id ?? "—"}</dd>
            <dt className="font-medium">Origen</dt>
            <dd>{event.source}</dd>
            <dt className="font-medium">Tipo de actor</dt>
            <dd>{event.actor_type}</dd>
            <dt className="font-medium">Versión del recurso</dt>
            <dd>{event.resource_version ?? "—"}</dd>
            <dt className="font-medium">Registrado</dt>
            <dd>{formatDateTime(event.recorded_at)}</dd>
          </dl>
          {lines.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">El evento no registra cambios de campos.</p>
          ) : (
            <table className="mt-2 w-full text-xs" data-testid="cambios-evento">
              <caption className="text-left font-medium">Cambios</caption>
              <thead>
                <tr>
                  <th scope="col" className="text-left">Campo</th>
                  <th scope="col" className="text-left">Antes</th>
                  <th scope="col" className="text-left">Después</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => (
                  <tr key={line.field}>
                    <th scope="row" className="text-left font-mono font-normal align-top">{line.field}</th>
                    <td className="whitespace-pre-wrap break-all align-top">{line.before}</td>
                    <td className="whitespace-pre-wrap break-all align-top">{line.after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </details>
      </TableCell>
    </TableRow>
  );
}
