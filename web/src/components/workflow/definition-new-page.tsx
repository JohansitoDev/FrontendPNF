import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { roleOptions } from "@/components/workflow/role-options";
import { VersionEditor } from "@/components/workflow/version-editor";
import { AccessDenied, ProblemView } from "@/components/problem-view";
import { getMyPermissions } from "@/lib/api";
import { institutionPermissions } from "@/lib/workflow";
import { listAllRoles } from "@/lib/workflow-data";

/** Alta de un flujo con su versión 1 en borrador. Sin `workflow.definition.create` muestra «Acceso denegado». */
export async function DefinitionNewPage() {
  const permissions = await getMyPermissions();
  if (!(permissions.ok && institutionPermissions(permissions.data.grants).has("workflow.definition.create"))) return <AccessDenied />;
  const roles = await listAllRoles();
  return (
    <div className="max-w-5xl space-y-6">
      <p>
        <Link href="/administracion/flujos" className="inline-flex items-center gap-1 text-sm text-primary underline underline-offset-2">
          <ArrowLeft aria-hidden="true" className="size-4" />
          Volver a flujos
        </Link>
      </p>
      <h1 className="text-2xl font-semibold">Nuevo flujo de aprobación</h1>
      {roles.ok ? (
        <VersionEditor target={{ mode: "create" }} initial={null} roles={roleOptions(roles.data)} />
      ) : (
        <ProblemView problem={roles.problem} returnTo="/administracion/flujos/nuevo" />
      )}
    </div>
  );
}
