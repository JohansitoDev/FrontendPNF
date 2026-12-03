import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { RoleCreateForm } from "@/components/iam/role-create-form";
import { AccessDenied, ProblemView } from "@/components/problem-view";
import { getMyPermissions } from "@/lib/api";
import { listPermissionCatalog } from "@/lib/iam-data";
import { groupPermissionCodes } from "@/lib/labels";

/** Alta de un rol: sin `identity.role.create` muestra «Acceso denegado» (la API lo exige igualmente). */
export async function RoleNewPage() {
  const permissions = await getMyPermissions();
  if (!(permissions.ok && permissions.data.grants.some((g) => g.permission === "identity.role.create"))) return <AccessDenied />;
  const catalog = await listPermissionCatalog();
  if (!catalog.ok) return <ProblemView problem={catalog.problem} returnTo="/administracion/roles/nuevo" />;
  const descriptions = Object.fromEntries(catalog.data.map((p) => [p.code, p.description]));
  const groups = groupPermissionCodes(
    catalog.data.map((p) => p.code),
    descriptions,
  );
  return (
    <div className="max-w-3xl space-y-6">
      <p>
        <Link href="/administracion/roles" className="inline-flex items-center gap-1 text-sm text-primary underline underline-offset-2">
          <ArrowLeft aria-hidden="true" className="size-4" />
          Volver a roles
        </Link>
      </p>
      <h1 className="text-2xl font-semibold">Nuevo rol</h1>
      <RoleCreateForm groups={groups} />
    </div>
  );
}
