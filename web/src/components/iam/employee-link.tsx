"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { ProblemAlert, SELECT_CLASS } from "@/components/iam/problem-alert";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { bffRequest } from "@/lib/client-api";
import { etagForVersion } from "@/lib/forms";
import { employeeOptionLabel, toEmployeeSummary, type EmployeeSummary } from "@/lib/iam";
import type { Problem } from "@/lib/problem";

interface Props {
  userId: string;
  etag: string;
  employee: EmployeeSummary | null;
  /** El usuario tiene institución (la API rechaza vincular a uno sin ella). */
  hasInstitution: boolean;
  canUpdate: boolean;
}

const DEBOUNCE_MS = 300;

/** Vínculo usuario ↔ empleado: selector de empleados activos con búsqueda y desvinculación con confirmación. */
export function EmployeeLink({ userId, etag, employee, hasInstitution, canUpdate }: Props) {
  const router = useRouter();
  const [current, setCurrent] = useState(employee);
  const [currentEtag, setCurrentEtag] = useState(etag);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<EmployeeSummary[]>([]);
  const [selected, setSelected] = useState("");
  const [searching, setSearching] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    if (!canUpdate || current) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearching(true);
      const params = new URLSearchParams({ status: "active", limit: "20" });
      if (query.trim()) params.set("q", query.trim().slice(0, 100));
      void bffRequest("GET", `employees?${params}`, { signal: controller.signal }).then(async (result) => {
        setSearching(false);
        if (!result.ok) return;
        const page = (await result.response.json()) as { items: Array<{ id: string; code: string; first_name: string; last_name: string }> };
        setOptions(page.items.map(toEmployeeSummary));
      });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, canUpdate, current]);

  async function send(target: EmployeeSummary | null) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setProblem(null);
    setNotice(null);
    try {
      const result = await bffRequest("POST", `users/${encodeURIComponent(userId)}/employee-link`, { body: { employee_id: target?.id ?? null }, ifMatch: currentEtag });
      if (!result.ok) {
        setProblem(result.problem);
        return;
      }
      const user = (await result.response.json()) as { version?: number };
      setCurrentEtag(result.response.headers.get("etag") ?? etagForVersion(user.version ?? 0));
      if (target) {
        setCurrent(target);
        setNotice("Empleado vinculado.");
      } else {
        setCurrent(null);
        setNotice("Empleado desvinculado.");
      }
      setSelected("");
      router.refresh();
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  /** Tras un 412: vuelve a leer el usuario y su empleado vigente (no solo el ETag) y descarta lo local. */
  async function reload() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      const result = await bffRequest("GET", `users/${encodeURIComponent(userId)}`);
      if (!result.ok) {
        setProblem(result.problem);
        return;
      }
      const user = (await result.response.json()) as { employee_id: string | null };
      let fresh: EmployeeSummary | null = null;
      if (user.employee_id) {
        const found = await bffRequest("GET", `employees/${encodeURIComponent(user.employee_id)}`);
        if (!found.ok) {
          setProblem(found.problem);
          return;
        }
        fresh = toEmployeeSummary((await found.response.json()) as { id: string; code: string; first_name: string; last_name: string });
      }
      const etagNow = result.response.headers.get("etag");
      if (etagNow) setCurrentEtag(etagNow);
      setCurrent(fresh);
      setSelected("");
      setProblem(null);
      setNotice("Se cargó la versión vigente del usuario.");
      router.refresh();
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  function link() {
    const option = options.find((o) => o.id === selected);
    if (!option) {
      setError("Seleccione un empleado.");
      return;
    }
    setError(null);
    void send(option);
  }

  const stale = problem?.type === "/problems/precondition-failed";

  return (
    <section aria-labelledby="titulo-empleado" className="space-y-3" data-testid="vinculo-empleado">
      <h2 id="titulo-empleado" className="text-lg font-semibold">
        Empleado vinculado
      </h2>
      <div aria-live="polite" role="status" className="empty:hidden">
        {notice ? (
          <Alert variant="success" data-testid="aviso-exito">
            <AlertTitle>{notice}</AlertTitle>
          </Alert>
        ) : null}
      </div>
      {current ? (
        <p data-testid="empleado-actual">
          <span className="font-mono">{current.code}</span> · {current.name}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground" data-testid="sin-empleado">
          Sin empleado vinculado.
        </p>
      )}
      {canUpdate && !current && !hasInstitution ? (
        <p className="text-sm text-muted-foreground">Asigne primero un rol: el usuario necesita una institución para vincularse con un empleado.</p>
      ) : null}
      {canUpdate && !current && hasInstitution ? (
        <div className="max-w-xl space-y-3">
          <div>
            <Label htmlFor="buscar-empleado">Buscar empleado activo</Label>
            <Input id="buscar-empleado" type="search" value={query} maxLength={100} placeholder="Código o nombre" autoComplete="off" onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="empleado-vinculo">Empleado</Label>
            <select
              id="empleado-vinculo"
              className={SELECT_CLASS}
              value={selected}
              disabled={pending}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "empleado-vinculo-error" : undefined}
              onChange={(e) => {
                setSelected(e.target.value);
                setError(null);
              }}
            >
              <option value="">{searching ? "Buscando…" : options.length === 0 ? "Sin resultados" : "Seleccione un empleado"}</option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {employeeOptionLabel(o)}
                </option>
              ))}
            </select>
            {error ? (
              <p id="empleado-vinculo-error" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
          </div>
          <Button onClick={link} disabled={pending}>
            {pending ? "Vinculando…" : "Vincular empleado"}
          </Button>
        </div>
      ) : null}
      {canUpdate && current ? (
        <Button variant="outline" onClick={() => setConfirming(true)} disabled={pending}>
          Desvincular empleado
        </Button>
      ) : null}
      {problem ? (
        <ProblemAlert title="No se pudo actualizar el vínculo." problem={problem}>
          {stale ? (
            <Button variant="outline" className="mt-2" onClick={() => void reload()}>
              Cargar la versión vigente
            </Button>
          ) : null}
        </ProblemAlert>
      ) : null}
      <ConfirmDialog
        open={confirming}
        title="¿Desvincular al empleado?"
        confirmLabel="Desvincular"
        onConfirm={() => {
          setConfirming(false);
          void send(null);
        }}
        onCancel={() => setConfirming(false)}
      >
        <p>El usuario deja de estar asociado al empleado {current?.name}. El cambio queda auditado.</p>
      </ConfirmDialog>
    </section>
  );
}
