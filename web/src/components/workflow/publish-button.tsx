"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { ProblemAlert } from "@/components/iam/problem-alert";
import { Button } from "@/components/ui/button";
import { bffRequest } from "@/lib/client-api";
import type { Problem } from "@/lib/problem";
import { nextPublishKey, type PublishKey } from "@/lib/workflow";

/**
 * Publica un borrador tras confirmar. La `Idempotency-Key` se genera al abrir el diálogo y se
 * reutiliza en los reintentos de esa misma confirmación (la API repite la respuesta original).
 */
export function PublishButton({ definitionId, versionId, versionNumber }: { definitionId: string; versionId: string; versionNumber: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const key = useRef<PublishKey | null>(null);

  function openDialog() {
    key.current = nextPublishKey(key.current, versionId, () => crypto.randomUUID(), true);
    setProblem(null);
    setOpen(true);
  }

  async function confirm() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setProblem(null);
    key.current = nextPublishKey(key.current, versionId, () => crypto.randomUUID());
    try {
      const result = await bffRequest("POST", `workflow/definitions/${encodeURIComponent(definitionId)}/publish`, {
        body: { version_id: versionId },
        idempotencyKey: key.current.key,
      });
      if (!result.ok) {
        setProblem(result.problem);
        return;
      }
      setOpen(false);
      router.push(`/administracion/flujos/${definitionId}/versiones/${versionId}?publicada=1`);
      router.refresh();
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <>
      <Button onClick={openDialog} data-testid="publicar">
        Publicar
      </Button>
      <ConfirmDialog
        open={open}
        title={`¿Publicar la versión ${versionNumber}?`}
        confirmLabel={pending ? "Publicando…" : "Publicar versión"}
        onConfirm={() => void confirm()}
        onCancel={() => {
          if (!pending) setOpen(false);
        }}
      >
        <p>La versión queda congelada: sus pasos y transiciones ya no se podrán modificar. Para cambiarlos habrá que crear una versión nueva.</p>
        <p>Los trámites que ya están en curso conservan la versión con la que empezaron; los trámites nuevos usarán esta versión.</p>
        {problem ? <ProblemAlert title="No se pudo publicar la versión." problem={problem} testId="error-publicar" /> : null}
      </ConfirmDialog>
    </>
  );
}
