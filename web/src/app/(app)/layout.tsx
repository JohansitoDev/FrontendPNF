import { cookies } from "next/headers";
import Link from "next/link";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageTransition } from "@/components/page-transition";
import { ProblemView } from "@/components/problem-view";
import { Sidebar } from "@/components/sidebar";
import { ThemeToggle } from "@/components/theme-toggle";
import { getMe, getMyPermissions, getTaskSummary } from "@/lib/api";
import { isPreviewMode } from "@/lib/config";
import { buildMenu, MENU, TASK_READ_PERMISSION } from "@/lib/menu";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";
import { APP_VERSION } from "@/lib/version";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (isPreviewMode()) {
    return (
      <div className="flex min-h-screen flex-col bg-background md:flex-row">
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-10 focus:rounded-md focus:bg-background focus:px-3 focus:py-2"
        >
          Saltar al contenido
        </a>
        <aside className="max-h-[40vh] shrink-0 overflow-y-auto border-b border-border bg-muted p-4 md:sticky md:top-0 md:h-screen md:max-h-screen md:w-72 md:border-b-0 md:border-r md:p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <Link href="/" className="text-lg font-bold tracking-tight">SIGAP</Link>
            <span className="rounded-full border border-border bg-background px-2 py-1 text-xs font-medium">
              Vista previa
            </span>
          </div>
          <nav aria-label="Vistas disponibles">
            {MENU.map((section) => (
              <section key={section.label} className="mb-4">
                <h2 className="mb-1 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {section.label}
                </h2>
                <ul className="space-y-0.5">
                  {section.items.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href === "/" ? "/" : `/preview${item.href}`}
                        className="block rounded-md px-2 py-1.5 text-sm hover:bg-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                      >
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <Link href="/preview/novedades" className="block rounded-md px-2 py-1.5 text-sm hover:bg-background">
              Novedades
            </Link>
          </nav>
          <p className="mt-5 border-t border-border pt-3 text-xs text-muted-foreground">
            Datos y acciones desactivados en esta vista.
          </p>
        </aside>
        <div className="min-w-0 flex-1">
          <header className="flex items-center justify-between border-b border-border px-6 py-3 md:px-8">
            <Breadcrumbs />
            <ThemeToggle initial={parseTheme((await cookies()).get(THEME_COOKIE)?.value)} />
          </header>
          <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-7xl p-6 md:p-8">
            {children}
          </main>
        </div>
      </div>
    );
  }

  const [me, permissions] = await Promise.all([getMe(), getMyPermissions()]);
  if (!me.ok) {
    return (
      <main id="contenido" className="mx-auto max-w-xl p-8">
        <ProblemView problem={me.problem} />
      </main>
    );
  }
  // Si falla la carga de permisos el menú queda vacío (deny by default); la API decide igualmente.
  const grants = permissions.ok ? permissions.data.grants : [];
  const sections = buildMenu(grants);
  // Contador de la Bandeja: solo con `workflow.task.read`; lo calcula el servidor (mismas reglas que el listado).
  let pending: number | null = null;
  if (grants.some((g) => g.permission === TASK_READ_PERMISSION)) {
    const summary = await getTaskSummary();
    pending = summary.ok ? summary.data.open : null;
  }
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-10 focus:rounded-md focus:bg-background focus:px-3 focus:py-2"
      >
        Saltar al contenido
      </a>
      <Sidebar sections={sections} userName={me.data.display_name} version={APP_VERSION} pending={pending} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-border px-6 py-3 md:px-8">
          <Breadcrumbs />
          <ThemeToggle initial={theme} />
        </header>
        <main id="contenido" tabIndex={-1} className="flex-1 p-6 md:p-8">
          <PageTransition>{children}</PageTransition>
        </main>
      </div>
    </div>
  );
}
