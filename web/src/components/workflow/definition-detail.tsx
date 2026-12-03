import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { NewVersionButton } from "@/components/workflow/new-version-button";
import { ProblemView } from "@/components/problem-view";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableCell, TableHead, TableRow } from "@/components/ui/table";
import { getMyPermissions } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { ENTITY_STATUS_LABELS } from "@/lib/labels";
import { currentVersionId, institutionPermissions, VERSION_STATUS_LABELS } from "@/lib/workflow";
import { getDefinition } from "@/lib/workflow-data";

const BASE = "/administracion/flujos";

/** Detalle de un flujo: datos, versiones (con la vigente señalada) y creación de un borrador nuevo. */
export async function DefinitionDetail({ id }: { id: string }) {
  const [found, permissions] = await Promise.all([getDefinition(id), getMyPermissions()]);
  if (!found.ok) return <ProblemView problem={found.problem} returnTo={`${BASE}/${id}`} />;
  const definition = found.data;
  // Solo comodidad de la UI: la API exige alcance de institución y decide (puede responder 403).
  const granted = permissions.ok ? institutionPermissions(permissions.data.grants) : new Set<string>();
  const canCreate = granted.has("workflow.definition.create");
  const versions = [...definition.versions].sort((a, b) => b.number - a.number);
  const current = currentVersionId(versions);
  const draft = versions.find((v) => v.status === "draft") ?? null;

  return (
    <div className="max-w-4xl space-y-6">
      <p>
        <Link href={BASE} className="inline-flex items-center gap-1 text-sm text-primary underline underline-offset-2">
          <ArrowLeft aria-hidden="true" className="size-4" />
          Volver a flujos
        </Link>
      </p>
      <div>
        <h1 className="text-2xl font-semibold">{definition.name}</h1>
        <p className="font-mono text-sm text-muted-foreground">{definition.code}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Datos</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[12rem_1fr]">
            <dt className="font-medium">Estado</dt>
            <dd>
              <Badge variant={definition.status === "active" ? "success" : "default"}>{ENTITY_STATUS_LABELS[definition.status] ?? definition.status}</Badge>
            </dd>
            <dt className="font-medium">Descripción</dt>
            <dd>{definition.description ?? "Sin descripción"}</dd>
            <dt className="font-medium">Creado</dt>
            <dd>{formatDateTime(definition.created_at)}</dd>
            <dt className="font-medium">Actualizado</dt>
            <dd>{formatDateTime(definition.updated_at)}</dd>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Versiones</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {current === null ? (
            <Alert data-testid="sin-version-vigente">
              <p>Todavía no hay una versión publicada: el flujo no admite trámites nuevos hasta publicar un borrador.</p>
            </Alert>
          ) : null}
          <Table>
            <caption className="sr-only">Versiones de {definition.name}</caption>
            <thead role="rowgroup">
              <TableRow>
                {["Versión", "Estado", "Creada", "Publicada", "Acciones"].map((h) => (
                  <TableHead key={h}>{h}</TableHead>
                ))}
              </TableRow>
            </thead>
            <tbody role="rowgroup">
              {versions.map((v) => (
                <TableRow key={v.id} data-testid={`version-${v.number}`}>
                  <TableCell label="Versión">
                    <span className="font-mono">{v.number}</span>
                  </TableCell>
                  <TableCell label="Estado">
                    <Badge variant={v.status === "published" ? "success" : "warning"}>{VERSION_STATUS_LABELS[v.status] ?? v.status}</Badge>
                    {v.id === current ? (
                      <Badge variant="default" className="ml-2" data-testid="version-vigente">
                        Vigente
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell label="Creada">{formatDateTime(v.created_at)}</TableCell>
                  <TableCell label="Publicada">{formatDateTime(v.published_at)}</TableCell>
                  <TableCell label="Acciones">
                    <Link href={`${BASE}/${definition.id}/versiones/${v.id}`} className="text-primary underline underline-offset-2">
                      Ver<span className="sr-only"> la versión {v.number}</span>
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </tbody>
          </Table>
          {canCreate ? <NewVersionButton definitionId={definition.id} draftId={draft?.id ?? null} /> : null}
          <p className="text-xs text-muted-foreground">
            La versión vigente es la publicada de mayor número: la usan los trámites nuevos. Los trámites en curso conservan la versión con la que empezaron.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
