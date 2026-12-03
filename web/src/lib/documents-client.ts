"use client";

/**
 * Subida de archivos desde el navegador al BFF (`/bff/api/documents/files`, ADR 0011 y 0014).
 * Usa XMLHttpRequest porque `fetch` no informa el progreso de la subida. El cuerpo es el `File`
 * tal cual (`application/octet-stream`); el nombre viaja en `Content-Disposition: filename*`.
 * Un 401 se reintenta una sola vez (el BFF renueva la sesión y no puede reenviar el cuerpo ya
 * consumido) antes de llevar al inicio de sesión.
 */
import { bffRequest, goToLogin } from "./client-api";
import { uploadContentDisposition, uploadPath } from "./documents";
import { networkProblem, parseProblem, type Problem } from "./problem";

export type UploadResult = { ok: true; body: unknown } | { ok: false; problem: Problem };

function sendOnce(
  file: File,
  path: string,
  idempotencyKey: string,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<{ status: number; text: string } | "network" | "aborted"> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/bff/api/${path}`);
    xhr.setRequestHeader("X-SIGAP-CSRF", "1");
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("Content-Disposition", uploadContentDisposition(file.name));
    xhr.setRequestHeader("Idempotency-Key", idempotencyKey);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => resolve({ status: xhr.status, text: xhr.responseText });
    xhr.onerror = () => resolve("network");
    xhr.onabort = () => resolve("aborted");
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(file);
  });
}

export async function uploadFile(
  file: File,
  options: { fileId?: string; idempotencyKey: string; onProgress?: (fraction: number) => void; signal?: AbortSignal },
): Promise<UploadResult> {
  const path = uploadPath(options.fileId);
  const progress = options.onProgress ?? (() => undefined);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    progress(0);
    const outcome = await sendOnce(file, path, options.idempotencyKey, progress, options.signal);
    if (outcome === "aborted") return { ok: false, problem: { ...networkProblem(), title: "Subida cancelada" } };
    if (outcome === "network") return { ok: false, problem: networkProblem() };
    if (outcome.status === 401 && attempt === 0) continue;
    let parsed: unknown;
    try {
      parsed = outcome.text ? JSON.parse(outcome.text) : undefined;
    } catch {
      parsed = undefined;
    }
    if (outcome.status === 401) {
      goToLogin();
      return { ok: false, problem: parseProblem(parsed, 401) };
    }
    if (outcome.status >= 200 && outcome.status < 300) {
      progress(1);
      return { ok: true, body: parsed };
    }
    return { ok: false, problem: parseProblem(parsed, outcome.status) };
  }
  return { ok: false, problem: networkProblem() };
}

export type DownloadResult = { ok: true } | { ok: false; problem: Problem };

/**
 * Descarga una versión con `fetch` (credenciales y CSRF del BFF): ante un error la API responde
 * Problem Details y se muestra en pantalla (un 401 lleva al inicio de sesión), en lugar de
 * navegar a una página de error. Solo con una respuesta correcta se entrega el archivo con un
 * `Blob` y un enlace temporal. Decisión (ADR 0014): el archivo completo pasa por memoria del
 * navegador (hasta 100 MiB, el tope técnico); el streaming a disco con la API de sistema de
 * archivos no está disponible en todos los navegadores soportados.
 */
export async function downloadVersion(fileId: string, versionNumber: number, fileName: string): Promise<DownloadResult> {
  const result = await bffRequest("GET", `documents/files/${encodeURIComponent(fileId)}/versions/${versionNumber}/content`);
  if (!result.ok) return result;
  let blob: Blob;
  try {
    blob = await result.response.blob();
  } catch {
    return { ok: false, problem: networkProblem() };
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return { ok: true };
}
