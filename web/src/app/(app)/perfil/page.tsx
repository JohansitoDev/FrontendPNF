import type { Metadata } from "next";

import { ProblemView } from "@/components/problem-view";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getMe, getMyPermissions } from "@/lib/api";
import { formatDateTime, initials } from "@/lib/format";
import { groupPermissions } from "@/lib/labels";

export const metadata: Metadata = { title: "Mi perfil" };

export default async function ProfilePage() {
  const [me, permissions] = await Promise.all([getMe(), getMyPermissions()]);
  if (!me.ok) return <ProblemView problem={me.problem} returnTo="/perfil" />;

  const groups = permissions.ok ? groupPermissions(permissions.data.grants) : [];
  const user = me.data;

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center gap-4">
        <div
          aria-hidden="true"
          className="flex size-16 shrink-0 items-center justify-center rounded-full bg-primary text-xl font-semibold text-primary-foreground"
        >
          {initials(user.display_name)}
        </div>
        <div>
          <h1 className="text-2xl font-semibold">Mi perfil</h1>
          <p className="text-sm text-muted-foreground">{user.display_name}</p>
        </div>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Datos de la cuenta</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[12rem_1fr]">
            <dt className="font-medium">Nombre</dt>
            <dd>{user.display_name}</dd>
            <dt className="font-medium">Correo</dt>
            <dd>{user.email ?? "—"}</dd>
            <dt className="font-medium">Estado</dt>
            <dd>
              <Badge variant={user.status === "active" ? "success" : "destructive"}>
                {user.status === "active" ? "Activo" : "Deshabilitado"}
              </Badge>
            </dd>
            <dt className="font-medium">Institución</dt>
            <dd>{user.institution ? `${user.institution.name} (${user.institution.code})` : "Sin institución asignada"}</dd>
            <dt className="font-medium">Empleado vinculado</dt>
            <dd>
              {user.employee ? `${user.employee.first_name} ${user.employee.last_name} (${user.employee.code})` : "Sin vincular"}
            </dd>
            <dt className="font-medium">Último acceso</dt>
            <dd>{formatDateTime(user.last_login_at)}</dd>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Mis permisos</CardTitle>
          <p className="text-sm text-muted-foreground">
            Los permisos provienen de los roles que le asignó un administrador. Esta lista es informativa: la
            autorización la decide siempre el servidor.
          </p>
        </CardHeader>
        <CardContent>
          {!permissions.ok ? (
            <ProblemView problem={permissions.problem} returnTo="/perfil" />
          ) : groups.length === 0 ? (
            <p className="text-sm" data-testid="sin-permisos">
              No tiene roles asignados todavía. Solicite acceso a un administrador.
            </p>
          ) : (
            <div className="space-y-5">
              {groups.map((group) => (
                <section key={group.module} aria-label={group.label}>
                  <h3 className="mb-2 font-medium">{group.label}</h3>
                  <ul className="space-y-1.5 text-sm">
                    {group.items.map((item) => (
                      <li key={`${item.code}-${item.scope}`} className="flex flex-wrap items-baseline gap-x-2">
                        <span>{item.label}</span>
                        <Badge>{item.scope}</Badge>
                        <code className="text-xs text-muted-foreground">{item.code}</code>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
