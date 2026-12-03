"use client";

import { Filter, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseInboxFilters, withQuery, type InboxFilters as Filters } from "@/lib/filters";

/**
 * Filtros de la Bandeja (`definition_code` y `subject_type`, los de la allowlist de la API). Viven en
 * la URL: compartibles y con «Atrás» del navegador. Sin JavaScript el formulario GET sigue funcionando.
 * Las sugerencias salen de las tareas visibles en la página actual.
 */
export function InboxFilters({
  values,
  definitions,
  subjects,
}: {
  values: Filters;
  definitions: string[];
  subjects: string[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const active = Boolean(values.definition_code || values.subject_type);

  function go(next: Filters) {
    startTransition(() => router.push(withQuery("/bandeja", { ...next })));
  }

  return (
    <form
      method="get"
      action="/bandeja"
      role="search"
      aria-label="Filtrar tareas"
      aria-busy={pending}
      className="flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        go(
          parseInboxFilters({
            definition_code: String(data.get("definition_code") ?? ""),
            subject_type: String(data.get("subject_type") ?? ""),
          }),
        );
      }}
    >
      <div className="min-w-48 flex-1 sm:max-w-60">
        <Label htmlFor="filtro-definicion">Definición (código)</Label>
        <Input
          id="filtro-definicion"
          name="definition_code"
          list="sugerencias-definicion"
          defaultValue={values.definition_code ?? ""}
          key={`d-${values.definition_code ?? ""}`}
          maxLength={32}
          placeholder="Ej.: E2E-COMPRA"
          autoComplete="off"
        />
        <datalist id="sugerencias-definicion">
          {definitions.map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
      </div>
      <div className="min-w-48 flex-1 sm:max-w-60">
        <Label htmlFor="filtro-tipo">Tipo de trámite</Label>
        <Input
          id="filtro-tipo"
          name="subject_type"
          list="sugerencias-tipo"
          defaultValue={values.subject_type ?? ""}
          key={`t-${values.subject_type ?? ""}`}
          maxLength={64}
          placeholder="Ej.: requisicion"
          autoComplete="off"
        />
        <datalist id="sugerencias-tipo">
          {subjects.map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
      </div>
      <Button type="submit" disabled={pending}>
        <Filter aria-hidden="true" className="size-4" />
        Filtrar
      </Button>
      <Button type="button" variant="outline" disabled={!active || pending} onClick={() => go({})}>
        <X aria-hidden="true" className="size-4" />
        Limpiar
      </Button>
    </form>
  );
}
