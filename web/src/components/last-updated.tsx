"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { relativeTime } from "@/lib/age";
import { formatDateTime } from "@/lib/format";

const TICK_MS = 30_000;

/** «Actualizado hace X» con botón para volver a pedir los datos al servidor (router.refresh). */
export function LastUpdated({ generatedAt }: { generatedAt: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const generated = new Date(generatedAt);
  const [now, setNow] = useState(() => new Date(generatedAt));

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="flex items-center gap-3 text-sm text-muted-foreground">
      <span data-testid="actualizado">Actualizado {relativeTime(generated, now < generated ? generated : now)}</span>
      <Button
        variant="outline"
        className="min-h-9 px-3"
        disabled={pending}
        onClick={() => startTransition(() => router.refresh())}
      >
        <RefreshCw aria-hidden="true" className={pending ? "size-4 motion-safe:animate-spin" : "size-4"} />
        Actualizar
      </Button>
      {/* Anuncia solo cuando llegan datos nuevos (cambia con cada actualización, no con el reloj). */}
      <span role="status" aria-live="polite" className="sr-only">
        Datos actualizados a las {formatDateTime(generatedAt)}
      </span>
    </div>
  );
}
