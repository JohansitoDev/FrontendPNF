"use client";

import { LogOut, Menu, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { NavIcon } from "@/components/nav-icon";
import { Button } from "@/components/ui/button";
import { TASKS_CHANGED_EVENT } from "@/lib/events";
import { isActive, type MenuSection } from "@/lib/menu";
import { cn } from "@/lib/utils";


const PENDING_HREF = "/bandeja";

function usePendingCount(initial: number | null): number | null {
  const pathname = usePathname();
  const [count, setCount] = useState(initial);
  const first = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/bff/api/workflow/tasks/summary", { cache: "no-store" });
      if (!response.ok) return;
      const body = (await response.json()) as { open?: unknown };
      if (typeof body.open === "number") setCount(body.open);
    } catch {
      // Sin red: se conserva el último valor conocido.
    }
  }, []);

  useEffect(() => {
    if (initial === null) return;
    // El primer valor ya llegó renderizado por el servidor.
    if (first.current) {
      first.current = false;
      return;
    }
    void refresh();
  }, [pathname, initial, refresh]);

  useEffect(() => {
    if (initial === null) return;
    const onChanged = () => void refresh();
    window.addEventListener(TASKS_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(TASKS_CHANGED_EVENT, onChanged);
  }, [initial, refresh]);

  return initial === null ? null : count;
}

export function Sidebar({
  sections,
  userName,
  version,
  pending,
}: {
  sections: MenuSection[];
  userName: string;
  version: string;
  /** Tareas abiertas calculadas por el servidor; `null` si el usuario no tiene `workflow.task.read`. */
  pending: number | null;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const count = usePendingCount(pending);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const measured = useRef(false);

  // Foco: al abrir el menú móvil pasa al primer enlace; Escape lo cierra y devuelve el foco al botón.
  useEffect(() => {
    if (!open) return;
    asideRef.current?.querySelector<HTMLElement>("nav a")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // Indicador de página activa: se mueve con una transición de 150 ms (informa, no decora). Se escribe
  // directamente en el DOM para no re-renderizar; la primera medición no se anima.
  useLayoutEffect(() => {
    const nav = navRef.current;
    const indicator = indicatorRef.current;
    if (!nav || !indicator) return;
    const place = () => {
      const active = nav.querySelector<HTMLElement>("a[aria-current='page']");
      if (!active || active.offsetHeight === 0) {
        indicator.style.opacity = "0";
        return;
      }
      if (!measured.current) indicator.style.transition = "none";
      indicator.style.height = `${active.offsetHeight}px`;
      indicator.style.transform = `translateY(${active.offsetTop}px)`;
      indicator.style.opacity = "1";
      if (!measured.current) {
        void indicator.offsetHeight; // fuerza el reflujo antes de reactivar la transición
        indicator.style.transition = "";
        measured.current = true;
      }
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [pathname, open, sections]);

  return (
    <>
      <div className="flex items-center justify-between border-b border-border bg-muted px-4 py-3 md:hidden">
        <span className="text-lg font-bold">SIGAP</span>
        <Button
          ref={buttonRef}
          variant="outline"
          aria-expanded={open}
          aria-controls="menu-principal"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X aria-hidden="true" className="size-4" /> : <Menu aria-hidden="true" className="size-4" />}
          Menú
        </Button>
      </div>

      <aside
        ref={asideRef}
        id="menu-principal"
        className={cn(
          "border-b border-border bg-muted md:block md:w-64 md:shrink-0 md:border-b-0 md:border-r",
          open ? "block" : "hidden",
        )}
      >
        {/* El contenedor interior queda fijo a la altura de la ventana; el aside se estira con la página. */}
        <div className="flex flex-col md:sticky md:top-0 md:h-screen md:overflow-y-auto">
          <div className="hidden p-4 md:block">
            <p className="text-lg font-bold">SIGAP</p>
            <p className="text-sm text-muted-foreground">{userName}</p>
          </div>
          <p className="px-4 pt-3 text-sm text-muted-foreground md:hidden">{userName}</p>
          <nav ref={navRef} aria-label="Navegación principal" className="relative flex-1 px-2 pb-4 pt-2">
            <span
              ref={indicatorRef}
              aria-hidden="true"
              data-testid="nav-indicator"
              className="absolute left-0 top-0 w-1 rounded-r bg-primary opacity-0 transition-transform duration-150 ease-out"
            />
            {sections.map((section) => (
              <div key={section.label} className="mb-3">
                <h2 className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {section.label}
                </h2>
                <ul>
                  {section.links.map((link) => {
                    const active = isActive(link.href, pathname);
                    return (
                      <li key={link.href}>
                        <Link
                          href={link.href}
                          aria-current={active ? "page" : undefined}
                          onClick={() => setOpen(false)}
                          className={cn(
                            "flex min-h-10 items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors hover:bg-background",
                            active && "bg-background font-semibold",
                          )}
                        >
                          <NavIcon name={link.icon} />
                          <span className="flex-1">{link.label}</span>
                          {link.href === PENDING_HREF && count !== null && count > 0 ? (
                            <span
                              data-testid="contador-pendientes"
                              className="min-w-6 rounded-full bg-critical px-2 py-0.5 text-center text-xs font-bold text-critical-foreground"
                            >
                              {count}
                              <span className="sr-only"> pendientes</span>
                            </span>
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>
          <div className="space-y-3 p-4">
            <Link
              href="/novedades"
              aria-current={isActive("/novedades", pathname) ? "page" : undefined}
              className="flex items-center gap-2 text-sm text-muted-foreground underline-offset-2 hover:underline"
            >
              <Sparkles aria-hidden="true" className="size-4" />
              <span>
                Novedades <span data-testid="version">v{version}</span>
              </span>
            </Link>
            <form action="/auth/logout" method="post">
              <Button type="submit" variant="outline" className="w-full">
                <LogOut aria-hidden="true" className="size-4" />
                Cerrar sesión
              </Button>
            </form>
          </div>
        </div>
      </aside>
    </>
  );
}
