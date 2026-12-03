/**
 * Problem Details (RFC 9457, ADR 0010): parseo defensivo y mensajes en español para la UI.
 * El texto que se muestra sale de un mapa propio por `type`/estado; el `detail` de la API (que ya
 * viene en español) solo se usa si no hay un mensaje propio y no excede un largo razonable.
 */

export interface FieldError {
  field: string;
  message: string;
  type?: string;
}

export interface Problem {
  type: string;
  title: string;
  status: number;
  detail: string;
  correlationId: string | null;
  errors: FieldError[];
}

const MAX_TEXT = 500;

const MESSAGES_BY_TYPE: Record<string, string> = {
  "/problems/unauthenticated": "Su sesión no es válida o expiró. Inicie sesión de nuevo.",
  "/problems/idempotency-key-conflict":
    "Esta solicitud ya se envió con datos distintos. Recargue la página e intente de nuevo.",
  "/problems/idempotency-key-in-progress":
    "La solicitud anterior sigue en proceso. Espere unos segundos e intente de nuevo.",
  "/problems/precondition-failed":
    "El recurso cambió mientras lo editaba. Recargue la página e intente de nuevo.",
  "/problems/precondition-required": "Falta la versión del recurso. Recargue la página.",
  "/problems/idp-unavailable": "El proveedor de identidad no está disponible. Intente de nuevo en unos segundos.",
  "/problems/user-disabled": "Su usuario está deshabilitado. Contacte al administrador.",
  "/problems/initiator-cannot-decide": "Quien inició el trámite no puede decidir sus tareas.",
  "/problems/task-not-open": "La tarea ya no está abierta: otra persona la decidió.",
  "/problems/not-assigned": "La tarea no está asignada a su rol ni a una delegación vigente.",
};

const MESSAGES_BY_STATUS: Record<number, string> = {
  400: "La solicitud no es válida.",
  401: "Su sesión no es válida o expiró. Inicie sesión de nuevo.",
  403: "No tiene permiso para realizar esta acción.",
  404: "El recurso solicitado no existe o no está disponible para usted.",
  409: "La operación entra en conflicto con el estado actual. Recargue e intente de nuevo.",
  413: "La solicitud es demasiado grande.",
  415: "Formato de solicitud no admitido.",
  422: "Revise los datos del formulario.",
  428: "Falta una condición previa de la solicitud. Recargue e intente de nuevo.",
  429: "Demasiadas solicitudes. Espere un momento.",
  502: "El servicio no respondió correctamente. Intente de nuevo más tarde.",
  503: "El servicio no está disponible. Intente de nuevo más tarde.",
  504: "El servicio tardó demasiado en responder.",
};

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.slice(0, MAX_TEXT) : fallback;
}

/** Convierte un cuerpo desconocido en `Problem`. Nunca lanza. */
export function parseProblem(body: unknown, status: number): Problem {
  const record = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const rawErrors = Array.isArray(record.errors) ? record.errors : [];
  const errors: FieldError[] = [];
  for (const item of rawErrors.slice(0, 50)) {
    if (typeof item !== "object" || item === null) continue;
    const e = item as Record<string, unknown>;
    const message = str(e.message);
    if (message) errors.push({ field: str(e.field), message, type: str(e.type) || undefined });
  }
  return {
    type: str(record.type, "about:blank"),
    title: str(record.title),
    status: typeof record.status === "number" ? record.status : status,
    detail: str(record.detail),
    correlationId: typeof record.correlation_id === "string" ? str(record.correlation_id) : null,
    errors,
  };
}

/** Mensaje legible en español para mostrar al usuario. */
export function problemMessage(problem: Problem): string {
  const byType = MESSAGES_BY_TYPE[problem.type];
  if (byType) return byType;
  const byStatus = MESSAGES_BY_STATUS[problem.status];
  // Los errores 5xx y 401 llevan texto propio; en los demás 4xx el detalle de la API (ya en
  // español, sin datos internos) es más específico que el mensaje genérico del estado.
  if (problem.status >= 500 || problem.status === 401) {
    return byStatus ?? "Ocurrió un error inesperado.";
  }
  return problem.detail || byStatus || "Ocurrió un error inesperado.";
}

/** Problema genérico cuando no hay cuerpo parseable (red caída, HTML, etc.). */
export function networkProblem(): Problem {
  return {
    type: "about:blank",
    title: "Error de red",
    status: 0,
    detail: "",
    correlationId: null,
    errors: [],
  };
}

export async function readProblem(response: Response): Promise<Problem> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }
  return parseProblem(body, response.status);
}
