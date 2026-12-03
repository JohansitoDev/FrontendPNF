"use client";

import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** Error de una vista dentro de la aplicación: conserva el menú y la sesión; ofrece reintentar. */
export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <section aria-labelledby="titulo-error" className="max-w-xl space-y-4">
      <h1 id="titulo-error" className="text-2xl font-semibold">
        No se pudo completar la solicitud
      </h1>
      <Alert variant="destructive" role="alert">
        <AlertTitle>El servicio no está disponible en este momento.</AlertTitle>
        <p>Su sesión se conserva; intente de nuevo en unos segundos.</p>
      </Alert>
      <Button variant="outline" onClick={reset}>
        Reintentar
      </Button>
    </section>
  );
}
