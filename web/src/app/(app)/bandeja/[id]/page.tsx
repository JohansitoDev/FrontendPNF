import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ProblemView } from "@/components/problem-view";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getApi, safeCall } from "@/lib/api";
import { UUID_PATTERN } from "@/lib/ids";
import { ageLabel } from "@/lib/age";
import { formatDateTime } from "@/lib/format";
import { DECISION_LABELS, HISTORY_EVENT_LABELS, INSTANCE_STATUS_LABELS, TASK_STATUS_LABELS } from "@/lib/labels";

import { DecisionForm } from "./decision-form";

export const metadata: Metadata = { title: "Detalle de tarea" };


function contextEntries(context: Record<string, unknown>): Array<[string, string]> {
  return Object.entries(context)
    .slice(0, 30)
    .map(([key, value]) => [key, typeof value === "object" && value !== null ? JSON.stringify(value) : String(value)]);
}

export default async function TaskDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();
  const api = await getApi();
  const result = await safeCall(() =>
    api.GET("/api/v1/workflow/tasks/{task_id}", { params: { path: { task_id: id } } }),
  );
  if (!result.ok) return <ProblemView problem={result.problem} returnTo={`/bandeja/${id}`} />;
  const task = result.data;
  const entries = contextEntries(task.context);

  return (
    <div className="max-w-3xl space-y-6">
      <p>
        <Link href="/bandeja" className="inline-flex items-center gap-1 text-sm text-primary underline underline-offset-2">
          <ArrowLeft aria-hidden="true" className="size-4" />
          Volver a la bandeja
        </Link>
      </p>
      <h1 className="text-2xl font-semibold">
        {task.step.name} · {task.instance.definition_code}
      </h1>

      <Card>
        <CardHeader>
          <CardTitle>Trámite</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[12rem_1fr]">
            <dt className="font-medium">Definición</dt>
            <dd>
              {task.instance.definition_code} (versión {task.instance.version_number})
            </dd>
            <dt className="font-medium">Tipo de sujeto</dt>
            <dd>{task.instance.subject_type}</dd>
            <dt className="font-medium">Estado del trámite</dt>
            <dd>
              <Badge>{INSTANCE_STATUS_LABELS[task.instance.status] ?? task.instance.status}</Badge>
            </dd>
            <dt className="font-medium">Estado de la tarea</dt>
            <dd>{TASK_STATUS_LABELS[task.status] ?? task.status}</dd>
            <dt className="font-medium">Iniciado</dt>
            <dd>{formatDateTime(task.instance.created_at)}</dd>
            <dt className="font-medium">Tarea creada</dt>
            <dd>
              {formatDateTime(task.created_at)} <span className="text-muted-foreground">({ageLabel(task.created_at, new Date())})</span>
            </dd>
            {entries.map(([key, value]) => (
              <div key={key} className="contents">
                <dt className="font-medium">{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Historial</CardTitle>
        </CardHeader>
        <CardContent>
          {task.history.length === 0 ? (
            <p className="text-sm">Sin eventos.</p>
          ) : (
            <ol className="relative ml-2 space-y-5 border-l-2 border-border pl-6 text-sm" data-testid="historial">
              {task.history.map((event) => (
                <li key={event.id} className="relative">
                  <span
                    aria-hidden="true"
                    className="absolute -left-[2.1rem] top-0.5 size-3.5 rounded-full border-2 border-primary bg-background"
                  />
                  <p className="font-medium">{HISTORY_EVENT_LABELS[event.event] ?? event.event}</p>
                  <time dateTime={event.occurred_at} className="text-muted-foreground">
                    {formatDateTime(event.occurred_at)}
                  </time>
                </li>
              ))}
            </ol>
          )}
          {task.approvals.length > 0 ? (
            <div className="mt-4">
              <h3 className="mb-1 font-medium">Decisiones</h3>
              <ul className="space-y-3 text-sm">
                {task.approvals.map((approval) => (
                  <li key={approval.id}>
                    <span className="font-medium">{DECISION_LABELS[approval.decision] ?? approval.decision}</span>{" "}
                    <span className="text-muted-foreground">· {formatDateTime(approval.decided_at)}</span>
                    <p>Motivo: {approval.reason}</p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {task.status === "open" && task.can_decide ? (
        <DecisionForm taskId={task.id} />
      ) : task.status === "open" ? (
        <p className="text-sm" role="status">
          Puede consultar esta tarea, pero no puede decidirla.
        </p>
      ) : null}
    </div>
  );
}
