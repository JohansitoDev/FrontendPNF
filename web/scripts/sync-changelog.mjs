// Copia el CHANGELOG.md de la raíz a `src/content/changelog.generated.ts` (cadena de texto) para que
// /novedades lo incluya en el build sin leer archivos en tiempo de ejecución ni usar loaders.
// Uso: node scripts/sync-changelog.mjs [--check]   (--check falla si el generado está desactualizado)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.resolve(here, "../../CHANGELOG.md");
const target = path.resolve(here, "../src/content/changelog.generated.ts");

const markdown = fs.readFileSync(source, "utf8").replace(/\r\n/g, "\n");
const output =
  "// Generado por scripts/sync-changelog.mjs desde CHANGELOG.md. No editar a mano.\n" +
  `export const CHANGELOG_MARKDOWN = ${JSON.stringify(markdown)};\n`;

if (process.argv.includes("--check")) {
  const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : "";
  if (current !== output) {
    console.error("src/content/changelog.generated.ts está desactualizado: ejecute `pnpm --filter web sync:changelog`.");
    process.exit(1);
  }
  console.log("El changelog generado está actualizado.");
} else {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, output, "utf8");
  console.log(`Escrito ${path.relative(process.cwd(), target)}`);
}
