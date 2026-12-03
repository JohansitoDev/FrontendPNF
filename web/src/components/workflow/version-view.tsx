import { ArrowLeft, Pencil } from "lucide-react";
import Link from "next/link";

import { PublishButton } from "@/components/workflow/publish-button";
import { ProblemView } from "@/components/problem-view";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableCell, TableHead, TableRow } from "@/components/ui/table";
import { getMyPermissions } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { buildJourney, conditionText, currentVersionId, formFromApi, institutionPermissions, OUTCOME_LABELS, publishWarnings, TRANSITION_DECISION_LABELS, VERSION_STATUS_LABELS } from "@/lib/workflow";
import { getDefinition, getVersion, listAllRoles, roleLabel } from "@/lib/workflow-data";
import { cn } from "@/lib/utils";

const BASE = "/administracion/flujos";

/** Una versión: pasos con su rol, transiciones y el recorrido en una lista ordenada (sin diagramas). */
export async function VersionView({ definitionId, versionId, searchParams }: { definitionId: string; versionId: string; searchParams: Record<string, string | string[] | undefined> }) {
  const here = `${BASE}/${definitionId}/versiones/${versionId}`;
  const [found, definition, permissions, roles] = await Promise.all([getVersion(definitionId, versionId), getDefinition(definitionId), getMyPermissions(), listAllRoles()]);
  if (!found.ok) return <ProblemView problem={found.problem} returnTo={here} />;
  const { version } = found.data;
  // Solo comodidad de la UI: la API exige alcance de institución y decide (puede responder 403).
  const granted = permissions.ok ? institutionPermissions(permissions.data.grants) : new Set<string>();
  const canUpdate = granted.has("workflow.definition.update");
  const canPublish = granted.has("workflow.definition.publish");
  const roleNames = new Map(roles.ok ? roles.data.map((r) => [r.id, roleLabel(r)] as const) : []);
  const versions = definition.ok ? definition.data.versions : [];
  const isCurrent = currentVersionId(versions) === version.id;
  const flag = (name: string) => (Array.isArray(searchParams[name]) ? searchParams[name]?.[0] : searchParams[name]) === "1";
  const steps = [...version.steps].sort((a, b) => a.position - b.position);
  const stepName = new Map(steps.map((s) => [s.code, s.name]));
  const journey = buildJourney(steps, version.transitions, roleNames);
  const warnings = version.status === "draft" ? publishWarnings(formFromApi(steps, version.transitions.map((t) => ({ ...t, to_step: t.to_step ?? null, outcome: t.outcome ?? null, condition: t.condition ?? null })))) : [];
  const isDraft = version.status === "draft";

  return (
    <div className="max-w-5xl space-y-6">
      <p>
        <Link href={`${BASE}/${definitionId}`} className="inline-flex items-center gap-1 text-sm text-primary underline underline-offset-2">
          <ArrowLeft aria-hidden="true" className="size-4" />
          Volver al flujo
        </Link>
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            {definition.ok ? `${definition.data.name} · ` : ""}Versión {version.number}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {definition.ok ? <span className="font-mono">{definition.data.code}</span> : null}
            <Badge variant={isDraft ? "warning" : "success"}>{VERSION_STATUS_LABELS[version.status] ?? version.status}</Badge>
            {isCurrent ? <Badge variant="default">Vigente</Badge> : null}
            <span>Creada: {formatDateTime(version.created_at)}</span>
            {version.published_at ? <span>Publicada: {formatDateTime(version.published_at)}</span> : null}
          </p>
        </div>
        {isDraft && (canUpdate || canPublish) ? (
          <div className="flex flex-wrap items-center gap-3">
            {canUpdate ? (
              <Link href={`${here}/editar`} className={cn(buttonVariants({ variant: "outline" }))} data-testid="editar-borrador">
                <Pencil aria-hidden="true" className="size-4" />
                Editar borrador
              </Link>
            ) : null}
            {canPublish ? <PublishButton definitionId={definitionId} versionId={version.id} versionNumber={version.number} /> : null}
          </div>
        ) : null}
      </div>

      {flag("creado") ? (
        <div role="status">
          <Alert variant="success" data-testid="aviso-exito">
            <AlertTitle>Flujo creado con la versión 1 en borrador. Publíquela cuando esté lista.</AlertTitle>
          </Alert>
        </div>
      ) : null}
      {flag("publicada") ? (
        <div role="status">
          <Alert variant="success" data-testid="aviso-publicada">
            <AlertTitle>Versión publicada. Quedó congelada; los trámites en curso conservan su versión.</AlertTitle>
          </Alert>
        </div>
      ) : null}
      {!isDraft ? (
        <Alert data-testid="version-congelada">
          <p>Esta versión está publicada y es inmutable. Para cambiarla cree una versión nueva desde el detalle del flujo.</p>
        </Alert>
      ) : null}
      {!roles.ok ? (
        <Alert data-testid="roles-no-disponibles">
          <p>No tiene permiso para consultar los roles, por eso no se muestra el rol de cada paso.</p>
        </Alert>
      ) : null}
      {warnings.length > 0 ? (
        <Alert data-testid="avisos-publicacion">
          <AlertTitle>Antes de publicar</AlertTitle>
          <ul className="list-disc pl-5">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Recorrido</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="space-y-4" data-testid="recorrido">
            {journey.map((step) => (
              <li key={step.code} data-testid={`recorrido-${step.code}`}>
                <p className="font-medium">
                  {step.order}. {step.name} <span className="font-mono text-xs text-muted-foreground">{step.code}</span>
                  {step.isInitial ? <Badge className="ml-2">Inicial</Badge> : null}
                  {!step.reachable ? <Badge variant="warning" className="ml-2">No se alcanza desde el paso inicial</Badge> : null}
                </p>
                <p className="text-sm text-muted-foreground">Decide: {step.roleLabel}</p>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
                  {step.outgoing.length === 0 ? <li>Sin transiciones.</li> : null}
                  {step.outgoing.map((o, i) => (
                    <li key={`${o.decision}-${i}`}>
                      <strong>{o.decisionLabel}</strong> → {o.target}
                      {o.condition !== "Sin condición" ? <span className="text-muted-foreground"> (si {o.condition})</span> : <span className="text-muted-foreground"> (sin condición)</span>}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Pasos</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <caption className="sr-only">Pasos de la versión {version.number}</caption>
            <thead role="rowgroup">
              <TableRow>
                {["Orden", "Código", "Nombre", "Inicial", "Rol que decide"].map((h) => (
                  <TableHead key={h}>{h}</TableHead>
                ))}
              </TableRow>
            </thead>
            <tbody role="rowgroup">
              {steps.map((s, i) => (
                <TableRow key={s.id} data-testid={`paso-${s.code}`}>
                  <TableCell label="Orden">{i + 1}</TableCell>
                  <TableCell label="Código">
                    <span className="font-mono">{s.code}</span>
                  </TableCell>
                  <TableCell label="Nombre">{s.name}</TableCell>
                  <TableCell label="Inicial">{s.is_initial ? "Sí" : "No"}</TableCell>
                  <TableCell label="Rol que decide">{roleNames.get(s.assignee_role_id) ?? "Rol no disponible"}</TableCell>
                </TableRow>
              ))}
            </tbody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Transiciones</CardTitle>
        </CardHeader>
        <CardContent>
          {version.transitions.length === 0 ? (
            <p className="text-sm text-muted-foreground">La versión no tiene transiciones.</p>
          ) : (
            <Table>
              <caption className="sr-only">Transiciones de la versión {version.number}</caption>
              <thead role="rowgroup">
                <TableRow>
                  {["Desde", "Decisión", "Destino", "Condición", "Prioridad"].map((h) => (
                    <TableHead key={h}>{h}</TableHead>
                  ))}
                </TableRow>
              </thead>
              <tbody role="rowgroup">
                {version.transitions.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell label="Desde">{stepName.get(t.from_step) ?? t.from_step}</TableCell>
                    <TableCell label="Decisión">{TRANSITION_DECISION_LABELS[t.decision] ?? t.decision}</TableCell>
                    <TableCell label="Destino">{t.to_step ? `Paso: ${stepName.get(t.to_step) ?? t.to_step}` : `Resultado: ${OUTCOME_LABELS[t.outcome ?? ""] ?? t.outcome ?? "—"}`}</TableCell>
                    <TableCell label="Condición">{conditionText(t.condition as { field: string; op: string; value: unknown } | null)}</TableCell>
                    <TableCell label="Prioridad">{t.priority}</TableCell>
                  </TableRow>
                ))}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
