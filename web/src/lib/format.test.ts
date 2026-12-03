import { describe, expect, it } from "vitest";

import { firstName, formatDateTime, greeting, initials } from "./format";

describe("formatDateTime", () => {
  it("presenta en America/Santo_Domingo (UTC-4, sin horario de verano)", () => {
    // 2026-12-02T16:30:00Z = 12:30 p. m. en Santo Domingo.
    expect(formatDateTime("2026-12-02T16:30:00Z")).toMatch(/12:30/);
  });

  it("devuelve un guion para vacíos o fechas no válidas", () => {
    expect(formatDateTime(null)).toBe("—");
    expect(formatDateTime("no-fecha")).toBe("—");
  });
});

describe("saludo e iniciales", () => {
  it("el saludo usa la hora de Santo Domingo (UTC-4)", () => {
    expect(greeting(new Date("2026-12-02T12:00:00Z"))).toBe("Buenos días"); // 08:00
    expect(greeting(new Date("2026-12-02T17:00:00Z"))).toBe("Buenas tardes"); // 13:00
    expect(greeting(new Date("2026-12-03T01:00:00Z"))).toBe("Buenas noches"); // 21:00
    expect(greeting(new Date("2026-12-02T03:00:00Z"))).toBe("Buenas noches"); // 23:00 del día anterior
  });

  it("iniciales: primera y última palabra, en mayúsculas; «?» si no hay nombre", () => {
    expect(initials("Admin Desarrollo")).toBe("AD");
    expect(initials("  ana   maría  pérez ")).toBe("AP");
    expect(initials("Cher")).toBe("C");
    expect(initials("")).toBe("?");
    expect(initials(null)).toBe("?");
    expect(firstName("Admin Desarrollo")).toBe("Admin");
    expect(firstName(undefined)).toBe("");
  });
});
