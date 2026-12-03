import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { roleOptions } from "@/components/workflow/role-options";
import { VersionEditor } from "@/components/workflow/version-editor";
import { AccessDenied, ProblemView } from "@/components/problem-view";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { getMyPermissions } from "@/lib/api";
import { institutionPermissions } from "@/lib/workflow";
import { getVersion, listAllRoles } from "@/lib/workflow-data";

/** Edición del contenido de un borrador (`PUT` con `If-Match`). Una versión publicada es inmutable. */
export async function VersionEditPage({ definitionId, versionId }: { definitionId: string; versionId: string }) {
  const base = `/administracion/flujos/${definitionId}`;
  const here = `${base}/versiones/${versionId}/editar`;
  const permissions = await getMyPermissions();
  if (!(permissions.ok && institutionPermissions(permissions.data.grants).has("workflow.definition.update"))) return <AccessDenied />;
  const [found, roles] = await Promise.all([getVersion(definitionId, versionId), listAllRoles()]);
  if (!found.ok) return <ProblemView problem={found.problem} returnTo={here} />;
  if (!roles.ok) return <ProblemView problem={roles.problem} returnTo={here} />;
  const { version, etag } = found.data;
  return (
    <div className="max-w-5xl space-y-6">
      <p>
        <Link href={`${base}/versiones/${versionId}`} className="inline-flex items-center gap-1 text-sm text-primary underline underline-offset-2">
          <ArrowLeft aria-hidden="true" className="size-4" />
          Volver a la versión
        </Link>
      </p>
      <h1 className="text-2xl font-semibold">Editar borrador de la versión {version.number}</h1>
      {version.status !== "draft" ? (
        <Alert data-testid="version-publicada">
          <AlertTitle>La versión {version.number} está publicada y no se puede editar.</AlertTitle>
          <p>
            Cree una versión nueva desde el <Link href={base} className="text-primary underline underline-offset-2">detalle del flujo</Link> para hacer cambios.
          </p>
        </Alert>
      ) : (
        <VersionEditor
          target={{ mode: "edit", definitionId, versionId, etag }}
          initial={{
            steps: [...version.steps].sort((a, b) => a.position - b.position).map((s) => ({ code: s.code, name: s.name, is_initial: s.is_initial, assignee_role_id: s.assignee_role_id })),
            transitions: version.transitions.map((t) => ({ from_step: t.from_step, decision: t.decision, to_step: t.to_step ?? null, outcome: t.outcome ?? null, condition: t.condition ?? null })),
          }}
          roles={roleOptions(roles.data)}
        />
      )}
    </div>
  );
}
