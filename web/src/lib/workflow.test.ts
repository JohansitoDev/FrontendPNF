import { describe, expect, it } from "vitest";

import { parseProblem } from "./problem";
import {
  applyProblemType,
  buildCreatePayload,
  buildJourney,
  buildVersionPayload,
  conditionText,
  conditionValue,
  currentVersionId,
  emptyCondition,
  emptyErrors,
  emptyStep,
  emptyTransition,
  formFromApi,
  hasErrors,
  institutionPermissions,
  isLockedCondition,
  mapApiErrors,
  nextPublishKey,
  publishWarnings,
  targetOptions,
  validateDefinitionFields,
  validateVersion,
  type ConditionForm,
  type VersionForm,
} from "./workflow";

const ROLE = "0190aaaa-0000-7000-8000-000000000001";

function twoSteps(): VersionForm {
  const a = { ...emptyStep(true), code: "revision", name: "Revisión", roleId: ROLE };
  const b = { ...emptyStep(), code: "autorizacion", name: "Autorización", roleId: ROLE };
  const t = (from: typeof a, decision: "approve" | "reject" | "return", target: string) => ({ ...emptyTransition(from.key), decision, target });
  return {
    steps: [a, b],
    transitions: [
      t(a, "approve", `step:${b.key}`),
      t(a, "reject", "outcome:rejected"),
      t(b, "approve", "outcome:approved"),
      t(b, "reject", "outcome:rejected"),
      t(b, "return", `step:${a.key}`),
    ],
  };
}

const cond = (over: Partial<ConditionForm>): ConditionForm => ({ ...emptyCondition(), field: "monto", op: "gte", value: "1000", ...over });

describe("validación del editor", () => {
  it("un formulario completo es válido", () => {
    expect(hasErrors(validateVersion(twoSteps()))).toBe(false);
  });
  it("exige un único paso inicial", () => {
    const none = twoSteps();
    none.steps.forEach((s) => (s.isInitial = false));
    expect(validateVersion(none).general).toEqual([]); // la API lo acepta en un borrador
    expect(publishWarnings(none)).toContain("Debe haber exactamente un paso inicial (hay 0).");
    const two = twoSteps();
    two.steps.forEach((s) => (s.isInitial = true));
    expect(validateVersion(two).general).toContain("Solo un paso puede ser inicial.");
  });
  it("códigos de paso: formato, vacío y duplicados", () => {
    const form = twoSteps();
    const [a, b] = form.steps as [(typeof form.steps)[number], (typeof form.steps)[number]];
    a.code = "Revision";
    b.code = "";
    expect(validateVersion(form).steps[a.key]?.code).toMatch(/Minúsculas/);
    expect(validateVersion(form).steps[b.key]?.code).toMatch(/obligatorio/);
    a.code = "x";
    b.code = "x";
    expect(validateVersion(form).steps[b.key]?.code).toBe("El código ya se usa en otro paso.");
  });
  it("nombre y rol obligatorios por paso", () => {
    const form = twoSteps();
    const a = form.steps[0]!;
    a.name = "  ";
    a.roleId = "";
    const e = validateVersion(form).steps[a.key];
    expect(e?.name).toBeDefined();
    expect(e?.role).toBeDefined();
  });
  it("límites de pasos y transiciones", () => {
    const many: VersionForm = { steps: Array.from({ length: 51 }, (_, i) => ({ ...emptyStep(i === 0), code: `p${i}`, name: "n", roleId: ROLE })), transitions: [] };
    expect(validateVersion(many).general).toContain("Máximo 50 pasos.");
    expect(validateVersion({ steps: [], transitions: [] }).general).toContain("Agregue al menos un paso.");
    const form = twoSteps();
    form.transitions = Array.from({ length: 501 }, () => ({ ...emptyTransition(form.steps[0]!.key), target: "outcome:approved" }));
    expect(validateVersion(form).general).toContain("Máximo 500 transiciones.");
  });
  it("las transiciones deben apuntar a pasos existentes y a destinos válidos para la decisión", () => {
    const form = twoSteps();
    const t = form.transitions[0]!;
    t.target = "step:s-inexistente";
    expect(validateVersion(form).transitions[t.key]?.target).toMatch(/ya no existe/);
    t.target = "";
    expect(validateVersion(form).transitions[t.key]?.target).toMatch(/Seleccione/);
    const reject = form.transitions[1]!;
    reject.target = `step:${form.steps[1]!.key}`;
    expect(validateVersion(form).transitions[reject.key]).toBeUndefined(); // solo se exige al publicar
    expect(publishWarnings(form).join(" ")).toMatch(/debe terminar en un resultado, no en otro paso/);
    const orphan = { ...emptyTransition("zzz"), target: "outcome:approved" };
    form.transitions.push(orphan);
    expect(validateVersion(form).transitions[orphan.key]?.from).toBeDefined();
  });
  it("reject solo termina en resultado; return puede volver a un paso", () => {
    const steps = [{ key: "s1" }, { key: "s2" }];
    expect(targetOptions("reject", steps).map((o) => o.value)).toEqual(["outcome:rejected"]);
    expect(targetOptions("approve", steps).map((o) => o.value)).toEqual(["step:s1", "step:s2", "outcome:approved"]);
    expect(targetOptions("return", steps).map((o) => o.value)).toEqual(["step:s1", "step:s2", "outcome:returned"]);
  });
  it("campos de la definición", () => {
    expect(validateDefinitionFields({ code: "", name: "", description: "" })).toEqual({ code: "El código es obligatorio.", name: "El nombre es obligatorio." });
    expect(validateDefinitionFields({ code: "flujo-1", name: "x", description: "" })).toEqual({});
    expect(validateDefinitionFields({ code: "-X", name: "x", description: "" }).code).toMatch(/Use mayúsculas/);
    expect(validateDefinitionFields({ code: "A", name: "x", description: "d".repeat(1001) }).description).toBeDefined();
  });
});

describe("condiciones", () => {
  it("orden: entero como número y decimal como texto", () => {
    expect(conditionValue(cond({ value: "1500" }))).toBe(1500);
    expect(conditionValue(cond({ value: "1500.50" }))).toBe("1500.50");
    expect(conditionValue(cond({ value: "1e3" }))).toBeNull();
    expect(conditionValue(cond({ value: "12345678901234567890" }))).toBeNull();
    expect(conditionValue(cond({ value: "9007199254740993" }))).toBe("9007199254740993");
  });
  it("eq/ne por tipo", () => {
    expect(conditionValue(cond({ op: "eq", kind: "text", value: " tecnologia " }))).toBe("tecnologia");
    expect(conditionValue(cond({ op: "eq", kind: "integer", value: "7" }))).toBe(7);
    expect(conditionValue(cond({ op: "ne", kind: "integer", value: "7.5" }))).toBeNull();
    expect(conditionValue(cond({ op: "eq", kind: "boolean", value: "true" }))).toBe(true);
    expect(conditionValue(cond({ op: "eq", kind: "boolean", value: "false" }))).toBe(false);
    expect(conditionValue(cond({ op: "eq", kind: "boolean", value: "" }))).toBeNull();
  });
  it("in: lista separada por comas, sin vacíos", () => {
    expect(conditionValue(cond({ op: "in", kind: "text", value: "a, b ,c" }))).toEqual(["a", "b", "c"]);
    expect(conditionValue(cond({ op: "in", kind: "integer", value: "1,2" }))).toEqual([1, 2]);
    expect(conditionValue(cond({ op: "in", kind: "text", value: "a,,b" }))).toBeNull();
  });
  it("validación por transición: campo, valor y límites de la lista", () => {
    const form = twoSteps();
    const t = form.transitions[0]!;
    t.condition = cond({ field: "Monto", value: "abc" });
    const e = validateVersion(form).transitions[t.key];
    expect(e?.field).toMatch(/Minúsculas/);
    expect(e?.value).toMatch(/entero o un decimal/);
    t.condition = cond({ field: "", op: "in", value: Array.from({ length: 51 }, (_, i) => `v${i}`).join(",") });
    expect(validateVersion(form).transitions[t.key]).toMatchObject({ field: expect.any(String), value: "Máximo 50 valores." });
    t.condition = cond({ op: "eq", kind: "text", value: "x".repeat(501) });
    expect(validateVersion(form).transitions[t.key]?.value).toMatch(/500/);
    t.condition = cond({ field: "monto", op: "gt", value: "10" });
    expect(hasErrors(validateVersion(form))).toBe(false);
  });
  it("texto legible", () => {
    expect(conditionText(null)).toBe("Sin condición");
    expect(conditionText({ field: "monto", op: "gte", value: 1000 })).toBe("monto es mayor o igual que 1000");
    expect(conditionText({ field: "area", op: "in", value: ["ti", "adm"] })).toBe("area es uno de (lista) «ti», «adm»");
    expect(conditionText({ field: "urgente", op: "eq", value: true })).toBe("urgente es igual a sí");
  });
});

describe("serialización", () => {
  it("pasos y transiciones por código, con el orden de la lista", () => {
    const form = twoSteps();
    form.transitions[0]!.condition = cond({ value: "2500.00" });
    const payload = buildVersionPayload(form);
    expect(payload.steps).toEqual([
      { code: "revision", name: "Revisión", is_initial: true, assignee_role_id: ROLE },
      { code: "autorizacion", name: "Autorización", is_initial: false, assignee_role_id: ROLE },
    ]);
    expect(payload.transitions[0]).toEqual({ from_step: "revision", decision: "approve", to_step: "autorizacion", condition: { field: "monto", op: "gte", value: "2500.00" } });
    expect(payload.transitions[1]).toEqual({ from_step: "revision", decision: "reject", outcome: "rejected" });
    expect(payload.transitions[4]).toEqual({ from_step: "autorizacion", decision: "return", to_step: "revision" });
  });
  it("renombrar un paso no rompe las transiciones", () => {
    const form = twoSteps();
    form.steps[1]!.code = "firma";
    expect(buildVersionPayload(form).transitions[0]?.to_step).toBe("firma");
  });
  it("alta: código en mayúsculas y descripción opcional", () => {
    const payload = buildCreatePayload({ code: " flujo-x ", name: " Flujo X ", description: " " }, twoSteps());
    expect(payload.code).toBe("FLUJO-X");
    expect(payload.name).toBe("Flujo X");
    expect("description" in payload).toBe(false);
    expect(buildCreatePayload({ code: "A", name: "B", description: " Hola " }, twoSteps()).description).toBe("Hola");
  });
  it("de la API al formulario y de vuelta conserva el contenido", () => {
    const api = {
      steps: [
        { code: "a", name: "A", is_initial: true, assignee_role_id: ROLE },
        { code: "b", name: "B", is_initial: false, assignee_role_id: ROLE },
      ],
      transitions: [
        { from_step: "a", decision: "approve" as const, to_step: "b", outcome: null, condition: { field: "monto", op: "gt", value: "10.5" } },
        { from_step: "a", decision: "approve" as const, to_step: "b", outcome: null, condition: null },
        { from_step: "a", decision: "reject" as const, to_step: null, outcome: "rejected", condition: null },
        { from_step: "b", decision: "approve" as const, to_step: null, outcome: "approved", condition: { field: "areas", op: "in", value: ["ti", "adm"] } },
        { from_step: "b", decision: "approve" as const, to_step: null, outcome: "approved", condition: null },
        { from_step: "b", decision: "reject" as const, to_step: null, outcome: "rejected", condition: { field: "urgente", op: "eq", value: true } },
      ],
    };
    const payload = buildVersionPayload(formFromApi(api.steps, api.transitions));
    expect(payload.steps).toEqual(api.steps);
    expect(payload.transitions.map((t) => ({ from_step: t.from_step, decision: t.decision, to_step: t.to_step ?? null, outcome: t.outcome ?? null, condition: t.condition ?? null }))).toEqual(api.transitions);
  });
});

describe("avisos de publicación", () => {
  it("un flujo bien formado no tiene avisos", () => {
    expect(publishWarnings(twoSteps())).toEqual([]);
  });
  it("faltan approve/reject y respaldo sin condición", () => {
    const form = twoSteps();
    form.transitions = form.transitions.filter((t) => !(t.fromKey === form.steps[1]!.key && t.decision === "reject"));
    expect(publishWarnings(form)).toEqual(["El paso «Autorización» no tiene una transición «Rechazar»."]);
    const first = form.transitions[0]!;
    first.condition = cond({});
    expect(publishWarnings(form).join(" ")).toMatch(/necesita una transición sin condición como respaldo/);
    form.transitions.splice(1, 0, { ...emptyTransition(form.steps[0]!.key), target: `step:${form.steps[1]!.key}` });
    form.transitions.splice(2, 0, { ...emptyTransition(form.steps[0]!.key), target: `step:${form.steps[1]!.key}` });
    expect(publishWarnings(form).join(" ")).toMatch(/única y la última/);
  });
});

describe("errores 422 de la API por fila", () => {
  const problem = (errors: Array<{ field: string; message: string }>) => parseProblem({ type: "/problems/validation", status: 422, errors }, 422);
  it("asigna cada error a su paso, transición o campo de la definición", () => {
    const form = twoSteps();
    const [s0, s1] = form.steps as [(typeof form.steps)[number], (typeof form.steps)[number]];
    const t2 = form.transitions[2]!;
    const errors = mapApiErrors(
      problem([
        { field: "body.steps.1.code", message: "Formato no válido." },
        { field: "body.steps.0.assignee_role_id", message: "Identificador no válido." },
        { field: "body.transitions.2.condition.value", message: "Valor no válido." },
        { field: "body.transitions.2.condition.field", message: "Campo no válido." },
        { field: "body.transitions.2.to_step", message: "Destino no válido." },
        { field: "body.code", message: "Código no válido." },
        { field: "body", message: "Los códigos de paso deben ser únicos." },
      ]),
      form,
    );
    expect(errors.steps[s1.key]?.code).toBe("Formato no válido.");
    expect(errors.steps[s0.key]?.role).toBe("Identificador no válido.");
    expect(errors.transitions[t2.key]).toEqual({ value: "Valor no válido.", field: "Campo no válido.", target: "Destino no válido." });
    expect(errors.definition.code).toBe("Código no válido.");
    expect(errors.general).toEqual(["Los códigos de paso deben ser únicos."]);
  });
  it("una fila inexistente o ruta desconocida va a los errores generales", () => {
    const errors = mapApiErrors(problem([{ field: "body.steps.9.code", message: "x" }, { field: "query.q", message: "y" }]), twoSteps());
    expect(errors.general).toEqual(["x", "y"]);
    expect(hasErrors(errors)).toBe(true);
    expect(hasErrors(emptyErrors())).toBe(false);
  });
  it("conflictos de dominio conocidos", () => {
    const dup = applyProblemType(parseProblem({ type: "/problems/duplicate-code", status: 409 }, 409), emptyErrors());
    expect(dup.definition.code).toBeDefined();
    const ref = applyProblemType(parseProblem({ type: "/problems/invalid-reference", status: 422 }, 422), emptyErrors());
    expect(ref.general).toHaveLength(1);
  });
});

describe("recorrido y versión vigente", () => {
  const roles = new Map([[ROLE, "ADM · Administración"]]);
  const steps = [
    { code: "revision", name: "Revisión", is_initial: true, assignee_role_id: ROLE },
    { code: "autorizacion", name: "Autorización", is_initial: false, assignee_role_id: ROLE },
    { code: "suelto", name: "Suelto", is_initial: false, assignee_role_id: "otro" },
  ];
  const transitions = [
    { from_step: "revision", decision: "reject", to_step: null, outcome: "rejected", condition: null },
    { from_step: "revision", decision: "approve", to_step: "autorizacion", outcome: null, condition: { field: "monto", op: "gte", value: 1000 } },
    { from_step: "autorizacion", decision: "approve", to_step: null, outcome: "approved", condition: null },
    { from_step: "autorizacion", decision: "return", to_step: "revision", outcome: null, condition: null },
  ];
  it("sigue el paso inicial, ordena las decisiones y deja los inalcanzables al final", () => {
    const journey = buildJourney(steps, transitions, roles);
    expect(journey.map((s) => [s.order, s.code, s.reachable])).toEqual([
      [1, "revision", true],
      [2, "autorizacion", true],
      [3, "suelto", false],
    ]);
    expect(journey[0]?.roleLabel).toBe("ADM · Administración");
    expect(journey[2]?.roleLabel).toBe("Rol no disponible");
    expect(journey[0]?.outgoing.map((o) => [o.decisionLabel, o.target, o.condition])).toEqual([
      ["Aprobar", "Paso «Autorización»", "monto es mayor o igual que 1000"],
      ["Rechazar", "Resultado: Rechazada", "Sin condición"],
    ]);
    expect(journey[1]?.outgoing.map((o) => o.target)).toEqual(["Resultado: Aprobada", "Paso «Revisión»"]);
  });
  it("sin paso inicial no hay alcanzables; el recorrido termina aunque haya bucles", () => {
    const journey = buildJourney(steps.map((s) => ({ ...s, is_initial: false })), transitions, roles);
    expect(journey.map((s) => s.reachable)).toEqual([false, false, false]);
  });
  it("la versión vigente es la publicada de mayor número", () => {
    expect(currentVersionId([])).toBeNull();
    expect(currentVersionId([{ id: "a", number: 1, status: "draft" }])).toBeNull();
    expect(
      currentVersionId([
        { id: "a", number: 1, status: "published" },
        { id: "b", number: 3, status: "draft" },
        { id: "c", number: 2, status: "published" },
      ]),
    ).toBe("c");
  });
});

describe("condiciones de la API que el formulario no puede representar", () => {
  const api = (condition: Record<string, unknown>) => ({
    steps: [{ code: "a", name: "A", is_initial: true, assignee_role_id: ROLE }],
    transitions: [{ from_step: "a", decision: "approve" as const, to_step: null, outcome: "approved", condition }],
  });
  const roundTrip = (condition: Record<string, unknown>) => {
    const { steps, transitions } = api(condition);
    const form = formFromApi(steps, transitions);
    return { form, payload: buildVersionPayload(form), locked: isLockedCondition(form.transitions[0]?.condition) };
  };
  const cases: Array<[string, Record<string, unknown>]> = [
    ["in con un texto que contiene coma", { field: "area", op: "in", value: ["a,b", "c"] }],
    ["lista mixta", { field: "area", op: "in", value: [1, "dos"] }],
    ["texto con espacios en los extremos", { field: "area", op: "eq", value: " ti " }],
    ["texto vacío", { field: "area", op: "ne", value: "" }],
    ["lista con un texto vacío", { field: "area", op: "in", value: ["a", ""] }],
    ["orden con signo explícito como texto", { field: "monto", op: "gt", value: "+5" }],
  ];
  it.each(cases)("%s se conserva intacta y no se puede editar", (_name, condition) => {
    const { form, payload, locked } = roundTrip(condition);
    expect(locked).toBe(true);
    expect(payload.transitions[0]?.condition).toEqual(condition);
    // No bloquea el guardado ni genera errores de condición.
    expect(validateVersion(form).transitions).toEqual({});
  });
  it.each([
    [{ field: "area", op: "in", value: ["ti", "adm"] }],
    [{ field: "monto", op: "gte", value: "1500.50" }],
    [{ field: "monto", op: "lt", value: 10 }],
    [{ field: "urgente", op: "eq", value: true }],
    [{ field: "n", op: "in", value: [1, 2, 3] }],
  ])("una condición representable %j sigue siendo editable y vuelve igual", (condition) => {
    const { payload, locked } = roundTrip(condition);
    expect(locked).toBe(false);
    expect(payload.transitions[0]?.condition).toEqual(condition);
  });
  it("sustituirla por una nueva deja de enviar el valor original", () => {
    const { form } = roundTrip({ field: "area", op: "eq", value: " ti " });
    const t = form.transitions[0]!;
    t.condition = { ...emptyCondition(), field: "area", op: "eq", kind: "text", value: "ti" };
    expect(buildVersionPayload(form).transitions[0]?.condition).toEqual({ field: "area", op: "eq", value: "ti" });
    t.condition = null;
    expect(buildVersionPayload(form).transitions[0]?.condition).toBeUndefined();
  });
});

describe("borradores de la API con destino inválido para publicar", () => {
  it("se muestran, se guardan tal cual y solo avisan", () => {
    const api = {
      steps: [{ code: "a", name: "A", is_initial: true, assignee_role_id: ROLE }],
      transitions: [
        { from_step: "a", decision: "approve" as const, to_step: null, outcome: "rejected", condition: null },
        { from_step: "a", decision: "reject" as const, to_step: "a", outcome: null, condition: null },
      ],
    };
    const form = formFromApi(api.steps, api.transitions);
    expect(hasErrors(validateVersion(form))).toBe(false);
    expect(publishWarnings(form).length).toBeGreaterThan(0);
    const payload = buildVersionPayload(form);
    expect(payload.transitions.map((t) => [t.to_step ?? null, t.outcome ?? null])).toEqual([[null, "rejected"], ["a", null]]);
  });
});

describe("permisos con alcance de institución", () => {
  it("ignora los grants de sede o departamento", () => {
    const set = institutionPermissions([
      { permission: "workflow.definition.read", scope_type: "institution" },
      { permission: "workflow.definition.create", scope_type: "branch" },
    ]);
    expect(set.has("workflow.definition.read")).toBe(true);
    expect(set.has("workflow.definition.create")).toBe(false);
  });
});

describe("clave de idempotencia de la publicación", () => {
  let n = 0;
  const make = () => `k${(n += 1)}`;
  it("se reutiliza en el reintento de la misma versión", () => {
    const first = nextPublishKey(null, "v1", make, true);
    expect(nextPublishKey(first, "v1", make)).toBe(first);
  });
  it("se regenera si cambia la versión o si se reabre el diálogo", () => {
    const first = nextPublishKey(null, "v1", make, true);
    const other = nextPublishKey(first, "v2", make);
    expect(other).toEqual({ versionId: "v2", key: expect.not.stringMatching(first.key) });
    const reopened = nextPublishKey(first, "v1", make, true);
    expect(reopened.key).not.toBe(first.key);
    expect(reopened.versionId).toBe("v1");
  });
});
