import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { AssignRoleForm } from "@/components/iam/assign-role-form";
import { EmployeeLink } from "@/components/iam/employee-link";
import { RevokeButton } from "@/components/iam/revoke-button";
import { ProblemView } from "@/components/problem-view";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableCell, TableHead, TableRow } from "@/components/ui/table";
import { loadOptions } from "@/lib/admin-data";
import { getMe, getMyPermissions } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { assignmentState, ASSIGNMENT_STATE_LABELS, scopeText, todayInSantoDomingo, USER_STATUS_LABELS, validityText, type AssignmentState } from "@/lib/iam";
import { getEmployeeSummary, getUser, listAssignments, listRoles, scopeNames } from "@/lib/iam-data";

const BASE = "/administracion/usuarios";
const STATE_VARIANT: Record<AssignmentState, "success" | "warning" | "default" | "destructive"> = {
  current: "success",
  upcoming: "warning",
  expired: "default",
  revoked: "destructive",
};

/** Detalle de un usuario: datos, vínculo con empleado y roles asignados (vigentes y revocados). */
export async function UserDetail({ id }: { id: string }) {
  const [found, assignments, permissions, me] = await Promise.all([getUser(id), listAssignments(id), getMyPermissions(), getMe()]);
  if (!found.ok) return <ProblemView problem={found.problem} returnTo={`${BASE}/${id}`} />;
  const { user, etag } = found.data;
  const granted = new Set(permissions.ok ? permissions.data.grants.map((g) => g.permission) : []);
  const canUpdate = granted.has("identity.user.update");
  const canAssign = granted.has("identity.user_role.assign");
  const canRevoke = granted.has("identity.user_role.revoke");
  const isSelf = me.ok && me.data.id === user.id;

  const rows = assignments.ok ? assignments.data : [];
  const [names, employee] = await Promise.all([scopeNames(rows), user.employee_id ? getEmployeeSummary(user.employee_id) : Promise.resolve(null)]);
  const today = todayInSantoDomingo();

  // Selectores de asignación: solo se cargan si el actor puede asignar y no es él mismo.
  const showAssign = canAssign && !isSelf;
  const [roles, branches, departments] = showAssign
    ? await Promise.all([listRoles({ limit: 100, status: "active" }), loadOptions("branches"), loadOptions("departments")])
    : [null, null, null];

  return (
    <div className="max-w-4xl space-y-6">
      <p>
        <Link href={BASE} className="inline-flex items-center gap-1 text-sm text-primary underline underline-offset-2">
          <ArrowLeft aria-hidden="true" className="size-4" />
          Volver a usuarios
        </Link>
      </p>
      <div>
        <h1 className="text-2xl font-semibold">{user.display_name}</h1>
        <p className="text-sm text-muted-foreground">{user.email ?? "Sin correo registrado"}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Datos</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[12rem_1fr]">
            <dt className="font-medium">Estado</dt>
            <dd>
              <Badge variant={user.status === "active" ? "success" : "warning"}>{USER_STATUS_LABELS[user.status] ?? user.status}</Badge>
            </dd>
            <dt className="font-medium">Institución</dt>
            <dd>{user.institution_id ? "Asignada" : "Pendiente de asignar (sin roles todavía)"}</dd>
            <dt className="font-medium">Alta</dt>
            <dd>{formatDateTime(user.created_at)}</dd>
            <dt className="font-medium">Último acceso</dt>
            <dd>{formatDateTime(user.last_login_at)}</dd>
          </dl>
          <EmployeeLink userId={user.id} etag={etag} employee={employee} hasInstitution={Boolean(user.institution_id)} canUpdate={canUpdate} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Roles asignados</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {!assignments.ok ? (
            <ProblemView problem={assignments.problem} returnTo={`${BASE}/${id}`} />
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground" data-testid="sin-roles">
              El usuario no tiene roles asignados.
            </p>
          ) : (
            <Table>
              <caption className="sr-only">Roles asignados a {user.display_name}</caption>
              <thead role="rowgroup">
                <TableRow>
                  {["Rol", "Alcance", "Vigencia", "Estado", ...(canRevoke && !isSelf ? ["Acciones"] : [])].map((h) => (
                    <TableHead key={h}>{h}</TableHead>
                  ))}
                </TableRow>
              </thead>
              <tbody role="rowgroup">
                {rows.map((a) => {
                  const state = assignmentState(a, today);
                  return (
                    <TableRow key={a.id} data-testid={`asignacion-${a.role_code}`}>
                      <TableCell label="Rol">
                        <span className="font-mono">{a.role_code}</span>
                      </TableCell>
                      <TableCell label="Alcance">{scopeText(a.scope_type, a.scope_id, names)}</TableCell>
                      <TableCell label="Vigencia">{validityText(a.valid_from, a.valid_to)}</TableCell>
                      <TableCell label="Estado">
                        <Badge variant={STATE_VARIANT[state]}>{ASSIGNMENT_STATE_LABELS[state]}</Badge>
                        {a.revoked_at ? (
                          <p className="mt-1 text-xs text-muted-foreground">
                            Revocada el {formatDateTime(a.revoked_at)}
                            {a.revoke_reason ? `: ${a.revoke_reason}` : ""}
                          </p>
                        ) : null}
                      </TableCell>
                      {canRevoke && !isSelf ? (
                        <TableCell label="Acciones">{a.revoked_at ? "—" : <RevokeButton userId={user.id} assignmentId={a.id} roleLabel={a.role_code} />}</TableCell>
                      ) : null}
                    </TableRow>
                  );
                })}
              </tbody>
            </Table>
          )}

          {isSelf && (canAssign || canRevoke) ? (
            <Alert data-testid="aviso-propio-usuario">
              <p>No puede asignarse ni revocarse roles a sí mismo (segregación de funciones). Otro administrador debe hacerlo.</p>
            </Alert>
          ) : null}
          {showAssign && roles && branches && departments ? (
            roles.ok ? (
              <AssignRoleForm
                userId={user.id}
                roles={roles.data.items.map((r) => ({ value: r.id, label: `${r.code} · ${r.name}` }))}
                branches={branches.options}
                departments={departments.options}
                truncated={branches.truncated || departments.truncated}
              />
            ) : (
              <ProblemView problem={roles.problem} returnTo={`${BASE}/${id}`} />
            )
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
