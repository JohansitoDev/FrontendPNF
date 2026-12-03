// Regenera `openapi.json` (CLI de la API, sin servidor) y `src/schema.d.ts` (openapi-typescript).
// Con --check no modifica nada: regenera en un directorio temporal y falla si hay diferencias con
// los archivos versionados (comprobación de CI de que el cliente está actualizado).
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const packageDir = resolve(here, "..");
const apiDir = resolve(packageDir, "../../api");
const check = process.argv.includes("--check");

const targetSpec = join(packageDir, "openapi.json");
const targetTypes = join(packageDir, "src", "schema.d.ts");

const workDir = check ? mkdtempSync(join(tmpdir(), "sigap-api-client-")) : packageDir;
const outSpec = check ? join(workDir, "openapi.json") : targetSpec;
const outTypes = check ? join(workDir, "schema.d.ts") : targetTypes;

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: "inherit" });
  if (result.status !== 0) {
    throw new Error(`Falló: ${command} ${args.join(" ")}`);
  }
}

try {
  run("uv", ["run", "python", "-m", "app.cli", "export-openapi", "--output", outSpec], apiDir);
  const bin = join(packageDir, "node_modules", "openapi-typescript", "bin", "cli.js");
  run(process.execPath, [bin, outSpec, "-o", outTypes], packageDir);

  if (check) {
    const differences = [];
    for (const [generated, committed, label] of [
      [outSpec, targetSpec, "openapi.json"],
      [outTypes, targetTypes, "src/schema.d.ts"],
    ]) {
      if (readFileSync(generated, "utf8") !== readFileSync(committed, "utf8")) differences.push(label);
    }
    if (differences.length > 0) {
      console.error(
        `El cliente generado está desactualizado (${differences.join(", ")}). Ejecute: pnpm api-client:generate`,
      );
      process.exitCode = 1;
    } else {
      console.log("El cliente de la API está actualizado.");
    }
  }
} finally {
  if (check) rmSync(workDir, { recursive: true, force: true });
}
