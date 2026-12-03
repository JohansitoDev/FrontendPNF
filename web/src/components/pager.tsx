import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { pageTargets, withQuery } from "@/lib/filters";
import { cn } from "@/lib/utils";

/**
 * Paginación por cursor. La API solo ofrece «siguiente»; «Anterior» usa la pila de cursores ya
 * visitados que viaja en la URL (`prev`), sin pedir nada que la API no soporte.
 */
export function Pager({
  basePath,
  query,
  cursor,
  history,
  nextCursor,
}: {
  basePath: string;
  query: Record<string, string | undefined>;
  cursor: string | undefined;
  history: string[];
  nextCursor: string | null | undefined;
}) {
  const { previous, next } = pageTargets({ cursor, history, nextCursor });
  if (!previous && !next) return null;
  const href = (target: { cursor?: string; history: string[] }) =>
    withQuery(basePath, { ...query, cursor: target.cursor, prev: target.history.join(",") || undefined });
  return (
    <nav aria-label="Paginación" className="mt-4 flex flex-wrap gap-3">
      {previous ? (
        <Link href={href(previous)} rel="prev" className={cn(buttonVariants({ variant: "outline" }))}>
          <ChevronLeft aria-hidden="true" className="size-4" />
          Anterior
        </Link>
      ) : null}
      {cursor ? (
        <Link href={withQuery(basePath, query)} className={cn(buttonVariants({ variant: "outline" }))}>
          Primera página
        </Link>
      ) : null}
      {next ? (
        <Link href={href(next)} rel="next" className={cn(buttonVariants({ variant: "outline" }))}>
          Siguiente
          <ChevronRight aria-hidden="true" className="size-4" />
        </Link>
      ) : null}
    </nav>
  );
}
