"use client";

import { Copy } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { ProblemAlert } from "@/components/iam/problem-alert";
import { Button } from "@/components/ui/button";
import { bffRequest } from "@/lib/client-api";
import type { Problem } from "@/lib/problem";

/**
 * Crea un borrador copiando la última versión. La API admite un solo borrador por flujo: si ya hay
 * uno, responde 409 y se ofrece abrirlo.
 */
export function NewVersionButton({ definitionId, draftId }: { definitionId: string; draftId: string | null }) {
  const router = useRouter();
  const [problem, setProblem] = useState<Problem | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  async function create() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setProblem(null);
    try {
      const result = await bffRequest("POST", `workflow/definitions/${encodeURIComponent(definitionId)}/versions`);
      if (!result.ok) {
        setProblem(result.problem);
        if (result.problem.type === "/problems/draft-exists") router.refresh(); // el borrador existente aparece en la lista
        return;
      }
      const body = (await result.response.json()) as { id: string };
      router.push(`/administracion/flujos/${definitionId}/versiones/${body.id}/editar`);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const draftExists = problem?.type === "/problems/draft-exists";
  return (
    <div className="space-y-3">
      <Button onClick={() => void create()} disabled={pending} data-testid="nueva-version">
        <Copy aria-hidden="true" className="size-4" />
        {pending ? "Creando…" : "Nueva versión"}
      </Button>
      {problem ? (
        <ProblemAlert title={draftExists ? "Ya existe un borrador." : "No se pudo crear la versión."} problem={problem} testId="error-nueva-version">
          {draftExists && draftId ? (
            <p className="mt-1">
              <Link href={`/administracion/flujos/${definitionId}/versiones/${draftId}`} className="underline underline-offset-2" data-testid="ir-al-borrador">
                Ir al borrador existente
              </Link>
            </p>
          ) : null}
        </ProblemAlert>
      ) : null}
    </div>
  );
}
