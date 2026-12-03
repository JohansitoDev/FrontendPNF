"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { withQuery } from "@/lib/filters";

const DEBOUNCE_MS = 300;

export interface FilterSelect {
  name: string;
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
}

/**
 * Búsqueda y filtros de los listados: tras 300 ms sin teclear actualiza `?q=` (sin apilar historial);
 * los `<select>` aplican al cambiar. El botón «Buscar» y Enter aplican al instante, y sin JavaScript el
 * formulario GET sigue funcionando. `preserved` conserva filtros fijos de la URL (p. ej. `parent_id`).
 */
export function ListFilters({
  basePath,
  initial,
  title,
  selects = [],
  preserved = {},
}: {
  basePath: string;
  initial: string;
  title: string;
  selects?: FilterSelect[];
  preserved?: Record<string, string | undefined>;
}) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [chosen, setChosen] = useState<Record<string, string>>(() => Object.fromEntries(selects.map((s) => [s.name, s.value])));
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function apply(next: string, selected: Record<string, string>) {
    if (timer.current) clearTimeout(timer.current);
    const q = next.trim().slice(0, 100);
    const params: Record<string, string | undefined> = { ...preserved, q: q || undefined };
    for (const [name, selectedValue] of Object.entries(selected)) params[name] = selectedValue || undefined;
    startTransition(() => router.replace(withQuery(basePath, params)));
  }

  return (
    <form
      method="get"
      action={basePath}
      role="search"
      aria-label={`Buscar en ${title.toLowerCase()}`}
      aria-busy={pending}
      className="flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        apply(value, chosen);
      }}
    >
      {Object.entries(preserved).map(([name, preservedValue]) =>
        preservedValue ? <input key={name} type="hidden" name={name} value={preservedValue} /> : null,
      )}
      <div className="min-w-56 max-w-xl flex-1">
        <Label htmlFor={`buscar-${basePath}`}>Buscar</Label>
        <Input
          id={`buscar-${basePath}`}
          name="q"
          type="search"
          value={value}
          maxLength={100}
          placeholder="Código o nombre"
          autoComplete="off"
          onChange={(event) => {
            const next = event.target.value;
            setValue(next);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => apply(next, chosen), DEBOUNCE_MS);
          }}
        />
      </div>
      {selects.map((select) => (
        <div key={select.name} className="min-w-40">
          <Label htmlFor={`filtro-${select.name}`}>{select.label}</Label>
          <select
            id={`filtro-${select.name}`}
            name={select.name}
            value={chosen[select.name] ?? ""}
            className="min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            onChange={(event) => {
              const next = { ...chosen, [select.name]: event.target.value };
              setChosen(next);
              apply(value, next);
            }}
          >
            {select.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      ))}
      <Button type="submit">
        <Search aria-hidden="true" className="size-4" />
        Buscar
      </Button>
    </form>
  );
}
