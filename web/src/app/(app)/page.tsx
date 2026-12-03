import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, BellRing, CheckCircle2 } from "lucide-react";

import { Alert, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CountUp } from "@/components/count-up";
import { LastUpdated } from "@/components/last-updated";
import { NavIcon } from "@/components/nav-icon";
import { ProblemView } from "@/components/problem-view";
import { getMe, getMyPermissions, getTaskSummary } from "@/lib/api";
import { isPreviewMode } from "@/lib/config";
import { firstName, greeting } from "@/lib/format";
import { buildMenu, MENU, QUICK_ACCESS_EXCLUDED, TASK_READ_PERMISSION } from "@/lib/menu";

export const metadata: Metadata = { title: "Inicio" };

export default async function HomePage() {
  if (isPreviewMode()) {
    return (
      <div className="max-w-5xl space-y-6">
        <header className="space-y-2">
          <p className="text-sm font-semibold uppercase tracking-wide text-primary">SIGAP · Vista previa</p>
          <h1 className="text-3xl font-semibold">Panel de gestión</h1>
          <p className="max-w-2xl text-muted-foreground">
            La interfaz está disponible para revisión visual. Los datos, la autenticación y las acciones requieren
            conectar los servicios del entorno.
          </p>
        </header>

        <Alert role="status">
          <div>
            <AlertTitle>Modo de vista previa</AlertTitle>
            <p>La API y el inicio de sesión están desactivados porque no hay configuración del BFF.</p>
          </div>
        </Alert>

        <section aria-labelledby="preview-modules" className="space-y-4">
          <h2 id="preview-modules" className="text-lg font-semibold">
            Explorar vistas
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {MENU.filter((section) => section.label !== "Cuenta").map((section) => (
              <Card key={section.label}>
                <CardHeader>
                  <CardTitle>{section.label}</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2 text-sm">
                    {section.items.map((item) => (
                      <li key={item.href}>
                        <Link
                          href={`/preview${item.href}`}
                          className="text-primary underline underline-offset-2 hover:no-underline"
                        >
                          {item.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ))}
            <Card>
              <CardHeader>
                <CardTitle>Cuenta</CardTitle>
              </CardHeader>
              <CardContent>
                <Link href="/preview/novedades" className="text-primary underline underline-offset-2 hover:no-underline">
                  Novedades
                </Link>
              </CardContent>
            </Card>
          </div>
        </section>
      </div>
    );
  }

  const [me, permissions] = await Promise.all([getMe(), getMyPermissions()]);
  if (!me.ok) return <ProblemView problem={me.problem} returnTo="/" />;
  const grants = permissions.ok ? permissions.data.grants : [];
  const canReadTasks = grants.some((g) => g.permission === TASK_READ_PERMISSION);
  const summary = canReadTasks ? await getTaskSummary() : null;
  const now = new Date();
  // Accesos rápidos: el mismo menú (por permisos), sin «Inicio».
  const links = buildMenu(grants)
    .filter((section) => !QUICK_ACCESS_EXCLUDED.has(section.label))
    .flatMap((section) => section.links.filter((link) => link.href !== "/").map((link) => ({ ...link, section: section.label })));

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            {greeting(now)}, {firstName(me.data.display_name)}
          </h1>
          <p className="text-sm text-muted-foreground">Resumen de lo que requiere su atención.</p>
        </div>
        <LastUpdated generatedAt={now.toISOString()} />
      </div>

      {summary === null ? null : !summary.ok ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>No se pudo consultar las tareas pendientes.</AlertTitle>
          <p>Intente actualizar en unos segundos.</p>
        </Alert>
      ) : summary.data.open > 0 ? (
        <section
          aria-labelledby="pendientes-titulo"
          aria-live="polite"
          data-testid="tarjeta-pendientes"
          className="flex flex-wrap items-center justify-between gap-4 rounded-lg border-2 border-danger-border bg-critical p-6 text-critical-foreground"
        >
          <div className="flex items-center gap-4">
            <BellRing aria-hidden="true" className="size-9 shrink-0" />
            <div>
              <h2 id="pendientes-titulo" className="text-lg font-semibold">
                Tareas pendientes
              </h2>
              <p className="text-sm">
                {summary.data.open === 1 ? "Requiere su decisión" : "Requieren su decisión"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-6">
            <p className="text-5xl font-bold leading-none">
              <CountUp value={summary.data.open} testId="cifra-pendientes" />
            </p>
            <Link
              href="/bandeja"
              className="inline-flex min-h-10 items-center gap-2 rounded-md bg-background px-4 py-2 text-sm font-semibold text-danger-soft-foreground hover:opacity-90"
            >
              <AlertTriangle aria-hidden="true" className="size-4" />
              Revisar
              <span className="sr-only"> tareas pendientes</span>
            </Link>
          </div>
        </section>
      ) : (
        <section
          aria-labelledby="pendientes-titulo"
          aria-live="polite"
          data-testid="tarjeta-pendientes"
          className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-success-border bg-success-soft p-6 text-success-soft-foreground"
        >
          <div className="flex items-center gap-4">
            <CheckCircle2 aria-hidden="true" className="size-9 shrink-0" />
            <div>
              <h2 id="pendientes-titulo" className="text-lg font-semibold">
                Al día
              </h2>
              <p className="text-sm">No tiene tareas pendientes.</p>
            </div>
          </div>
          <Link href="/bandeja" className="text-sm font-semibold underline underline-offset-2">
            Ver la bandeja
          </Link>
        </section>
      )}

      <section aria-labelledby="accesos-titulo">
        <h2 id="accesos-titulo" className="mb-3 text-lg font-semibold">
          Accesos rápidos
        </h2>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {links.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className="flex min-h-16 items-center gap-3 rounded-lg border border-border bg-background p-4 transition-colors hover:bg-muted"
              >
                <NavIcon name={link.icon} className="size-5 shrink-0 text-primary" />
                <span>
                  <span className="block font-medium">{link.label}</span>
                  <span className="block text-xs text-muted-foreground">{link.section}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
