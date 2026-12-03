"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { ProblemAlert } from "@/components/iam/problem-alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { bffRequest, fieldErrorMap } from "@/lib/client-api";
import { buildRolePayload, MAX_ROLE_PERMISSIONS, validateRole, type RoleErrors } from "@/lib/iam";
import type { RolePermissionGroup } from "@/lib/labels";
import type { Problem } from "@/lib/problem";

const FIELD_IDS = { code: "rol-codigo", name: "rol-nombre", description: "rol-descripcion", permissions: "permisos-grupo" } as const;

/** Alta de un rol con selector de permisos agrupados por módulo (casillas nativas y «seleccionar todo» por módulo). */
export function RoleCreateForm({ groups }: { groups: RolePermissionGroup[] }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<RoleErrors>({});
  const [problem, setProblem] = useState<Problem | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [focusRequest, setFocusRequest] = useState<{ id: string; n: number } | null>(null);

  // El foco se mueve cuando los campos ya no están deshabilitados (tras la petición).
  useEffect(() => {
    if (focusRequest && !pending) document.getElementById(focusRequest.id)?.focus();
  }, [focusRequest, pending]);

  function toggle(codes: string[], on: boolean) {
    setSelected((previous) => {
      const next = new Set(previous);
      for (const c of codes) {
        if (on) next.add(c);
        else next.delete(c);
      }
      return next;
    });
    setErrors((previous) => ({ ...previous, permissions: undefined }));
  }

  function focusFirst(found: RoleErrors) {
    const first = (["code", "name", "description", "permissions"] as const).find((k) => found[k]);
    if (first) setFocusRequest((previous) => ({ id: FIELD_IDS[first], n: (previous?.n ?? 0) + 1 }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setProblem(null);
    const form = { code, name, description, permissions: [...selected] };
    const found = validateRole(form);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      focusFirst(found);
      return;
    }
    busy.current = true;
    setPending(true);
    try {
      const result = await bffRequest("POST", "roles", { body: buildRolePayload(form) });
      if (!result.ok) {
        const server = fieldErrorMap(result.problem, ["code", "name", "description", "permissions"]) as RoleErrors;
        if (result.problem.type === "/problems/duplicate-code") server.code = "Ya existe un rol con ese código.";
        if (result.problem.type === "/problems/unknown-permission") server.permissions = "Algún permiso ya no existe en el catálogo. Recargue la página.";
        setErrors(server);
        if (Object.keys(server).length > 0) focusFirst(server);
        if (result.problem.status !== 422 || Object.keys(server).length === 0) setProblem(result.problem);
        return;
      }
      router.push(`/administracion/roles?q=${encodeURIComponent(code.trim().toUpperCase())}&creado=1`);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Datos del rol</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={(e) => void submit(e)} noValidate aria-busy={pending} className="max-w-2xl space-y-4">
          <div>
            <Label htmlFor={FIELD_IDS.code}>Código (obligatorio)</Label>
            <Input
              id={FIELD_IDS.code}
              value={code}
              maxLength={64}
              autoComplete="off"
              spellCheck={false}
              disabled={pending}
              aria-required="true"
              aria-invalid={errors.code ? true : undefined}
              aria-describedby={`rol-codigo-ayuda${errors.code ? " rol-codigo-error" : ""}`}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase());
                setErrors((p) => ({ ...p, code: undefined }));
              }}
            />
            <p id="rol-codigo-ayuda" className="text-xs text-muted-foreground">
              Mayúsculas, dígitos, punto, guion y guion bajo (1 a 64). No se puede cambiar después de crear.
            </p>
            {errors.code ? (
              <p id="rol-codigo-error" className="text-sm text-destructive">
                {errors.code}
              </p>
            ) : null}
          </div>
          <div>
            <Label htmlFor={FIELD_IDS.name}>Nombre (obligatorio)</Label>
            <Input
              id={FIELD_IDS.name}
              value={name}
              maxLength={200}
              disabled={pending}
              aria-required="true"
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? "rol-nombre-error" : undefined}
              onChange={(e) => {
                setName(e.target.value);
                setErrors((p) => ({ ...p, name: undefined }));
              }}
            />
            {errors.name ? (
              <p id="rol-nombre-error" className="text-sm text-destructive">
                {errors.name}
              </p>
            ) : null}
          </div>
          <div>
            <Label htmlFor={FIELD_IDS.description}>Descripción</Label>
            <Textarea
              id={FIELD_IDS.description}
              value={description}
              maxLength={500}
              disabled={pending}
              aria-invalid={errors.description ? true : undefined}
              aria-describedby={errors.description ? "rol-descripcion-error" : undefined}
              onChange={(e) => setDescription(e.target.value)}
            />
            {errors.description ? (
              <p id="rol-descripcion-error" className="text-sm text-destructive">
                {errors.description}
              </p>
            ) : null}
          </div>

          <fieldset
            id={FIELD_IDS.permissions}
            tabIndex={-1}
            className="space-y-4 rounded-md border border-border p-4"
            aria-describedby={`permisos-ayuda${errors.permissions ? " permisos-error" : ""}`}
          >
            <legend className="px-1 text-sm font-medium">Permisos (obligatorio)</legend>
            <p id="permisos-ayuda" className="text-xs text-muted-foreground" data-testid="contador-permisos">
              Seleccione de 1 a {MAX_ROLE_PERMISSIONS} permisos. Seleccionados: {selected.size}.
            </p>
            {errors.permissions ? (
              <p id="permisos-error" className="text-sm text-destructive">
                {errors.permissions}
              </p>
            ) : null}
            {groups.map((group) => {
              const codes = group.items.map((i) => i.code);
              const all = codes.every((c) => selected.has(c));
              return (
                <fieldset key={group.module} className="space-y-1" data-testid={`modulo-${group.module}`}>
                  <legend className="text-sm font-semibold">{group.label}</legend>
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input type="checkbox" checked={all} disabled={pending} onChange={(e) => toggle(codes, e.target.checked)} />
                    Seleccionar todo en {group.label}
                  </label>
                  <ul className="space-y-1 pl-6">
                    {group.items.map((item) => (
                      <li key={item.code}>
                        <label className="flex items-center gap-2 text-sm">
                          <input type="checkbox" value={item.code} checked={selected.has(item.code)} disabled={pending} onChange={(e) => toggle([item.code], e.target.checked)} />
                          <span>
                            {item.label} <span className="font-mono text-xs text-muted-foreground">{item.code}</span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </fieldset>
              );
            })}
          </fieldset>

          {problem ? <ProblemAlert title="No se pudo crear el rol." problem={problem} /> : null}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending}>
              {pending ? "Creando…" : "Crear rol"}
            </Button>
            <Link href="/administracion/roles" className="text-sm text-primary underline underline-offset-2">
              Cancelar
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
