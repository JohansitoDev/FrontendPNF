/**
 * Documentos (fase 02, U2, ADR 0014): lógica pura del panel de adjuntos y de la política.
 * La API es la autoridad (tamaño, tipo real por firma, permisos); aquí solo se ahorra un viaje con
 * una validación previa por tamaño y extensión y se dan mensajes inmediatos.
 */
import type { Problem } from "./problem";

export const TYPE_CODES = ["pdf", "png", "jpeg", "xlsx", "docx"] as const;
export type TypeCode = (typeof TYPE_CODES)[number];

export const TYPE_LABELS: Record<TypeCode, string> = {
  pdf: "PDF",
  png: "Imagen PNG",
  jpeg: "Imagen JPEG",
  xlsx: "Hoja de cálculo (XLSX)",
  docx: "Documento de Word (DOCX)",
};

export const TYPE_EXTENSIONS: Record<TypeCode, readonly string[]> = {
  pdf: [".pdf"],
  png: [".png"],
  jpeg: [".jpg", ".jpeg"],
  xlsx: [".xlsx"],
  docx: [".docx"],
};

/** Tope técnico de la API para `max_size_bytes` (100 MiB); la política fija el límite real. */
export const HARD_MAX_SIZE_BYTES = 104_857_600;
const MIB = 1024 * 1024;

export interface DocumentPolicy {
  max_size_bytes: number;
  allowed_types: string[];
  allow_unscanned_download: boolean;
  version?: number;
}

export interface FileVersionView {
  version_number: number;
  original_name: string;
  detected_type: string;
  size_bytes: number;
  sha256: string;
  scan_status: string;
  created_at: string;
}

export interface AttachmentView {
  id: string;
  file_id: string;
  attached_version_number: number;
  created_at: string;
  detached_at: string | null;
  detach_reason: string | null;
  file: { id: string; current_version: number; versions: FileVersionView[] };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MIB) return `${(bytes / 1024).toFixed(1).replace(/\.0$/, "")} KiB`;
  return `${(bytes / MIB).toFixed(1).replace(/\.0$/, "")} MiB`;
}

/** Extensión en minúsculas con punto; `""` si no tiene (igual que la API). */
export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 && dot < name.length - 1 ? name.slice(dot).toLowerCase() : "";
}

/** Extensiones admitidas por los tipos de la política (ordenadas, sin repetir). */
export function allowedExtensions(policy: Pick<DocumentPolicy, "allowed_types">): string[] {
  const out = new Set<string>();
  for (const code of policy.allowed_types) {
    for (const ext of TYPE_EXTENSIONS[code as TypeCode] ?? []) out.add(ext);
  }
  return [...out].sort();
}

/** Valor para `accept` de `<input type="file">` (solo una ayuda; la API valida el tipo real). */
export function acceptAttribute(policy: Pick<DocumentPolicy, "allowed_types">): string {
  return allowedExtensions(policy).join(",");
}

/**
 * Validación previa de un archivo elegido contra la política. `null` si es aceptable; la API
 * vuelve a validar (tipo real por firma, tamaño y permisos).
 */
export function validateFile(file: { name: string; size: number }, policy: DocumentPolicy): string | null {
  if (file.size <= 0) return "El archivo está vacío.";
  if (file.size > policy.max_size_bytes) {
    return `El archivo pesa ${formatBytes(file.size)} y el máximo permitido es ${formatBytes(policy.max_size_bytes)}.`;
  }
  const extensions = allowedExtensions(policy);
  if (!extensions.includes(extensionOf(file.name))) {
    return `Tipo de archivo no permitido. Formatos admitidos: ${extensions.join(", ")}.`;
  }
  return null;
}

const RFC5987_EXTRA = /['()*]/g;

/** `Content-Disposition` de subida con el nombre en `filename*=UTF-8''` (RFC 8187). */
export function uploadContentDisposition(name: string): string {
  const encoded = encodeURIComponent(name).replace(RFC5987_EXTRA, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename*=UTF-8''${encoded}`;
}

export function downloadUrl(fileId: string, versionNumber: number): string {
  return `/bff/api/documents/files/${encodeURIComponent(fileId)}/versions/${versionNumber}/content`;
}

export function uploadPath(fileId?: string): string {
  return fileId ? `documents/files/${encodeURIComponent(fileId)}/versions` : "documents/files";
}

export const SCAN_LABELS: Record<string, string> = {
  unscanned: "Sin escanear",
  clean: "Sin amenazas",
  infected: "En cuarentena",
  error: "Error de escaneo",
};

// --- Formulario de la política ----------------------------------------------------------------
export interface PolicyFormValues {
  maxSizeMiB: string;
  types: string[];
  allowUnscanned: "" | "yes" | "no";
}

export type PolicyFormErrors = Partial<Record<"maxSizeMiB" | "types" | "allowUnscanned", string>>;

/** MiB con hasta 2 decimales y sin ceros finales (`10`, `0.5`, `1.25`). */
export function bytesToMebibytes(bytes: number): string {
  return (bytes / MIB).toFixed(2).replace(/\.?0+$/, "") || "0";
}

export function policyToForm(policy: DocumentPolicy | null): PolicyFormValues {
  if (!policy) return { maxSizeMiB: "", types: [], allowUnscanned: "" };
  return {
    maxSizeMiB: bytesToMebibytes(policy.max_size_bytes),
    types: [...policy.allowed_types],
    allowUnscanned: policy.allow_unscanned_download ? "yes" : "no",
  };
}

/** Convierte MiB (hasta 2 decimales) en bytes enteros; `null` si no es un número válido. */
export function mebibytesToBytes(text: string): number | null {
  const trimmed = text.trim().replace(",", ".");
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(trimmed)) return null;
  const bytes = Math.round(Number(trimmed) * MIB);
  return bytes >= 1 && bytes <= HARD_MAX_SIZE_BYTES ? bytes : null;
}

export function validatePolicyForm(values: PolicyFormValues): PolicyFormErrors {
  const errors: PolicyFormErrors = {};
  if (mebibytesToBytes(values.maxSizeMiB) === null) {
    errors.maxSizeMiB = `Indique el tamaño máximo en MiB (mayor que 0 y hasta ${HARD_MAX_SIZE_BYTES / MIB}).`;
  }
  if (values.types.length === 0) errors.types = "Seleccione al menos un tipo de archivo.";
  if (values.allowUnscanned === "") errors.allowUnscanned = "Indique si se permite descargar archivos sin escanear.";
  return errors;
}

/**
 * Cuerpo del `PUT`. Si el tamaño no se tocó (el texto coincide con el de la política vigente) se
 * conserva el valor exacto en bytes: el formulario solo muestra 2 decimales y reenviarlo cambiaría
 * la política en silencio.
 */
export function policyPayload(values: PolicyFormValues, current: DocumentPolicy | null = null): DocumentPolicy {
  const untouched = current !== null && values.maxSizeMiB.trim() === bytesToMebibytes(current.max_size_bytes);
  return {
    max_size_bytes: untouched ? current.max_size_bytes : (mebibytesToBytes(values.maxSizeMiB) ?? 0),
    allowed_types: TYPE_CODES.filter((code) => values.types.includes(code)),
    allow_unscanned_download: values.allowUnscanned === "yes",
  };
}

/** Errores 422 de la API asignados a los campos del formulario. */
export function policyFieldErrors(problem: Problem): PolicyFormErrors {
  const map: Record<string, keyof PolicyFormErrors> = {
    max_size_bytes: "maxSizeMiB",
    allowed_types: "types",
    allow_unscanned_download: "allowUnscanned",
  };
  const errors: PolicyFormErrors = {};
  for (const item of problem.errors) {
    const name = item.field.split(".")[1] ?? item.field.split(".").pop() ?? "";
    const target = map[name];
    if (target && !errors[target]) errors[target] = item.message;
  }
  return errors;
}

/** Permisos de la política a partir de los grants (la escritura exige alcance de institución). */
export function documentPermissions(grants: ReadonlyArray<{ permission: string; scope_type: string }>): {
  readPolicy: boolean;
  managePolicy: boolean;
} {
  return {
    readPolicy: grants.some((g) => g.permission === "documents.policy.read"),
    managePolicy: grants.some((g) => g.permission === "documents.policy.manage" && g.scope_type === "institution"),
  };
}

/** Clave de idempotencia por intento de subida (se conserva en los reintentos del mismo archivo). */
export function newIdempotencyKey(): string {
  return `subida-${crypto.randomUUID()}`;
}
