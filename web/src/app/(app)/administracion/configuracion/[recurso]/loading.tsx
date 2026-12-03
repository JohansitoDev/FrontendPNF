import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingRegion label="Cargando configuración…">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-16 w-full max-w-3xl" />
      <div className="space-y-2">
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-11 w-full" />
        ))}
      </div>
    </LoadingRegion>
  );
}
