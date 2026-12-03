"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { ProblemAlert } from "@/components/iam/problem-alert";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { bffRequest } from "@/lib/client-api";
import {
  acceptAttribute,
  formatBytes,
  newIdempotencyKey,
  SCAN_LABELS,
  TYPE_LABELS,
  validateFile,
  type AttachmentView,
  type DocumentPolicy,
  type TypeCode,
} from "@/lib/documents";
import { downloadVersion, uploadFile } from "@/lib/documents-client";
import { formatDateTime } from "@/lib/format";
import { problemMessage, type Problem } from "@/lib/problem";

const MAX_REASON = 500;

type PolicyState = { kind: "loading" } | { kind: "ready"; policy: DocumentPolicy } | { kind: "missing" } | { kind: "error"; problem: Problem };

/**
 * Panel reutilizable de adjuntos de un recurso (`ownerType` + `ownerId`). Lista los adjuntos
 * vigentes, sube con progreso (validación previa de tamaño y extensión contra la política), descarga
 * y retira con motivo. La API decide todo: permisos del recurso, tipo real, tamaño y escaneo.
 */
export function AttachmentsPanel({ ownerType, ownerId, canAttach }: { ownerType: string; ownerId: string; canAttach: boolean }) {
  const [items, setItems] = useState<AttachmentView[] | null>(null);
  const [listProblem, setListProblem] = useState<Problem | null>(null);
  const [policy, setPolicy] = useState<PolicyState>({ kind: "loading" });
  const [fileError, setFileError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploadingName, setUploadingName] = useState("");
  const [actionProblem, setActionProblem] = useState<Problem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [orphan, setOrphan] = useState<{ fileId: string; name: string } | null>(null);
  const [detaching, setDetaching] = useState<AttachmentView | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [detachProblem, setDetachProblem] = useState<Problem | null>(null);
  const [pending, setPending] = useState(false);
  const [downloadProblem, setDownloadProblem] = useState<Problem | null>(null);
  const [downloading, setDownloading] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const busy = useRef(false);
  const inputId = useId();
  const reasonId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const wasUploading = useRef(false);

  const fetchItems = useCallback(async (): Promise<{ items: AttachmentView[] } | { problem: Problem }> => {
    const query = `owner_type=${encodeURIComponent(ownerType)}&owner_id=${encodeURIComponent(ownerId)}&limit=100`;
    const result = await bffRequest("GET", `attachments?${query}`);
    if (!result.ok) return { problem: result.problem };
    return { items: ((await result.response.json()) as { items: AttachmentView[] }).items };
  }, [ownerType, ownerId]);

  function apply(result: { items: AttachmentView[] } | { problem: Problem }) {
    if ("problem" in result) {
      setListProblem(result.problem);
      setItems(null);
    } else {
      setListProblem(null);
      setItems(result.items);
    }
  }

  async function load() {
    apply(await fetchItems());
  }

  useEffect(() => {
    let active = true;
    void fetchItems().then((result) => {
      if (active) apply(result);
    });
    return () => {
      active = false;
    };
  }, [fetchItems]);

  useEffect(() => {
    if (!canAttach) return;
    let active = true;
    void (async () => {
      const result = await bffRequest("GET", "documents/policy");
      if (!active) return;
      if (result.ok) setPolicy({ kind: "ready", policy: (await result.response.json()) as DocumentPolicy });
      else if (result.problem.type === "/problems/document-policy-not-configured") setPolicy({ kind: "missing" });
      else setPolicy({ kind: "error", problem: result.problem });
    })();
    return () => {
      active = false;
    };
  }, [canAttach]);

  async function download(fileId: string, version: number, name: string) {
    if (downloading) return;
    setDownloading(true);
    setDownloadProblem(null);
    try {
      const result = await downloadVersion(fileId, version, name);
      if (!result.ok) setDownloadProblem(result.problem);
    } finally {
      setDownloading(false);
    }
  }

  async function attachFile(fileId: string, name: string): Promise<boolean> {
    const result = await bffRequest("POST", "attachments", { body: { owner_type: ownerType, owner_id: ownerId, file_id: fileId } });
    if (!result.ok) {
      setActionProblem(result.problem);
      setOrphan({ fileId, name });
      return false;
    }
    setOrphan(null);
    setNotice(`Se adjuntó «${name}».`);
    await load();
    return true;
  }

  async function onPick(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    setNotice(null);
    setActionProblem(null);
    setFileError(null);
    setOrphan(null);
    if (!file || policy.kind !== "ready" || busy.current) return;
    const invalid = validateFile(file, policy.policy);
    if (invalid) {
      setFileError(invalid);
      input.value = "";
      input.focus();
      return;
    }
    busy.current = true;
    abort.current = new AbortController();
    setUploadingName(file.name);
    setProgress(0);
    try {
      const result = await uploadFile(file, { idempotencyKey: newIdempotencyKey(), onProgress: setProgress, signal: abort.current.signal });
      if (!result.ok) {
        setActionProblem(result.problem);
        return;
      }
      await attachFile((result.body as { id: string }).id, file.name);
    } finally {
      busy.current = false;
      abort.current = null;
      setProgress(null);
      input.value = "";
    }
  }

  function closeDetach() {
    setDetaching(null);
    setReason("");
    setReasonError(null);
    setDetachProblem(null);
  }

  async function confirmDetach() {
    if (!detaching || pending) return;
    const text = reason.trim();
    if (!text) {
      setReasonError("El motivo es obligatorio.");
      document.getElementById(reasonId)?.focus();
      return;
    }
    setPending(true);
    setDetachProblem(null);
    try {
      const result = await bffRequest("POST", `attachments/${encodeURIComponent(detaching.id)}/detach`, { body: { reason: text } });
      if (!result.ok) {
        setDetachProblem(result.problem);
        return;
      }
      const name = detaching.file.versions.at(-1)?.original_name ?? "el archivo";
      closeDetach();
      setNotice(`Se retiró «${name}». El adjunto queda en el historial con su motivo.`);
      await load();
      inputRef.current?.focus();
    } finally {
      setPending(false);
    }
  }

  const uploading = progress !== null;

  useEffect(() => {
    // Al terminar la subida (con éxito, error o cancelación) el foco vuelve al selector de archivo.
    if (wasUploading.current && !uploading) inputRef.current?.focus();
    wasUploading.current = uploading;
  }, [uploading]);
  const percent = Math.round((progress ?? 0) * 100);
  const policyReady = policy.kind === "ready";

  return (
    <section aria-labelledby={`${inputId}-titulo`} className="space-y-4" data-testid="panel-adjuntos">
      <h2 id={`${inputId}-titulo`} className="text-lg font-semibold">
        Adjuntos
      </h2>
      <div aria-live="polite" role="status" className="empty:hidden">
        {notice ? (
          <Alert variant="success" data-testid="aviso-adjunto">
            <AlertTitle>{notice}</AlertTitle>
          </Alert>
        ) : null}
      </div>
      {listProblem ? <ProblemAlert title="No se pudieron cargar los adjuntos." problem={listProblem} testId="error-adjuntos" /> : null}
      {items === null && !listProblem ? <p className="text-sm text-muted-foreground">Cargando adjuntos…</p> : null}
      {items !== null && items.length === 0 ? <p className="text-sm text-muted-foreground">Este recurso no tiene adjuntos.</p> : null}
      {items !== null && items.length > 0 ? (
        <ul className="divide-y rounded-md border" aria-label="Archivos adjuntos">
          {items.map((item) => {
            // RG-014: el adjunto está vinculado a una versión concreta; las posteriores se listan aparte.
            const linked = item.file.versions.find((v) => v.version_number === item.attached_version_number);
            if (!linked) return null;
            const later = item.file.versions.filter((v) => v.version_number > item.attached_version_number);
            return (
              <li key={item.id} className="space-y-1 p-3" data-testid="adjunto">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words font-medium">{linked.original_name}</p>
                    <p className="text-xs text-muted-foreground">
                      {TYPE_LABELS[linked.detected_type as TypeCode] ?? linked.detected_type} · {formatBytes(linked.size_bytes)} · versión vinculada {linked.version_number} · {SCAN_LABELS[linked.scan_status] ?? linked.scan_status} · {formatDateTime(linked.created_at)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      disabled={downloading}
                      onClick={() => void download(item.file.id, linked.version_number, linked.original_name)}
                      aria-label={`Descargar ${linked.original_name}`}
                    >
                      Descargar
                    </Button>
                    {canAttach ? (
                      <Button variant="outline" onClick={() => setDetaching(item)} aria-label={`Retirar ${linked.original_name}`}>
                        Retirar
                      </Button>
                    ) : null}
                  </div>
                </div>
                {later.length > 0 ? (
                  <details className="text-xs" data-testid="versiones-posteriores">
                    <summary className="cursor-pointer">Versiones posteriores ({later.length})</summary>
                    <p className="mt-1 text-muted-foreground">
                      Este adjunto sigue vinculado a la versión {item.attached_version_number}. Las versiones posteriores existen en el archivo pero no están vinculadas a este recurso.
                    </p>
                    <ul className="mt-1 space-y-1">
                      {later.map((v) => (
                        <li key={v.version_number} className="flex flex-wrap items-center gap-2">
                          <span>
                            Versión {v.version_number}: {v.original_name} ({formatBytes(v.size_bytes)})
                          </span>
                          <Button
                            variant="outline"
                            disabled={downloading}
                            onClick={() => void download(item.file.id, v.version_number, v.original_name)}
                            aria-label={`Descargar la versión ${v.version_number} de ${v.original_name}`}
                          >
                            Descargar
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {canAttach ? (
        <div className="space-y-2">
          <Label htmlFor={inputId}>Agregar archivo</Label>
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            disabled={!policyReady || uploading}
            accept={policy.kind === "ready" ? acceptAttribute(policy.policy) : undefined}
            aria-describedby={`${inputId}-ayuda${fileError ? ` ${inputId}-error` : ""}`}
            aria-invalid={fileError ? true : undefined}
            onChange={(event) => void onPick(event)}
            className="block w-full max-w-xl text-sm file:mr-3 file:min-h-10 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-2 file:text-sm disabled:opacity-60"
            data-testid="archivo"
          />
          <p id={`${inputId}-ayuda`} className="text-xs text-muted-foreground">
            {policy.kind === "ready"
              ? `Máximo ${formatBytes(policy.policy.max_size_bytes)}. Formatos: ${acceptAttribute(policy.policy)}. La API verifica el contenido real del archivo.`
              : policy.kind === "missing"
                ? "La institución aún no configuró la política de documentos: no se pueden subir archivos."
                : policy.kind === "error"
                  ? problemMessage(policy.problem)
                  : "Cargando la política de documentos…"}
          </p>
          {fileError ? (
            <p id={`${inputId}-error`} role="alert" className="text-sm text-destructive" data-testid="error-archivo">
              {fileError}
            </p>
          ) : null}
          {uploading ? (
            <div className="space-y-1" data-testid="progreso-subida">
              <label htmlFor={`${inputId}-progreso`} className="text-sm">
                Subiendo «{uploadingName}»: {percent} %
              </label>
              <progress id={`${inputId}-progreso`} className="block h-2 w-full max-w-xl" value={percent} max={100} />
              <Button variant="outline" onClick={() => abort.current?.abort()} aria-label={`Cancelar subida de ${uploadingName}`}>
                Cancelar subida
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {actionProblem ? <ProblemAlert title="No se pudo completar la acción." problem={actionProblem} testId="error-accion-adjunto" /> : null}
      {downloadProblem ? <ProblemAlert title="No se pudo descargar el archivo." problem={downloadProblem} testId="error-descarga-adjunto" /> : null}
      {orphan ? (
        <Button
          variant="outline"
          onClick={() => {
            setActionProblem(null);
            void attachFile(orphan.fileId, orphan.name);
          }}
        >
          Reintentar adjuntar «{orphan.name}»
        </Button>
      ) : null}

      <ConfirmDialog
        open={detaching !== null}
        title="¿Retirar este adjunto?"
        confirmLabel={pending ? "Retirando…" : "Retirar adjunto"}
        onConfirm={() => void confirmDetach()}
        onCancel={closeDetach}
      >
        <p>El adjunto no se borra: queda en el historial con el motivo y el cambio se audita.</p>
        <div>
          <Label htmlFor={reasonId}>Motivo (obligatorio)</Label>
          <Textarea
            id={reasonId}
            value={reason}
            maxLength={MAX_REASON}
            aria-required="true"
            aria-invalid={reasonError ? true : undefined}
            aria-describedby={reasonError ? `${reasonId}-error` : undefined}
            onChange={(e) => {
              setReason(e.target.value);
              setReasonError(null);
            }}
          />
          {reasonError ? (
            <p id={`${reasonId}-error`} className="text-sm text-destructive">
              {reasonError}
            </p>
          ) : null}
        </div>
        {detachProblem ? <ProblemAlert title="No se pudo retirar el adjunto." problem={detachProblem} testId="error-retirar-adjunto" /> : null}
      </ConfirmDialog>
    </section>
  );
}
