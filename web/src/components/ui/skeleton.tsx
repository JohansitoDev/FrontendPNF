import * as React from "react";

import { cn } from "@/lib/utils";

/** Bloque de carga. El pulso es decorativo y solo existe sin `prefers-reduced-motion: reduce`. */
export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" className={cn("rounded-md bg-muted motion-safe:animate-pulse", className)} {...props} />;
}

/** Contenedor accesible de un esqueleto: anuncia «Cargando…» una vez. */
export function LoadingRegion({ label = "Cargando…", children }: { label?: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-busy="true" className="space-y-4">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
