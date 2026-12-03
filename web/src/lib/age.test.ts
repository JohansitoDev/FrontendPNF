import { describe, expect, it } from "vitest";

import { AGING_THRESHOLD_DAYS, ageLabel, daysSince, isAging, relativeTime } from "./age";

const NOW = new Date("2026-12-10T12:00:00Z");

describe("antigüedad de las tareas", () => {
  it("cuenta días completos y nunca negativos", () => {
    expect(daysSince("2026-12-10T08:00:00Z", NOW)).toBe(0);
    expect(daysSince("2026-12-09T11:59:00Z", NOW)).toBe(1);
    expect(daysSince("2026-12-03T12:00:00Z", NOW)).toBe(7);
    expect(daysSince("2027-01-01T00:00:00Z", NOW)).toBe(0);
    expect(daysSince("no-fecha", NOW)).toBe(0);
  });

  it("etiqueta en español", () => {
    expect(ageLabel("2026-12-10T01:00:00Z", NOW)).toBe("hoy");
    expect(ageLabel("2026-12-09T01:00:00Z", NOW)).toBe("hace 1 día");
    expect(ageLabel("2026-12-05T01:00:00Z", NOW)).toBe("hace 5 días");
  });

  it("resalta solo las que superan el umbral de presentación (no es un SLA)", () => {
    expect(AGING_THRESHOLD_DAYS).toBeGreaterThan(0);
    expect(isAging("2026-12-03T12:00:00Z", NOW)).toBe(false); // exactamente 7 días
    expect(isAging("2026-12-02T12:00:00Z", NOW)).toBe(true); // 8 días
    expect(isAging("2026-12-08T12:00:00Z", NOW, 1)).toBe(true);
  });
});

describe("tiempo relativo («Actualizado hace …»)", () => {
  const from = new Date("2026-12-10T12:00:00Z");
  const at = (seconds: number) => new Date(from.getTime() + seconds * 1000);
  it("segundos, minutos y horas", () => {
    expect(relativeTime(from, at(10))).toBe("hace unos segundos");
    expect(relativeTime(from, at(60))).toBe("hace 1 minuto");
    expect(relativeTime(from, at(5 * 60))).toBe("hace 5 minutos");
    expect(relativeTime(from, at(3600))).toBe("hace 1 hora");
    expect(relativeTime(from, at(3 * 3600))).toBe("hace 3 horas");
  });
  it("un reloj adelantado no produce tiempos negativos", () => {
    expect(relativeTime(from, at(-30))).toBe("hace unos segundos");
  });
});
