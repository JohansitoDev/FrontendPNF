/** Respuestas Problem Details generadas por el propio BFF (mismo formato que la API, ADR 0010). */

const TITLES: Record<number, string> = {
  400: "Solicitud no válida",
  401: "No autenticado",
  403: "Acceso denegado",
  404: "No encontrado",
  405: "Método no permitido",
  413: "Solicitud demasiado grande",
  502: "Respuesta no válida del servicio",
  503: "Servicio no disponible",
  504: "Tiempo de espera agotado",
};

export function bffProblem(status: number, slug: string, detail: string, extraHeaders?: HeadersInit): Response {
  return new Response(
    JSON.stringify({
      type: `/problems/${slug}`,
      title: TITLES[status] ?? "Error",
      status,
      detail,
    }),
    {
      status,
      headers: { "Content-Type": "application/problem+json", "Cache-Control": "no-store", ...extraHeaders },
    },
  );
}
