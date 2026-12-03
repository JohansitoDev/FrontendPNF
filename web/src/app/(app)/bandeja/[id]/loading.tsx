import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingRegion label="Cargando la tarea…">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-8 w-80 max-w-full" />
      <Skeleton className="h-56 w-full max-w-3xl" />
      <Skeleton className="h-40 w-full max-w-3xl" />
    </LoadingRegion>
  );
}
