/**
 * Lógica pura de los flujos de aprobación (U14): formulario del editor de versiones, validación de
 * conveniencia, serialización a los cuerpos de la API, mapeo de errores 422 a filas y recorrido
 * textual. La API es la autoridad (esquemas `VersionContent` y `Condition`, y las reglas de
 * publicación de `domain/graph.py`): aquí solo se ahorran viajes y se dan mensajes inmediatos.
 */
import type { Problem } from "./problem";

// --- Etiquetas -----------------------------------------------------------------------------------
export const TRANSITION_DECISION_LABELS: Record<string, string> = {
  approve: "Aprobar",
  return: "Devolver",
  reject: "Rechazar",
};

export const OUTCOME_LABELS: Record<string, string> = {
  approved: "Aprobada",
  rejected: "Rechazada",
  returned: "Devuelta al iniciador",
};

export const VERSION_STATUS_LABELS: Record<string, string> = {
  draft: "Borrador",
  published: "Publicada",
};

export const CONDITION_OPERATORS = ["eq", "ne", "gt", "gte", "lt", "lte", "in"] as const;
export type ConditionOperator = (typeof CONDITION_OPERATORS)[number];

export const OPERATOR_LABELS: Record<ConditionOperator, string> = {
  eq: "es igual a",
  ne: "es distinto de",
  gt: "es mayor que",
  gte: "es mayor o igual que",
  lt: "es menor que",
  lte: "es menor o igual que",
  in: "es uno de (lista)",
};

const ORDERING: ReadonlySet<string> = new Set(["gt", "gte", "lt", "lte"]);

export type ValueKind = "text" | "integer" | "boolean";
export const VALUE_KIND_LABELS: Record<ValueKind, string> = {
  text: "Texto",
  integer: "Número entero",
  boolean: "Sí / No",
};

// --- Límites y patrones de la API ----------------------------------------------------------------
export const STEP_CODE_PATTERN = /^[a-z][a-z0-9_-]{0,62}$/;
export const DEFINITION_CODE_PATTERN = /^[A-Z0-9][A-Z0-9._-]{0,31}$/;
export const CONDITION_FIELD_PATTERN = /^[a-z][a-z0-9_]{0,62}$/;
const DECIMAL_PATTERN = /^[+-]?\d{1,18}(\.\d{1,8})?$/;
export const MAX_STEPS = 50;
export const MAX_TRANSITIONS = 500;
export const MAX_NAME = 200;
export const MAX_DESCRIPTION = 1000;
export const MAX_TEXT_VALUE = 500;
export const MAX_IN_VALUES = 50;

// --- Modelo del formulario -----------------------------------------------------------------------
/** Las transiciones apuntan a pasos por `key` (no por código): renombrar un paso no las rompe. */
export interface StepForm {
  key: string;
  code: string;
  name: string;
  isInitial: boolean;
  roleId: string;
}

export interface ConditionForm {
  field: string;
  op: ConditionOperator;
  kind: ValueKind;
  /** Texto escrito; para `in`, valores separados por comas; para booleanos, `true` o `false`. */
  value: string;
  /**
   * Condición de la API que el formulario no puede representar sin alterarla (texto con comas o con
   * espacios en los extremos, vacío, lista mixta...). Se conserva intacta y se reenvía tal cual.
   */
  raw?: Record<string, unknown>;
}

export type Decision = "approve" | "return" | "reject";

export interface TransitionForm {
  key: string;
  fromKey: string;
  decision: Decision;
  /** `step:<key>` o `outcome:<resultado>`; vacío si aún no se eligió. */
  target: string;
  condition: ConditionForm | null;
}

export interface VersionForm {
  steps: StepForm[];
  transitions: TransitionForm[];
}

export interface DefinitionFields {
  code: string;
  name: string;
  description: string;
}

let counter = 0;
/** Reinicia el contador: el formulario inicial se arma igual en el servidor (SSR) y en el cliente (hidratación). */
export function resetKeys(): void {
  counter = 0;
}
export function newKey(prefix: string): string {
  counter += 1;
  return `${prefix}${counter}`;
}

export function emptyStep(isInitial = false): StepForm {
  return { key: newKey("s"), code: "", name: "", isInitial, roleId: "" };
}

export function emptyTransition(fromKey = ""): TransitionForm {
  return { key: newKey("t"), fromKey, decision: "approve", target: "", condition: null };
}

export function emptyCondition(): ConditionForm {
  return { field: "", op: "eq", kind: "text", value: "" };
}

/** Formulario inicial de una definición nueva: un paso inicial vacío. */
export function emptyVersionForm(): VersionForm {
  return { steps: [emptyStep(true)], transitions: [] };
}

export function isOrdering(op: string): boolean {
  return ORDERING.has(op);
}

/** Destinos válidos de una decisión (`reject` solo termina en resultado; `return` puede volver a un paso). */
export function targetOptions(decision: Decision, steps: ReadonlyArray<{ key: string }>): Array<{ value: string; kind: "step" | "outcome"; key: string }> {
  const stepTargets = steps.map((s) => ({ value: `step:${s.key}`, kind: "step" as const, key: s.key }));
  const outcome = decision === "approve" ? "approved" : decision === "reject" ? "rejected" : "returned";
  const finals = [{ value: `outcome:${outcome}`, kind: "outcome" as const, key: outcome }];
  return decision === "reject" ? finals : [...stepTargets, ...finals];
}

// --- Condición: formulario <-> API ---------------------------------------------------------------
type Scalar = string | number | boolean;

function parseScalar(raw: string, kind: ValueKind): Scalar | null {
  const text = raw.trim();
  if (kind === "boolean") return text === "true" ? true : text === "false" ? false : null;
  if (kind === "integer") {
    if (!/^[+-]?\d+$/.test(text)) return null;
    const n = Number(text);
    return Number.isSafeInteger(n) ? n : null;
  }
  return raw;
}

/** Valor numérico de una condición de orden: entero seguro (número) o decimal (texto), como pide la API. */
function parseOrdering(raw: string): Scalar | null {
  const text = raw.trim();
  if (!DECIMAL_PATTERN.test(text)) return null;
  if (/^[+-]?\d+$/.test(text)) {
    const n = Number(text);
    if (Number.isSafeInteger(n)) return n;
  }
  return text;
}

export function conditionValue(condition: ConditionForm): Scalar | Scalar[] | null {
  if (isOrdering(condition.op)) return parseOrdering(condition.value);
  if (condition.op === "in") {
    const parts = condition.value.split(",").map((p) => (condition.kind === "text" ? p.trim() : p));
    const values: Scalar[] = [];
    for (const part of parts) {
      const parsed = parseScalar(part, condition.kind);
      if (parsed === null || parsed === "") return null;
      values.push(parsed);
    }
    return values.length > 0 ? values : null;
  }
  if (condition.kind === "text") return condition.value.trim() === "" ? null : condition.value.trim();
  return parseScalar(condition.value, condition.kind);
}

/** Texto legible de una condición del formulario o de la API (`{field, op, value}`). */
/** ¿La condición viene de la API y el formulario no puede editarla sin alterarla? */
export function isLockedCondition(condition: ConditionForm | null | undefined): boolean {
  return Boolean(condition?.raw);
}

export function conditionText(condition: { field: string; op: string; value: unknown } | null | undefined): string {
  if (!condition) return "Sin condición";
  const op = OPERATOR_LABELS[condition.op as ConditionOperator] ?? condition.op;
  const show = (v: unknown) => (typeof v === "boolean" ? (v ? "sí" : "no") : typeof v === "string" ? `«${v}»` : String(v));
  const value = Array.isArray(condition.value) ? condition.value.map(show).join(", ") : show(condition.value);
  return `${condition.field} ${op} ${value}`;
}

function conditionFromApi(raw: Record<string, unknown>): ConditionForm {
  const op = (CONDITION_OPERATORS as readonly string[]).includes(String(raw.op)) ? (raw.op as ConditionOperator) : "eq";
  const sample = Array.isArray(raw.value) ? raw.value[0] : raw.value;
  const kind: ValueKind = typeof sample === "boolean" ? "boolean" : typeof sample === "number" ? "integer" : "text";
  const value = Array.isArray(raw.value) ? raw.value.map(String).join(", ") : String(raw.value ?? "");
  const form: ConditionForm = { field: String(raw.field ?? ""), op, kind: isOrdering(op) ? "text" : kind, value };
  // Ida y vuelta: si reconstruir la condición desde el formulario no devuelve exactamente la de la API
  // (p. ej. un texto con coma dentro de `in` o con espacios en los extremos), se conserva la original.
  const back = conditionValue(form);
  const same =
    (CONDITION_OPERATORS as readonly string[]).includes(String(raw.op)) &&
    form.field === raw.field &&
    back !== null &&
    JSON.stringify(back) === JSON.stringify(raw.value) &&
    Object.keys(raw).every((k) => k === "field" || k === "op" || k === "value");
  return same ? form : { ...form, raw };
}

// --- API -> formulario ---------------------------------------------------------------------------
export interface ApiStep {
  code: string;
  name: string;
  is_initial: boolean;
  assignee_role_id: string;
}
export interface ApiTransition {
  from_step: string;
  decision: Decision;
  to_step: string | null;
  outcome: string | null;
  condition: Record<string, unknown> | null;
}

/** Convierte pasos y transiciones de la API (ordenados por `position`/`priority`) en formulario. */
export function formFromApi(steps: readonly ApiStep[], transitions: readonly ApiTransition[]): VersionForm {
  const formSteps: StepForm[] = steps.map((s) => ({ key: newKey("s"), code: s.code, name: s.name, isInitial: s.is_initial, roleId: s.assignee_role_id }));
  const keyOf = new Map(formSteps.map((s) => [s.code, s.key]));
  const formTransitions: TransitionForm[] = transitions.map((t) => ({
    key: newKey("t"),
    fromKey: keyOf.get(t.from_step) ?? "",
    decision: t.decision,
    target: t.to_step ? `step:${keyOf.get(t.to_step) ?? ""}` : t.outcome ? `outcome:${t.outcome}` : "",
    condition: t.condition ? conditionFromApi(t.condition) : null,
  }));
  return { steps: formSteps, transitions: formTransitions };
}

// --- Formulario -> API ---------------------------------------------------------------------------
export interface VersionPayload {
  steps: Array<{ code: string; name: string; is_initial: boolean; assignee_role_id: string }>;
  transitions: Array<{
    from_step: string;
    decision: Decision;
    to_step?: string;
    outcome?: string;
    condition?: { field: string; op: ConditionOperator; value: Scalar | Scalar[] } | Record<string, unknown>;
  }>;
}

/** Cuerpo de `PUT`/`POST` de una versión. Supone un formulario ya validado. El orden del arreglo es el de la lista. */
export function buildVersionPayload(form: VersionForm): VersionPayload {
  const codeOf = new Map(form.steps.map((s) => [s.key, s.code.trim()]));
  return {
    steps: form.steps.map((s) => ({ code: s.code.trim(), name: s.name.trim(), is_initial: s.isInitial, assignee_role_id: s.roleId })),
    transitions: form.transitions.map((t) => {
      const out: VersionPayload["transitions"][number] = { from_step: codeOf.get(t.fromKey) ?? "", decision: t.decision };
      if (t.target.startsWith("step:")) out.to_step = codeOf.get(t.target.slice(5)) ?? "";
      else if (t.target.startsWith("outcome:")) out.outcome = t.target.slice(8);
      if (t.condition?.raw) {
        out.condition = t.condition.raw;
      } else if (t.condition) {
        const value = conditionValue(t.condition);
        if (value !== null) out.condition = { field: t.condition.field.trim(), op: t.condition.op, value };
      }
      return out;
    }),
  };
}

export function buildCreatePayload(fields: DefinitionFields, form: VersionForm): VersionPayload & { code: string; name: string; description?: string } {
  const description = fields.description.trim();
  return { code: fields.code.trim().toUpperCase(), name: fields.name.trim(), ...(description ? { description } : {}), ...buildVersionPayload(form) };
}

// --- Validación ----------------------------------------------------------------------------------
export interface StepErrors {
  code?: string;
  name?: string;
  role?: string;
  row?: string;
}
export interface TransitionErrors {
  from?: string;
  target?: string;
  field?: string;
  value?: string;
  row?: string;
}
export interface FormErrors {
  definition: Partial<Record<"code" | "name" | "description", string>>;
  steps: Record<string, StepErrors>;
  transitions: Record<string, TransitionErrors>;
  general: string[];
}

export function emptyErrors(): FormErrors {
  return { definition: {}, steps: {}, transitions: {}, general: [] };
}

export function hasErrors(errors: FormErrors): boolean {
  return (
    errors.general.length > 0 ||
    Object.keys(errors.definition).length > 0 ||
    Object.values(errors.steps).some((e) => Object.keys(e).length > 0) ||
    Object.values(errors.transitions).some((e) => Object.keys(e).length > 0)
  );
}

export function validateDefinitionFields(fields: DefinitionFields): FormErrors["definition"] {
  const errors: FormErrors["definition"] = {};
  const code = fields.code.trim().toUpperCase();
  if (!code) errors.code = "El código es obligatorio.";
  else if (!DEFINITION_CODE_PATTERN.test(code)) errors.code = "Use mayúsculas, dígitos, punto, guion o guion bajo (1 a 32 caracteres, empezando por letra o dígito).";
  const name = fields.name.trim();
  if (!name) errors.name = "El nombre es obligatorio.";
  else if (name.length > MAX_NAME) errors.name = `Máximo ${MAX_NAME} caracteres.`;
  if (fields.description.trim().length > MAX_DESCRIPTION) errors.description = `Máximo ${MAX_DESCRIPTION} caracteres.`;
  return errors;
}

function conditionErrors(condition: ConditionForm): Pick<TransitionErrors, "field" | "value"> {
  const errors: Pick<TransitionErrors, "field" | "value"> = {};
  const field = condition.field.trim();
  if (!field) errors.field = "Indique el campo del contexto.";
  else if (!CONDITION_FIELD_PATTERN.test(field)) errors.field = "Minúsculas, dígitos y guion bajo; empieza por letra (máximo 63).";
  if (isOrdering(condition.op)) {
    if (parseOrdering(condition.value) === null) errors.value = "Indique un entero o un decimal (por ejemplo 1500 o 1500.50).";
  } else if (condition.op === "in") {
    const parts = condition.value.split(",");
    if (parts.length > MAX_IN_VALUES) errors.value = `Máximo ${MAX_IN_VALUES} valores.`;
    else if (conditionValue(condition) === null) errors.value = "Indique valores separados por comas, todos del tipo elegido y sin vacíos.";
  } else if (conditionValue(condition) === null) {
    errors.value = condition.kind === "integer" ? "Indique un número entero." : condition.kind === "boolean" ? "Elija sí o no." : "Indique un valor.";
  }
  if (!errors.value && condition.kind === "text" && !isOrdering(condition.op)) {
    const texts = condition.op === "in" ? condition.value.split(",") : [condition.value];
    if (texts.some((t) => t.trim().length > MAX_TEXT_VALUE)) errors.value = `Cada valor admite hasta ${MAX_TEXT_VALUE} caracteres.`;
  }
  return errors;
}

/** Validación de conveniencia del contenido de una versión (mismas reglas que `VersionContent` más un único paso inicial). */
export function validateVersion(form: VersionForm): FormErrors {
  const errors = emptyErrors();
  if (form.steps.length < 1) errors.general.push("Agregue al menos un paso.");
  if (form.steps.length > MAX_STEPS) errors.general.push(`Máximo ${MAX_STEPS} pasos.`);
  if (form.transitions.length > MAX_TRANSITIONS) errors.general.push(`Máximo ${MAX_TRANSITIONS} transiciones.`);

  const seen = new Map<string, string>();
  for (const step of form.steps) {
    const e: StepErrors = {};
    const code = step.code.trim();
    if (!code) e.code = "El código del paso es obligatorio.";
    else if (!STEP_CODE_PATTERN.test(code)) e.code = "Minúsculas, dígitos, guion y guion bajo; empieza por letra (máximo 63).";
    else if (seen.has(code)) e.code = "El código ya se usa en otro paso.";
    else seen.set(code, step.key);
    const name = step.name.trim();
    if (!name) e.name = "El nombre del paso es obligatorio.";
    else if (name.length > MAX_NAME) e.name = `Máximo ${MAX_NAME} caracteres.`;
    if (!step.roleId) e.role = "Seleccione el rol que decide este paso.";
    if (Object.keys(e).length > 0) errors.steps[step.key] = e;
  }
  const initial = form.steps.filter((s) => s.isInitial).length;
  // Cero pasos iniciales lo acepta la API en un borrador (solo se exige al publicar): es un aviso.
  if (initial > 1) errors.general.push("Solo un paso puede ser inicial.");

  const stepKeys = new Set(form.steps.map((s) => s.key));
  for (const transition of form.transitions) {
    const e: TransitionErrors = {};
    if (!transition.fromKey || !stepKeys.has(transition.fromKey)) e.from = "Seleccione el paso de origen.";
    if (!transition.target) e.target = "Seleccione el destino.";
    else if (transition.target.startsWith("step:") && !stepKeys.has(transition.target.slice(5))) e.target = "El paso de destino ya no existe.";
    // La regla de destino por decisión se exige al publicar (aviso), no al guardar un borrador.
    if (transition.condition && !transition.condition.raw) Object.assign(e, conditionErrors(transition.condition));
    if (Object.keys(e).length > 0) errors.transitions[transition.key] = e;
  }
  return errors;
}

/**
 * Avisos de publicación (misma lógica que `validate_for_publish`, sin ciclos ni roles activos: eso lo
 * valida la API al publicar): un paso inicial, `approve` y `reject` por paso, y un respaldo sin condición
 * único y al final de cada grupo (paso + decisión).
 */
export function publishWarnings(form: VersionForm): string[] {
  const warnings: string[] = [];
  const label = (step: StepForm) => step.name.trim() || step.code.trim() || "(sin nombre)";
  const initial = form.steps.filter((s) => s.isInitial).length;
  if (initial !== 1) warnings.push(`Debe haber exactamente un paso inicial (hay ${initial}).`);
  const stepOf = new Map(form.steps.map((s) => [s.key, s]));
  for (const t of form.transitions) {
    if (!t.target || targetOptions(t.decision, form.steps).some((o) => o.value === t.target)) continue;
    const from = stepOf.get(t.fromKey);
    const name = from ? label(from) : "(sin origen)";
    warnings.push(
      t.decision === "reject" && t.target.startsWith("step:")
        ? `En «${name}», «${TRANSITION_DECISION_LABELS.reject}» debe terminar en un resultado, no en otro paso.`
        : `En «${name}», el destino de «${TRANSITION_DECISION_LABELS[t.decision]}» no es válido para esa decisión.`,
    );
  }
  for (const step of form.steps) {
    const own = form.transitions.filter((t) => t.fromKey === step.key);
    for (const decision of ["approve", "reject"] as const) {
      if (!own.some((t) => t.decision === decision)) warnings.push(`El paso «${label(step)}» no tiene una transición «${TRANSITION_DECISION_LABELS[decision]}».`);
    }
    for (const decision of ["approve", "return", "reject"] as const) {
      const group = own.filter((t) => t.decision === decision);
      if (group.length === 0) continue;
      const unconditional = group.filter((t) => !t.condition);
      if (unconditional.length === 0) warnings.push(`En «${label(step)}», «${TRANSITION_DECISION_LABELS[decision]}» necesita una transición sin condición como respaldo.`);
      else if (unconditional.length > 1 || group[group.length - 1]?.condition) warnings.push(`En «${label(step)}», la transición «${TRANSITION_DECISION_LABELS[decision]}» sin condición debe ser única y la última.`);
    }
  }
  return warnings;
}

// --- Errores 422 de la API -> filas --------------------------------------------------------------
const STEP_FIELDS: Record<string, keyof StepErrors> = { code: "code", name: "name", assignee_role_id: "role", is_initial: "row" };
const TRANSITION_FIELDS: Record<string, keyof TransitionErrors> = {
  from_step: "from",
  decision: "row",
  to_step: "target",
  outcome: "target",
};

/**
 * Asigna cada error de validación (`body.steps.0.code`, `body.transitions.2.condition.value`, `body`) a
 * su fila o campo; lo que no se puede ubicar va a `general`. Los índices se traducen a las claves del formulario.
 */
export function mapApiErrors(problem: Problem, form: VersionForm): FormErrors {
  const errors = emptyErrors();
  const add = (list: string[], message: string) => {
    if (!list.includes(message)) list.push(message);
  };
  for (const item of problem.errors) {
    const path = item.field.split(".").filter((p) => p !== "body");
    const [section, rawIndex, ...rest] = path;
    const index = rawIndex !== undefined && /^\d+$/.test(rawIndex) ? Number(rawIndex) : -1;
    if (section === "steps" && form.steps[index]) {
      const key = (form.steps[index] as StepForm).key;
      const field = STEP_FIELDS[rest[0] ?? ""] ?? "row";
      errors.steps[key] ??= {};
      (errors.steps[key] as StepErrors)[field] ??= item.message;
    } else if (section === "transitions" && form.transitions[index]) {
      const key = (form.transitions[index] as TransitionForm).key;
      let field: keyof TransitionErrors;
      if (rest[0] === "condition") field = rest[1] === "field" ? "field" : rest[1] === undefined ? "row" : "value";
      else field = TRANSITION_FIELDS[rest[0] ?? ""] ?? "row";
      errors.transitions[key] ??= {};
      (errors.transitions[key] as TransitionErrors)[field] ??= item.message;
    } else if (section === "code" || section === "name" || section === "description") {
      errors.definition[section] ??= item.message;
    } else {
      add(errors.general, item.message);
    }
  }
  return errors;
}

/** Errores de dominio (409/422) conocidos de guardar o crear, como mensajes por campo o generales. */
export function applyProblemType(problem: Problem, errors: FormErrors): FormErrors {
  if (problem.type === "/problems/duplicate-code") errors.definition.code ??= "Ya existe una definición con ese código.";
  else if (problem.type === "/problems/invalid-reference") errors.general.push("Un rol indicado no existe o no es válido para esta institución.");
  return errors;
}

// --- Recorrido textual ---------------------------------------------------------------------------
export interface JourneyStep {
  code: string;
  name: string;
  roleLabel: string;
  isInitial: boolean;
  /** Orden en el recorrido (1..n) desde el paso inicial; los pasos inalcanzables van al final. */
  order: number;
  reachable: boolean;
  outgoing: Array<{ decision: string; decisionLabel: string; target: string; condition: string }>;
}

interface JourneyStepInput {
  code: string;
  name: string;
  is_initial: boolean;
  assignee_role_id: string;
}
interface JourneyTransitionInput {
  from_step: string;
  decision: string;
  to_step: string | null;
  outcome: string | null;
  condition: Record<string, unknown> | null;
}

const DECISION_ORDER: Record<string, number> = { approve: 0, return: 1, reject: 2 };

/**
 * Recorrido del flujo en lista ordenada: se parte del paso inicial y se sigue el paso siguiente de cada
 * decisión (primero `approve`, luego `return` y `reject`), sin repetir pasos. No usa gráficos.
 */
export function buildJourney(steps: readonly JourneyStepInput[], transitions: readonly JourneyTransitionInput[], roleNames: ReadonlyMap<string, string>): JourneyStep[] {
  const byCode = new Map(steps.map((s) => [s.code, s]));
  const nameOf = (code: string) => byCode.get(code)?.name ?? code;
  const outgoingOf = (code: string) =>
    transitions
      .filter((t) => t.from_step === code)
      .map((t, position) => ({ t, position }))
      .sort((a, b) => (DECISION_ORDER[a.t.decision] ?? 9) - (DECISION_ORDER[b.t.decision] ?? 9) || a.position - b.position)
      .map(({ t }) => t);

  const order: string[] = [];
  const visit = (code: string) => {
    if (!byCode.has(code) || order.includes(code)) return;
    order.push(code);
    for (const t of outgoingOf(code)) if (t.to_step) visit(t.to_step);
  };
  const initial = steps.find((s) => s.is_initial);
  if (initial) visit(initial.code);
  const reachable = new Set(order);
  for (const s of steps) if (!reachable.has(s.code)) order.push(s.code);

  return order.map((code, i) => {
    const step = byCode.get(code) as JourneyStepInput;
    return {
      code,
      name: step.name,
      roleLabel: roleNames.get(step.assignee_role_id) ?? "Rol no disponible",
      isInitial: step.is_initial,
      order: i + 1,
      reachable: reachable.has(code),
      outgoing: outgoingOf(code).map((t) => ({
        decision: t.decision,
        decisionLabel: TRANSITION_DECISION_LABELS[t.decision] ?? t.decision,
        target: t.to_step ? `Paso «${nameOf(t.to_step)}»` : `Resultado: ${OUTCOME_LABELS[t.outcome ?? ""] ?? t.outcome ?? "—"}`,
        condition: t.condition ? conditionText(t.condition as { field: string; op: string; value: unknown }) : "Sin condición",
      })),
    };
  });
}

/** Versión vigente: la publicada de mayor número (la que usan las instancias nuevas). */
export function currentVersionId(versions: ReadonlyArray<{ id: string; number: number; status: string }>): string | null {
  const published = versions.filter((v) => v.status === "published");
  if (published.length === 0) return null;
  return published.reduce((a, b) => (b.number > a.number ? b : a)).id;
}

// --- Permisos de las acciones ---------------------------------------------------------------------
/**
 * Permisos con alcance de institución. Las acciones de workflow se ofrecen solo con ese alcance porque
 * la API las exige así (`require_institution_permission`); aun así es solo comodidad de la UI: la API
 * decide y puede responder 403.
 */
export function institutionPermissions(grants: ReadonlyArray<{ permission: string; scope_type: string }>): Set<string> {
  return new Set(grants.filter((g) => g.scope_type === "institution").map((g) => g.permission));
}

// --- Clave de idempotencia de la publicación ------------------------------------------------------
export interface PublishKey {
  versionId: string;
  key: string;
}

/**
 * Clave de la publicación: se reutiliza en los reintentos de la misma versión y se regenera si cambia
 * la versión o si se reabre el diálogo (`reopen`).
 */
export function nextPublishKey(current: PublishKey | null, versionId: string, makeKey: () => string, reopen = false): PublishKey {
  if (current && !reopen && current.versionId === versionId) return current;
  return { versionId, key: makeKey() };
}
