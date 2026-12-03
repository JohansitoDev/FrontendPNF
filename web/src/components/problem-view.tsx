import { redirect } from "next/navigation";

import { Alert, AlertTitle } from "@/components/ui/alert";
import { problemMessage, type Problem } from "@/lib/problem";

export function AccessDenied() {
  return (
    <section aria-labelledby="titulo-denegado" className="max-w-xl">
      <h1 id="titulo-denegado" className="mb-3 text-2xl font-semibold">
        Acceso denegado
      </h1>
      <Alert variant="destructive" role="alert">
        <AlertTitle>No tiene permiso para ver esta sección.</AlertTitle>
        <p>
          Si cree que debería tener acceso, solicite a un administrador que le asigne el rol correspondiente.
        </p>
      </Alert>
    </section>
  );
}

export function NotFoundView() {
  return (
    <section aria-labelledby="titulo-no-encontrado" className="max-w-xl">
      <h1 id="titulo-no-encontrado" className="mb-3 text-2xl font-semibold">
        No encontrado
      </h1>
      <Alert role="alert">
        <p>El recurso solicitado no existe o no está disponible para usted.</p>
      </Alert>
    </section>
  );
}

/**
 * Traduce un Problem Details de la API a la vista correspondiente: 401 vuelve al inicio de sesión,
 * 403 es «Acceso denegado», 404 es «No encontrado» y el resto se muestra como alerta en español.
 */
export function ProblemView({ problem, returnTo = "/" }: { problem: Problem; returnTo?: string }) {
  if (problem.status === 401) redirect(`/auth/login?returnTo=${encodeURIComponent(returnTo)}`);
  if (problem.status === 403) return <AccessDenied />;
  if (problem.status === 404) return <NotFoundView />;
  return (
    <Alert variant="destructive" role="alert">
      <AlertTitle>No se pudo cargar la información.</AlertTitle>
      <p>{problemMessage(problem)}</p>
      {problem.correlationId ? (
        <p className="mt-2 text-xs">Referencia de soporte: {problem.correlationId}</p>
      ) : null}
    </Alert>
  );
}
