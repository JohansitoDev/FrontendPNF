"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { ProblemAlert, SELECT_CLASS } from "@/components/iam/problem-alert";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { bffRequest } from "@/lib/client-api";
import type { Problem } from "@/lib/problem";
import {
  applyProblemType,
  buildCreatePayload,
  buildVersionPayload,
  CONDITION_OPERATORS,
  emptyCondition,
  emptyErrors,
  emptyStep,
  emptyVersionForm,
  emptyTransition,
  formFromApi,
  hasErrors,
  isLockedCondition,
  isOrdering,
  conditionText,
  mapApiErrors,
  MAX_DESCRIPTION,
  MAX_NAME,
  MAX_STEPS,
  MAX_TRANSITIONS,
  OPERATOR_LABELS,
  publishWarnings,
  resetKeys,
  targetOptions,
  TRANSITION_DECISION_LABELS,
  validateDefinitionFields,
  validateVersion,
  VALUE_KIND_LABELS,
  type ApiStep,
  type ApiTransition,
  type ConditionForm,
  type ConditionOperator,
  type Decision,
  type DefinitionFields,
  type FormErrors,
  type StepForm,
  type TransitionForm,
  type ValueKind,
  OUTCOME_LABELS,
  type VersionForm,
} from "@/lib/workflow";

export interface RoleOption {
  value: string;
  label: string;
}

type EditorTarget = { mode: "create" } | { mode: "edit"; definitionId: string; versionId: string; etag: string };

const ERROR_CLASS = "text-sm text-destructive";

function move<T>(list: T[], index: number, delta: number): T[] {
  const to = index + delta;
  if (to < 0 || to >= list.length) return list;
  const copy = [...list];
  const [item] = copy.splice(index, 1);
  copy.splice(to, 0, item as T);
  return copy;
}

/** Id del primer control con error (en el orden visual del formulario) para llevar el foco. */
function firstErrorId(errors: FormErrors, form: VersionForm): string | null {
  for (const name of ["code", "name", "description"] as const) if (errors.definition[name]) return `def-${name}`;
  for (const step of form.steps) {
    const e = errors.steps[step.key];
    if (e?.code) return `${step.key}-code`;
    if (e?.name) return `${step.key}-name`;
    if (e?.role) return `${step.key}-role`;
    if (e?.row) return `${step.key}-fs`;
  }
  for (const t of form.transitions) {
    const e = errors.transitions[t.key];
    if (e?.from) return `${t.key}-from`;
    if (e?.target) return `${t.key}-target`;
    if (e?.field) return `${t.key}-cfield`;
    if (e?.value) return `${t.key}-cvalue`;
    if (e?.row) return `${t.key}-fs`;
  }
  return errors.general.length > 0 || Object.keys(errors.steps).length + Object.keys(errors.transitions).length > 0 ? "resumen-errores" : null;
}

function FieldError({ id, message }: { id: string; message?: string | undefined }) {
  return message ? (
    <p id={id} className={ERROR_CLASS}>
      {message}
    </p>
  ) : null;
}

/**
 * Editor de una versión: lista dinámica de pasos y de transiciones (con constructor de condición
 * según la allowlist de la API). Sin diseñador visual (fuera de la fase 01, docs/11 §11). Crea una
 * definición nueva (`POST`) o guarda un borrador (`PUT` con `If-Match`).
 */
export function VersionEditor({ target, initial, roles }: { target: EditorTarget; initial: { steps: ApiStep[]; transitions: ApiTransition[] } | null; roles: RoleOption[] }) {
  const router = useRouter();
  const [fields, setFields] = useState<DefinitionFields>({ code: "", name: "", description: "" });
  // Los identificadores de fila deben ser iguales en SSR y en la hidratación: se reinicia el contador.
  const [form, setForm] = useState<VersionForm>(() => {
    resetKeys();
    return initial ? formFromApi([...initial.steps], initial.transitions) : emptyVersionForm();
  });
  const [errors, setErrors] = useState<FormErrors>(emptyErrors());
  const [problem, setProblem] = useState<Problem | null>(null);
  const [conflict, setConflict] = useState(false);
  const [reloadProblem, setReloadProblem] = useState<Problem | null>(null);
  const [saved, setSaved] = useState(false);
  const [etag, setEtag] = useState(target.mode === "edit" ? target.etag : "");
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [focusRequest, setFocusRequest] = useState<{ id: string; n: number } | null>(null);
  const [announcement, setAnnouncement] = useState("");

  // El foco se mueve cuando los controles ya no están deshabilitados (tras la petición).
  useEffect(() => {
    if (focusRequest && !pending) document.getElementById(focusRequest.id)?.focus();
  }, [focusRequest, pending]);

  const isCreate = target.mode === "create";
  const warnings = publishWarnings(form);
  const stepOptions = form.steps.map((s) => ({ key: s.key, label: s.name.trim() || s.code.trim() || "(paso sin nombre)", code: s.code.trim() }));

  function changed() {
    setSaved(false);
    setProblem(null);
  }
  function patchForm(update: (f: VersionForm) => VersionForm) {
    changed();
    setForm(update);
  }
  function patchStep(key: string, patch: Partial<StepForm>) {
    patchForm((f) => ({ ...f, steps: f.steps.map((s) => (s.key === key ? { ...s, ...patch } : s)) }));
    setErrors((e) => ({ ...e, steps: { ...e.steps, [key]: {} } }));
  }
  function patchTransition(key: string, patch: Partial<TransitionForm>) {
    patchForm((f) => ({ ...f, transitions: f.transitions.map((t) => (t.key === key ? { ...t, ...patch } : t)) }));
    setErrors((e) => ({ ...e, transitions: { ...e.transitions, [key]: {} } }));
  }
  function patchCondition(key: string, patch: Partial<ConditionForm>) {
    patchForm((f) => ({ ...f, transitions: f.transitions.map((t) => (t.key === key && t.condition ? { ...t, condition: { ...t.condition, ...patch } } : t)) }));
    setErrors((e) => ({ ...e, transitions: { ...e.transitions, [key]: {} } }));
  }
  function focusOn(id: string) {
    setFocusRequest((p) => ({ id, n: (p?.n ?? 0) + 1 }));
  }
  function addStep() {
    if (form.steps.length >= MAX_STEPS) return;
    const step = emptyStep(form.steps.length === 0);
    patchForm((f) => ({ ...f, steps: [...f.steps, step] }));
    setAnnouncement(`Paso ${form.steps.length + 1} agregado.`);
    focusOn(`${step.key}-code`);
  }
  function removeStep(key: string) {
    const index = form.steps.findIndex((s) => s.key === key);
    const neighbour = form.steps[index + 1] ?? form.steps[index - 1];
    patchForm((f) => ({
      steps: f.steps.filter((s) => s.key !== key),
      transitions: f.transitions
        .filter((t) => t.fromKey !== key)
        .map((t) => (t.target === `step:${key}` ? { ...t, target: "" } : t)),
    }));
    setAnnouncement(`Paso ${index + 1} quitado.`);
    focusOn(neighbour ? `${neighbour.key}-fs` : "agregar-paso");
  }
  function moveStep(index: number, delta: -1 | 1) {
    const key = (form.steps[index] as StepForm).key;
    const to = index + delta;
    if (to < 0 || to >= form.steps.length) return;
    patchForm((f) => ({ ...f, steps: move(f.steps, index, delta) }));
    setAnnouncement(`Paso ${index + 1} movido a la posición ${to + 1}.`);
    const same = delta < 0 ? "sube" : "baja";
    const opposite = delta < 0 ? "baja" : "sube";
    const blocked = delta < 0 ? to === 0 : to === form.steps.length - 1;
    focusOn(`${key}-${blocked ? opposite : same}`);
  }
  function setInitial(key: string) {
    patchForm((f) => ({ ...f, steps: f.steps.map((s) => ({ ...s, isInitial: s.key === key })) }));
  }
  function addTransition() {
    if (form.transitions.length >= MAX_TRANSITIONS) return;
    const t = emptyTransition(form.steps[0]?.key ?? "");
    patchForm((f) => ({ ...f, transitions: [...f.transitions, t] }));
    setAnnouncement(`Transición ${form.transitions.length + 1} agregada.`);
    focusOn(`${t.key}-from`);
  }
  function removeTransition(key: string) {
    const index = form.transitions.findIndex((t) => t.key === key);
    const neighbour = form.transitions[index + 1] ?? form.transitions[index - 1];
    patchForm((f) => ({ ...f, transitions: f.transitions.filter((t) => t.key !== key) }));
    setAnnouncement(`Transición ${index + 1} quitada.`);
    focusOn(neighbour ? `${neighbour.key}-fs` : "agregar-transicion");
  }
  function moveTransition(index: number, delta: -1 | 1) {
    const key = (form.transitions[index] as TransitionForm).key;
    const to = index + delta;
    if (to < 0 || to >= form.transitions.length) return;
    patchForm((f) => ({ ...f, transitions: move(f.transitions, index, delta) }));
    setAnnouncement(`Transición ${index + 1} movida a la posición ${to + 1}.`);
    const same = delta < 0 ? "sube" : "baja";
    const opposite = delta < 0 ? "baja" : "sube";
    const blocked = delta < 0 ? to === 0 : to === form.transitions.length - 1;
    focusOn(`${key}-${blocked ? opposite : same}`);
  }
  function changeDecision(t: TransitionForm, decision: Decision) {
    const valid = targetOptions(decision, form.steps).some((o) => o.value === t.target);
    patchTransition(t.key, { decision, target: valid ? t.target : "" });
  }

  function fail(found: FormErrors, current: VersionForm) {
    setErrors(found);
    const id = firstErrorId(found, current);
    if (id) setFocusRequest((p) => ({ id, n: (p?.n ?? 0) + 1 }));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setProblem(null);
    setSaved(false);
    setConflict(false);
    const found = validateVersion(form);
    if (isCreate) found.definition = validateDefinitionFields(fields);
    setErrors(found);
    if (hasErrors(found)) {
      fail(found, form);
      return;
    }
    busy.current = true;
    setPending(true);
    try {
      const result =
        target.mode === "create"
          ? await bffRequest("POST", "workflow/definitions", { body: buildCreatePayload(fields, form) })
          : await bffRequest("PUT", `workflow/definitions/${encodeURIComponent(target.definitionId)}/versions/${encodeURIComponent(target.versionId)}`, {
              body: buildVersionPayload(form),
              ifMatch: etag,
            });
      if (!result.ok) {
        if (result.problem.status === 412) {
          setConflict(true);
          return;
        }
        const mapped = applyProblemType(result.problem, mapApiErrors(result.problem, form));
        const placed = hasErrors(mapped);
        if (placed) fail(mapped, form);
        else setErrors(emptyErrors());
        if (result.problem.status !== 422 || !placed) setProblem(result.problem);
        return;
      }
      if (target.mode === "create") {
        const body = (await result.response.json()) as { id: string; definition_id: string };
        router.push(`/administracion/flujos/${body.definition_id}/versiones/${body.id}?creado=1`);
        return;
      }
      setEtag(result.response.headers.get("etag") ?? etag);
      setErrors(emptyErrors());
      setSaved(true);
      focusOn("aviso-guardado");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  async function reload() {
    if (target.mode !== "edit" || busy.current) return;
    busy.current = true;
    setPending(true);
    setReloadProblem(null);
    try {
      const result = await bffRequest("GET", `workflow/definitions/${encodeURIComponent(target.definitionId)}/versions/${encodeURIComponent(target.versionId)}`);
      if (!result.ok) {
        setReloadProblem(result.problem);
        return;
      }
      const body = (await result.response.json()) as { steps: Array<ApiStep & { position: number }>; transitions: ApiTransition[]; status: string };
      if (body.status !== "draft") {
        router.replace(`/administracion/flujos/${target.definitionId}/versiones/${target.versionId}`);
        return;
      }
      setForm(formFromApi([...body.steps].sort((a, b) => a.position - b.position), body.transitions));
      setEtag(result.response.headers.get("etag") ?? etag);
      setErrors(emptyErrors());
      setConflict(false);
      setSaved(false);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const summaryCount = Object.values(errors.steps).filter((e) => Object.keys(e).length > 0).length + Object.values(errors.transitions).filter((e) => Object.keys(e).length > 0).length + Object.keys(errors.definition).length;

  return (
    <form onSubmit={(e) => void save(e)} noValidate aria-busy={pending} className="space-y-6" data-testid="editor-version">
      <div aria-live="polite" role="status" className="sr-only" data-testid="anuncio">
        {announcement}
      </div>
      {hasErrors(errors) ? (
        <Alert variant="destructive" role="alert" id="resumen-errores" tabIndex={-1} data-testid="resumen-errores">
          <AlertTitle>Revise los datos del flujo.</AlertTitle>
          {summaryCount > 0 ? <p>Hay campos con errores; se indican junto a cada uno.</p> : null}
          {errors.general.length > 0 ? (
            <ul className="list-disc pl-5">
              {errors.general.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          ) : null}
        </Alert>
      ) : null}

      {isCreate ? (
        <Card>
          <CardHeader>
            <CardTitle>Datos del flujo</CardTitle>
          </CardHeader>
          <CardContent className="max-w-2xl space-y-4">
            <div>
              <Label htmlFor="def-code">Código (obligatorio)</Label>
              <Input
                id="def-code"
                value={fields.code}
                maxLength={32}
                autoComplete="off"
                spellCheck={false}
                disabled={pending}
                aria-required="true"
                aria-invalid={errors.definition.code ? true : undefined}
                aria-describedby={`def-code-ayuda${errors.definition.code ? " def-code-error" : ""}`}
                onChange={(e) => {
                  setFields({ ...fields, code: e.target.value.toUpperCase() });
                  setErrors((p) => ({ ...p, definition: { ...p.definition, code: undefined } }));
                }}
              />
              <p id="def-code-ayuda" className="text-xs text-muted-foreground">
                Mayúsculas, dígitos, punto, guion y guion bajo (1 a 32). No se puede cambiar después de crear.
              </p>
              <FieldError id="def-code-error" message={errors.definition.code} />
            </div>
            <div>
              <Label htmlFor="def-name">Nombre (obligatorio)</Label>
              <Input
                id="def-name"
                value={fields.name}
                maxLength={MAX_NAME}
                disabled={pending}
                aria-required="true"
                aria-invalid={errors.definition.name ? true : undefined}
                aria-describedby={errors.definition.name ? "def-name-error" : undefined}
                onChange={(e) => {
                  setFields({ ...fields, name: e.target.value });
                  setErrors((p) => ({ ...p, definition: { ...p.definition, name: undefined } }));
                }}
              />
              <FieldError id="def-name-error" message={errors.definition.name} />
            </div>
            <div>
              <Label htmlFor="def-description">Descripción</Label>
              <Textarea
                id="def-description"
                value={fields.description}
                maxLength={MAX_DESCRIPTION}
                disabled={pending}
                aria-invalid={errors.definition.description ? true : undefined}
                aria-describedby={errors.definition.description ? "def-description-error" : undefined}
                onChange={(e) => setFields({ ...fields, description: e.target.value })}
              />
              <FieldError id="def-description-error" message={errors.definition.description} />
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Pasos</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Cada paso lo decide un rol. <span id="inicial-ayuda">Marque exactamente un paso inicial.</span> El orden de la lista es el orden de presentación ({form.steps.length} de {MAX_STEPS}).
          </p>
          {form.steps.map((step, index) => {
            const e = errors.steps[step.key] ?? {};
            const n = index + 1;
            return (
              <fieldset
                key={step.key}
                id={`${step.key}-fs`}
                tabIndex={-1}
                aria-describedby={e.row ? `${step.key}-row-error` : undefined}
                className="space-y-3 rounded-md border border-border p-4"
                data-testid={`paso-${index}`}
              >
                <legend className="px-1 text-sm font-semibold">Paso {n}</legend>
                <div className="grid gap-3 md:grid-cols-3">
                  <div>
                    <Label htmlFor={`${step.key}-code`}>Código del paso {n}</Label>
                    <Input
                      id={`${step.key}-code`}
                      value={step.code}
                      maxLength={63}
                      autoComplete="off"
                      spellCheck={false}
                      disabled={pending}
                      aria-required="true"
                      aria-invalid={e.code ? true : undefined}
                      aria-describedby={e.code ? `${step.key}-code-error` : undefined}
                      onChange={(ev) => patchStep(step.key, { code: ev.target.value })}
                    />
                    <FieldError id={`${step.key}-code-error`} message={e.code} />
                  </div>
                  <div>
                    <Label htmlFor={`${step.key}-name`}>Nombre del paso {n}</Label>
                    <Input
                      id={`${step.key}-name`}
                      value={step.name}
                      maxLength={MAX_NAME}
                      disabled={pending}
                      aria-required="true"
                      aria-invalid={e.name ? true : undefined}
                      aria-describedby={e.name ? `${step.key}-name-error` : undefined}
                      onChange={(ev) => patchStep(step.key, { name: ev.target.value })}
                    />
                    <FieldError id={`${step.key}-name-error`} message={e.name} />
                  </div>
                  <div>
                    <Label htmlFor={`${step.key}-role`}>Rol que decide el paso {n}</Label>
                    <select
                      id={`${step.key}-role`}
                      className={SELECT_CLASS}
                      value={step.roleId}
                      disabled={pending}
                      aria-required="true"
                      aria-invalid={e.role ? true : undefined}
                      aria-describedby={e.role ? `${step.key}-role-error` : undefined}
                      onChange={(ev) => patchStep(step.key, { roleId: ev.target.value })}
                    >
                      <option value="">Seleccione un rol</option>
                      {roles.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                      {step.roleId && !roles.some((r) => r.value === step.roleId) ? <option value={step.roleId}>Rol no disponible</option> : null}
                    </select>
                    <FieldError id={`${step.key}-role-error`} message={e.role} />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="radio" name="paso-inicial" aria-describedby="inicial-ayuda" checked={step.isInitial} disabled={pending} onChange={() => setInitial(step.key)} />
                    Paso inicial <span className="sr-only">(paso {n})</span>
                  </label>
                  <Button id={`${step.key}-sube`} variant="outline" disabled={pending || index === 0} aria-label={`Subir el paso ${n}`} onClick={() => moveStep(index, -1)}>
                    <ArrowUp aria-hidden="true" className="size-4" />
                    Subir
                  </Button>
                  <Button id={`${step.key}-baja`} variant="outline" disabled={pending || index === form.steps.length - 1} aria-label={`Bajar el paso ${n}`} onClick={() => moveStep(index, 1)}>
                    <ArrowDown aria-hidden="true" className="size-4" />
                    Bajar
                  </Button>
                  <Button id={`${step.key}-quita`} variant="outline" disabled={pending || form.steps.length <= 1} aria-label={`Quitar el paso ${n}`} onClick={() => removeStep(step.key)}>
                    <Trash2 aria-hidden="true" className="size-4" />
                    Quitar
                  </Button>
                </div>
                <FieldError id={`${step.key}-row-error`} message={e.row} />
              </fieldset>
            );
          })}
          <Button id="agregar-paso" variant="outline" disabled={pending || form.steps.length >= MAX_STEPS} onClick={addStep} data-testid="agregar-paso">
            <Plus aria-hidden="true" className="size-4" />
            Agregar paso
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Transiciones</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Cada paso necesita al menos «Aprobar» y «Rechazar». Las transiciones de la misma decisión y paso se evalúan en el orden de la lista y gana la primera cuya condición se cumple: la última debe ir sin condición ({form.transitions.length} de {MAX_TRANSITIONS}).
          </p>
          {form.transitions.length === 0 ? <p className="text-sm text-muted-foreground">Todavía no hay transiciones.</p> : null}
          {form.transitions.map((t, index) => {
            const e = errors.transitions[t.key] ?? {};
            const n = index + 1;
            const options = targetOptions(t.decision, form.steps);
            return (
              <fieldset
                key={t.key}
                id={`${t.key}-fs`}
                tabIndex={-1}
                aria-describedby={e.row ? `${t.key}-row-error` : undefined}
                className="space-y-3 rounded-md border border-border p-4"
                data-testid={`transicion-${index}`}
              >
                <legend className="px-1 text-sm font-semibold">Transición {n}</legend>
                <div className="grid gap-3 md:grid-cols-3">
                  <div>
                    <Label htmlFor={`${t.key}-from`}>Paso de origen de la transición {n}</Label>
                    <select
                      id={`${t.key}-from`}
                      className={SELECT_CLASS}
                      value={t.fromKey}
                      disabled={pending}
                      aria-required="true"
                      aria-invalid={e.from ? true : undefined}
                      aria-describedby={e.from ? `${t.key}-from-error` : undefined}
                      onChange={(ev) => patchTransition(t.key, { fromKey: ev.target.value })}
                    >
                      <option value="">Seleccione un paso</option>
                      {stepOptions.map((s) => (
                        <option key={s.key} value={s.key}>
                          {s.label}
                          {s.code ? ` (${s.code})` : ""}
                        </option>
                      ))}
                    </select>
                    <FieldError id={`${t.key}-from-error`} message={e.from} />
                  </div>
                  <div>
                    <Label htmlFor={`${t.key}-decision`}>Decisión de la transición {n}</Label>
                    <select id={`${t.key}-decision`} className={SELECT_CLASS} value={t.decision} disabled={pending} onChange={(ev) => changeDecision(t, ev.target.value as Decision)}>
                      {(["approve", "return", "reject"] as const).map((d) => (
                        <option key={d} value={d}>
                          {TRANSITION_DECISION_LABELS[d]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor={`${t.key}-target`}>Destino de la transición {n}</Label>
                    <select
                      id={`${t.key}-target`}
                      className={SELECT_CLASS}
                      value={t.target}
                      disabled={pending}
                      aria-required="true"
                      aria-invalid={e.target ? true : undefined}
                      aria-describedby={e.target ? `${t.key}-target-error` : undefined}
                      onChange={(ev) => patchTransition(t.key, { target: ev.target.value })}
                    >
                      <option value="">Seleccione el destino</option>
                      {t.target && !options.some((o) => o.value === t.target) ? (
                        <option value={t.target}>
                          {t.target.startsWith("step:") ? `Paso: ${stepOptions.find((s) => s.key === t.target.slice(5))?.label ?? ""}` : `Resultado: ${OUTCOME_LABELS[t.target.slice(8)] ?? t.target.slice(8)}`} (no se podrá publicar así)
                        </option>
                      ) : null}
                      {options.map((o) => {
                        const step = stepOptions.find((s) => s.key === o.key);
                        return (
                          <option key={o.value} value={o.value}>
                            {o.kind === "step" ? `Paso: ${step?.label ?? ""}${step?.code ? ` (${step.code})` : ""}` : `Resultado: ${OUTCOME_LABELS[o.key] ?? o.key}`}
                          </option>
                        );
                      })}
                    </select>
                    <FieldError id={`${t.key}-target-error`} message={e.target} />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={t.condition !== null}
                    disabled={pending}
                    onChange={(ev) => patchTransition(t.key, { condition: ev.target.checked ? emptyCondition() : null })}
                  />
                  Solo si se cumple una condición <span className="sr-only">(transición {n})</span>
                </label>
                {t.condition && isLockedCondition(t.condition) ? (
                  <div className="space-y-2 rounded-md bg-muted p-3" data-testid={`condicion-bloqueada-${index}`}>
                    <p className="text-sm font-medium">Condición no editable desde esta pantalla</p>
                    <p className="text-sm">{conditionText(t.condition.raw as { field: string; op: string; value: unknown })}</p>
                    <p className="text-xs text-muted-foreground">Contiene un valor que el formulario no puede representar sin alterarlo (por ejemplo, comas o espacios en los extremos). Se conserva tal cual al guardar; puede quitarla o sustituirla por una nueva.</p>
                    <div className="flex flex-wrap gap-3">
                      <Button variant="outline" disabled={pending} aria-label={`Quitar la condición de la transición ${n}`} onClick={() => patchTransition(t.key, { condition: null })}>
                        Quitar condición
                      </Button>
                      <Button variant="outline" disabled={pending} aria-label={`Sustituir la condición de la transición ${n}`} onClick={() => patchTransition(t.key, { condition: emptyCondition() })}>
                        Sustituir por una nueva
                      </Button>
                    </div>
                  </div>
                ) : t.condition ? (
                  <div className="grid gap-3 rounded-md bg-muted p-3 md:grid-cols-4" data-testid={`condicion-${index}`}>
                    <div>
                      <Label htmlFor={`${t.key}-cfield`}>Campo del contexto (transición {n})</Label>
                      <Input
                        id={`${t.key}-cfield`}
                        value={t.condition.field}
                        maxLength={63}
                        autoComplete="off"
                        spellCheck={false}
                        disabled={pending}
                        aria-required="true"
                        aria-invalid={e.field ? true : undefined}
                        aria-describedby={e.field ? `${t.key}-cfield-error` : undefined}
                        onChange={(ev) => patchCondition(t.key, { field: ev.target.value })}
                      />
                      <FieldError id={`${t.key}-cfield-error`} message={e.field} />
                    </div>
                    <div>
                      <Label htmlFor={`${t.key}-cop`}>Operador (transición {n})</Label>
                      <select
                        id={`${t.key}-cop`}
                        className={SELECT_CLASS}
                        value={t.condition.op}
                        disabled={pending}
                        onChange={(ev) => patchCondition(t.key, { op: ev.target.value as ConditionOperator, ...(isOrdering(ev.target.value) ? { kind: "text" as ValueKind } : {}) })}
                      >
                        {CONDITION_OPERATORS.map((op) => (
                          <option key={op} value={op}>
                            {OPERATOR_LABELS[op]}
                          </option>
                        ))}
                      </select>
                    </div>
                    {isOrdering(t.condition.op) ? (
                      <p className="self-end text-xs text-muted-foreground md:col-span-1">Compara como número: entero o decimal (los importes se escriben como texto, por ejemplo 1500.50).</p>
                    ) : (
                      <div>
                        <Label htmlFor={`${t.key}-ckind`}>Tipo de valor (transición {n})</Label>
                        <select
                          id={`${t.key}-ckind`}
                          className={SELECT_CLASS}
                          value={t.condition.kind}
                          disabled={pending}
                          onChange={(ev) => patchCondition(t.key, { kind: ev.target.value as ValueKind, value: "" })}
                        >
                          {(Object.keys(VALUE_KIND_LABELS) as ValueKind[]).map((k) => (
                            <option key={k} value={k}>
                              {VALUE_KIND_LABELS[k]}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div>
                      <Label htmlFor={`${t.key}-cvalue`}>{t.condition.op === "in" ? `Valores separados por comas (transición ${n})` : `Valor (transición ${n})`}</Label>
                      {t.condition.kind === "boolean" && t.condition.op !== "in" && !isOrdering(t.condition.op) ? (
                        <select
                          id={`${t.key}-cvalue`}
                          className={SELECT_CLASS}
                          value={t.condition.value}
                          disabled={pending}
                          aria-required="true"
                          aria-invalid={e.value ? true : undefined}
                          aria-describedby={e.value ? `${t.key}-cvalue-error` : undefined}
                          onChange={(ev) => patchCondition(t.key, { value: ev.target.value })}
                        >
                          <option value="">Seleccione</option>
                          <option value="true">Sí</option>
                          <option value="false">No</option>
                        </select>
                      ) : (
                        <Input
                          id={`${t.key}-cvalue`}
                          value={t.condition.value}
                          disabled={pending}
                          autoComplete="off"
                          aria-required="true"
                          aria-invalid={e.value ? true : undefined}
                          aria-describedby={e.value ? `${t.key}-cvalue-error` : undefined}
                          onChange={(ev) => patchCondition(t.key, { value: ev.target.value })}
                        />
                      )}
                      <FieldError id={`${t.key}-cvalue-error`} message={e.value} />
                    </div>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-3">
                  <Button id={`${t.key}-sube`} variant="outline" disabled={pending || index === 0} aria-label={`Subir la transición ${n}`} onClick={() => moveTransition(index, -1)}>
                    <ArrowUp aria-hidden="true" className="size-4" />
                    Subir
                  </Button>
                  <Button id={`${t.key}-baja`} variant="outline" disabled={pending || index === form.transitions.length - 1} aria-label={`Bajar la transición ${n}`} onClick={() => moveTransition(index, 1)}>
                    <ArrowDown aria-hidden="true" className="size-4" />
                    Bajar
                  </Button>
                  <Button id={`${t.key}-quita`} variant="outline" disabled={pending} aria-label={`Quitar la transición ${n}`} onClick={() => removeTransition(t.key)}>
                    <Trash2 aria-hidden="true" className="size-4" />
                    Quitar
                  </Button>
                </div>
                <FieldError id={`${t.key}-row-error`} message={e.row} />
              </fieldset>
            );
          })}
          <Button id="agregar-transicion" variant="outline" disabled={pending || form.transitions.length >= MAX_TRANSITIONS || form.steps.length === 0} onClick={addTransition} data-testid="agregar-transicion">
            <Plus aria-hidden="true" className="size-4" />
            Agregar transición
          </Button>
        </CardContent>
      </Card>

      {warnings.length > 0 ? (
        <Alert data-testid="avisos-publicacion">
          <AlertTitle>Antes de publicar</AlertTitle>
          <p>El borrador se puede guardar así; estas condiciones se exigen al publicar:</p>
          <ul className="list-disc pl-5">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      {saved ? (
        <div role="status">
          <Alert variant="success" data-testid="aviso-exito" id="aviso-guardado" tabIndex={-1}>
            <AlertTitle>Borrador guardado.</AlertTitle>
            {target.mode === "edit" ? (
              <p>
                <Link href={`/administracion/flujos/${target.definitionId}/versiones/${target.versionId}`} className="text-primary underline underline-offset-2">
                  Ver la versión y publicarla
                </Link>
              </p>
            ) : null}
          </Alert>
        </div>
      ) : null}
      {conflict ? (
        <Alert variant="destructive" role="alert" data-testid="conflicto-version">
          <AlertTitle>El borrador cambió mientras lo editaba.</AlertTitle>
          <p>Otra persona guardó cambios. Cargue la versión vigente para continuar; se descartan los cambios que no guardó.</p>
          {reloadProblem ? <p className="mt-1">No se pudo cargar: {reloadProblem.detail || "intente de nuevo."}</p> : null}
          <Button variant="outline" className="mt-2" disabled={pending} onClick={() => void reload()}>
            Cargar la versión vigente
          </Button>
        </Alert>
      ) : null}
      {problem ? (
        <ProblemAlert title={isCreate ? "No se pudo crear el flujo." : "No se pudo guardar el borrador."} problem={problem}>
          {problem.type === "/problems/version-published" && target.mode === "edit" ? (
            <p className="mt-1">
              <Link href={`/administracion/flujos/${target.definitionId}`} className="underline underline-offset-2">
                Ir al flujo
              </Link>
            </p>
          ) : null}
        </ProblemAlert>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} data-testid="guardar">
          {pending ? "Guardando…" : isCreate ? "Crear flujo" : "Guardar borrador"}
        </Button>
        <Link href={target.mode === "edit" ? `/administracion/flujos/${target.definitionId}/versiones/${target.versionId}` : "/administracion/flujos"} className="text-sm text-primary underline underline-offset-2">
          Cancelar
        </Link>
      </div>
    </form>
  );
}
