import { describe, expect, it } from "vitest";

import {
  acceptAttribute,
  allowedExtensions,
  bytesToMebibytes,
  documentPermissions,
  downloadUrl,
  extensionOf,
  formatBytes,
  HARD_MAX_SIZE_BYTES,
  mebibytesToBytes,
  policyFieldErrors,
  policyPayload,
  policyToForm,
  uploadContentDisposition,
  uploadPath,
  validateFile,
  validatePolicyForm,
  type DocumentPolicy,
} from "./documents";
import { buildMenu } from "./menu";
import { permissionLabel } from "./labels";
import { breadcrumbsFor } from "./breadcrumbs";
import type { Problem } from "./problem";

const POLICY: DocumentPolicy = { max_size_bytes: 2 * 1024 * 1024, allowed_types: ["pdf", "jpeg"], allow_unscanned_download: true };

function problem(partial: Partial<Problem>): Problem {
  return { type: "about:blank", title: "", status: 422, detail: "", correlationId: null, errors: [], ...partial };
}

describe("documentos: formato y extensiones", () => {
  it("formatea bytes con unidades binarias", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1023)).toBe("1023 B");
    expect(formatBytes(1024)).toBe("1 KiB");
    expect(formatBytes(1536)).toBe("1.5 KiB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5 MiB");
    expect(formatBytes(-1)).toBe("—");
    expect(formatBytes(Number.NaN)).toBe("—");
  });

  it("extensionOf coincide con la API (minúsculas, sin ocultos ni punto final)", () => {
    expect(extensionOf("Informe.PDF")).toBe(".pdf");
    expect(extensionOf("a.tar.gz")).toBe(".gz");
    expect(extensionOf(".oculto")).toBe("");
    expect(extensionOf("fin.")).toBe("");
    expect(extensionOf("sin")).toBe("");
  });

  it("deriva las extensiones y el atributo accept de los tipos de la política", () => {
    expect(allowedExtensions(POLICY)).toEqual([".jpeg", ".jpg", ".pdf"]);
    expect(acceptAttribute(POLICY)).toBe(".jpeg,.jpg,.pdf");
    expect(allowedExtensions({ allowed_types: ["desconocido"] })).toEqual([]);
  });
});

describe("documentos: validación previa contra la política", () => {
  it("acepta un archivo dentro del límite y con extensión permitida", () => {
    expect(validateFile({ name: "informe.PDF", size: 1000 }, POLICY)).toBeNull();
    expect(validateFile({ name: "a.jpg", size: POLICY.max_size_bytes }, POLICY)).toBeNull();
  });

  it("rechaza vacío, grande y extensión no permitida con mensajes en español", () => {
    expect(validateFile({ name: "a.pdf", size: 0 }, POLICY)).toBe("El archivo está vacío.");
    expect(validateFile({ name: "a.pdf", size: POLICY.max_size_bytes + 1 }, POLICY)).toContain("el máximo permitido es 2 MiB");
    expect(validateFile({ name: "a.png", size: 10 }, POLICY)).toContain(".jpeg, .jpg, .pdf");
    expect(validateFile({ name: "sinextension", size: 10 }, POLICY)).toContain("no permitido");
    expect(validateFile({ name: "a.exe", size: 10 }, POLICY)).toContain("no permitido");
  });
});

describe("documentos: Content-Disposition, rutas y descarga", () => {
  it("codifica el nombre como filename* UTF-8 (RFC 8187)", () => {
    expect(uploadContentDisposition("Informe Gestión 2026.pdf")).toBe("attachment; filename*=UTF-8''Informe%20Gesti%C3%B3n%202026.pdf");
    const risky = uploadContentDisposition("a'b(c)*d;e\"f.pdf");
    expect(risky).toBe("attachment; filename*=UTF-8''a%27b%28c%29%2Ad%3Be%22f.pdf");
    expect(risky.includes("\n")).toBe(false);
  });

  it("construye las rutas del BFF con el id codificado", () => {
    expect(uploadPath()).toBe("documents/files");
    expect(uploadPath("abc/def")).toBe("documents/files/abc%2Fdef/versions");
    expect(downloadUrl("0190", 2)).toBe("/bff/api/documents/files/0190/versions/2/content");
  });
});

describe("documentos: formulario de la política", () => {
  it("convierte MiB a bytes con hasta 2 decimales y respeta el tope técnico", () => {
    expect(mebibytesToBytes("10")).toBe(10 * 1024 * 1024);
    expect(mebibytesToBytes("0,5")).toBe(524288);
    expect(mebibytesToBytes(" 1.25 ")).toBe(1310720);
    expect(mebibytesToBytes("100")).toBe(HARD_MAX_SIZE_BYTES);
    for (const bad of ["", "0", "0.00", "101", "-1", "abc", "1.234", "1e3"]) expect(mebibytesToBytes(bad)).toBeNull();
  });

  it("muestra MiB con 2 decimales y conserva los bytes exactos si el tamaño no se tocó", () => {
    expect(bytesToMebibytes(5 * 1024 * 1024)).toBe("5");
    expect(bytesToMebibytes(10486)).toBe("0.01");
    expect(bytesToMebibytes(1_000_000)).toBe("0.95");
    expect(bytesToMebibytes(1536 * 1024)).toBe("1.5");
    expect(bytesToMebibytes(0)).toBe("0");
    const current: DocumentPolicy = { max_size_bytes: 1_000_000, allowed_types: ["pdf"], allow_unscanned_download: false };
    const form = policyToForm(current);
    expect(policyPayload(form, current).max_size_bytes).toBe(1_000_000); // sin tocar: exacto
    expect(policyPayload({ ...form, maxSizeMiB: "1" }, current).max_size_bytes).toBe(1024 * 1024); // editado
    expect(policyPayload(form).max_size_bytes).toBe(Math.round(0.95 * 1024 * 1024)); // sin política vigente
  });

  it("no tiene valores por defecto y exige los tres campos", () => {
    const empty = policyToForm(null);
    expect(empty).toEqual({ maxSizeMiB: "", types: [], allowUnscanned: "" });
    expect(Object.keys(validatePolicyForm(empty)).sort()).toEqual(["allowUnscanned", "maxSizeMiB", "types"]);
  });

  it("ida y vuelta entre política y formulario, con tipos en orden canónico", () => {
    const form = policyToForm({ max_size_bytes: 5 * 1024 * 1024, allowed_types: ["docx", "pdf"], allow_unscanned_download: false });
    expect(form).toEqual({ maxSizeMiB: "5", types: ["docx", "pdf"], allowUnscanned: "no" });
    expect(validatePolicyForm(form)).toEqual({});
    expect(policyPayload(form)).toEqual({ max_size_bytes: 5 * 1024 * 1024, allowed_types: ["pdf", "docx"], allow_unscanned_download: false });
    expect(policyPayload({ ...form, allowUnscanned: "yes" }).allow_unscanned_download).toBe(true);
  });

  it("asigna los errores 422 de la API a los campos", () => {
    const errors = policyFieldErrors(
      problem({
        errors: [
          { field: "body.max_size_bytes", message: "Muy grande" },
          { field: "body.allowed_types", message: "Vacío" },
          { field: "body.otro", message: "Ignorado" },
        ],
      }),
    );
    expect(errors).toEqual({ maxSizeMiB: "Muy grande", types: "Vacío" });
  });

  it("la escritura exige alcance de institución; la lectura, el permiso", () => {
    expect(documentPermissions([{ permission: "documents.policy.read", scope_type: "branch" }])).toEqual({ readPolicy: true, managePolicy: false });
    expect(documentPermissions([{ permission: "documents.policy.manage", scope_type: "branch" }]).managePolicy).toBe(false);
    expect(documentPermissions([{ permission: "documents.policy.manage", scope_type: "institution" }]).managePolicy).toBe(true);
    expect(documentPermissions([{ permission: "documents.file.upload", scope_type: "institution" }])).toEqual({ readPolicy: false, managePolicy: false });
  });
});

describe("documentos: menú, migas y etiquetas", () => {
  it("«Documentos» aparece en Configuración solo con documents.policy.read", () => {
    const hrefs = (permissions: string[]) =>
      buildMenu(permissions.map((permission) => ({ permission })))
        .find((s) => s.label === "Configuración")
        ?.links.map((l) => l.href);
    expect(hrefs(["documents.policy.manage", "documents.file.upload"])).toBeUndefined();
    expect(hrefs(["documents.policy.read"])).toEqual(["/administracion/configuracion/documentos"]);
  });

  it("migas y etiquetas en español", () => {
    expect(breadcrumbsFor("/administracion/configuracion/documentos").map((c) => c.label)).toEqual(["Inicio", "Administración", "Configuración", "Documentos"]);
    for (const code of ["documents.policy.read", "documents.policy.manage", "documents.file.upload", "documents.file.manage"]) {
      expect(permissionLabel(code)).not.toBe(code);
    }
  });
});
