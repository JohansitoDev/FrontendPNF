import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { CHANGELOG_MARKDOWN } from "@/content/changelog.generated";

import { parseChangelog, splitInlineCode } from "./changelog";
import { APP_VERSION } from "./version";

const ROOT = path.resolve(__dirname, "../../..");

describe("parseChangelog", () => {
  const sample = [
    "# Changelog",
    "## [Unreleased]",
    "## [0.2.0] - 2026-12-03",
    "### Añadido",
    "- Primera línea",
    "  continuación.",
    "- Segunda con `codigo`",
    "",
    "### Cambiado",
    "- Algo",
    "## [0.1.0] - 2026-12-02",
    "### Añadido",
    "- Base",
  ].join("\n");

  it("agrupa por versión y sección, une continuaciones y omite versiones vacías", () => {
    const releases = parseChangelog(sample);
    expect(releases.map((r) => r.version)).toEqual(["0.2.0", "0.1.0"]);
    expect(releases[0]?.date).toBe("2026-12-03");
    expect(releases[0]?.sections.map((s) => s.title)).toEqual(["Añadido", "Cambiado"]);
    expect(releases[0]?.sections[0]?.items).toEqual(["Primera línea continuación.", "Segunda con `codigo`"]);
  });

  it("separa el código en línea sin interpretar HTML", () => {
    expect(splitInlineCode("usa `a<b>` ya")).toEqual([
      { code: false, text: "usa " },
      { code: true, text: "a<b>" },
      { code: false, text: " ya" },
    ]);
  });
});

describe("versión y changelog generado", () => {
  it("el changelog generado coincide con CHANGELOG.md (ejecute pnpm --filter web sync:changelog)", () => {
    const source = readFileSync(path.join(ROOT, "CHANGELOG.md"), "utf8").replace(/\r\n/g, "\n");
    expect(CHANGELOG_MARKDOWN).toBe(source);
  });

  it("las versiones de la raíz y del web coinciden y tienen entrada en el changelog", () => {
    const rootVersion = (JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")) as { version: string }).version;
    expect(APP_VERSION).toBe(rootVersion);
    expect(parseChangelog(CHANGELOG_MARKDOWN).some((r) => r.version === APP_VERSION)).toBe(true);
  });
});
