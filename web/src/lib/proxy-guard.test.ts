import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildApiPath,
  buildTargetUrl,
  checkCsrf,
  checkSameOrigin,
  filterRequestHeaders,
  filterResponseHeaders,
  isAllowedMethod,
  idleTimeout,
  isDocumentFilesRoute,
  limitStream,
  rewriteLocation,
  TransferLimitError,
  transferKind,
} from "./proxy-guard";

const ORIGIN = "http://localhost:3000";
const API = new URL("http://localhost:8000");

describe("proxy: métodos", () => {
  it("permite solo GET, HEAD, POST, PUT, PATCH y DELETE", () => {
    for (const m of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "get"]) expect(isAllowedMethod(m)).toBe(true);
    for (const m of ["OPTIONS", "TRACE", "CONNECT", "PROPFIND", ""]) expect(isAllowedMethod(m)).toBe(false);
  });
});

describe("proxy: CSRF", () => {
  const ok = new Headers({ origin: ORIGIN, "x-sigap-csrf": "1" });

  it("los métodos seguros no exigen Origin ni cabecera", () => {
    expect(checkCsrf("GET", new Headers(), ORIGIN)).toEqual({ ok: true });
    expect(checkCsrf("HEAD", new Headers(), ORIGIN)).toEqual({ ok: true });
  });

  it("un método no seguro con Origin y cabecera correctos pasa", () => {
    for (const m of ["POST", "PUT", "PATCH", "DELETE"]) expect(checkCsrf(m, ok, ORIGIN)).toEqual({ ok: true });
  });

  it("rechaza sin Origin, con Origin ajeno o con variantes del origen", () => {
    expect(checkCsrf("POST", new Headers({ "x-sigap-csrf": "1" }), ORIGIN)).toEqual({ ok: false, reason: "origin" });
    for (const origin of ["http://evil.example.test", "http://localhost:3001", "https://localhost:3000", "null", `${ORIGIN}/`, "http://localhost:3000.evil.test"]) {
      expect(checkCsrf("POST", new Headers({ origin, "x-sigap-csrf": "1" }), ORIGIN)).toEqual({ ok: false, reason: "origin" });
    }
  });

  it("rechaza sin la cabecera personalizada o con otro valor", () => {
    expect(checkCsrf("POST", new Headers({ origin: ORIGIN }), ORIGIN)).toEqual({ ok: false, reason: "header" });
    expect(checkCsrf("POST", new Headers({ origin: ORIGIN, "x-sigap-csrf": "0" }), ORIGIN)).toEqual({ ok: false, reason: "header" });
    expect(checkCsrf("DELETE", new Headers({ origin: ORIGIN, "x-sigap-csrf": "true" }), ORIGIN)).toEqual({ ok: false, reason: "header" });
  });

  it("checkSameOrigin (cierre de sesión) exige el Origin exacto", () => {
    expect(checkSameOrigin(new Headers({ origin: ORIGIN }), ORIGIN)).toBe(true);
    expect(checkSameOrigin(new Headers(), ORIGIN)).toBe(false);
    expect(checkSameOrigin(new Headers({ origin: "http://evil.example.test" }), ORIGIN)).toBe(false);
  });
});

describe("proxy: allowlist de cabeceras", () => {
  it("reenvía solo If-Match, Idempotency-Key, Content-Type y X-Correlation-ID", () => {
    const filtered = filterRequestHeaders(
      new Headers({
        "If-Match": '"3"',
        "Idempotency-Key": "clave-123456",
        "Content-Type": "application/json",
        "X-Correlation-ID": "c-1",
        Authorization: "Bearer robado",
        Cookie: "__Host-sigap_session=abc",
        "X-Forwarded-For": "1.2.3.4",
        Host: "evil.example.test",
        "X-SIGAP-CSRF": "1",
        Origin: ORIGIN,
      }),
    );
    expect([...filtered.keys()].sort()).toEqual(["content-type", "idempotency-key", "if-match", "x-correlation-id"]);
    expect(filtered.get("authorization")).toBeNull();
    expect(filtered.get("cookie")).toBeNull();
  });

  it("devuelve solo ETag, Location, Idempotency-Replayed, Content-Type, X-Correlation-ID, Retry-After y WWW-Authenticate", () => {
    const filtered = filterResponseHeaders(
      new Headers({
        ETag: '"2"',
        Location: "/api/v1/rubrics/1",
        "Idempotency-Replayed": "true",
        "Content-Type": "application/json",
        "X-Correlation-ID": "c-1",
        "Set-Cookie": "x=1",
        "WWW-Authenticate": "Bearer",
        "Retry-After": "5",
        Server: "uvicorn",
      }),
      (v) => rewriteLocation(v, API),
    );
    expect([...filtered.keys()].sort()).toEqual(["content-type", "etag", "idempotency-replayed", "location", "retry-after", "www-authenticate", "x-correlation-id"]);
    expect(filtered.get("location")).toBe("/bff/api/rubrics/1");
  });

  it("descarta un Location que apunta fuera de la API", () => {
    expect(rewriteLocation("http://evil.example.test/api/v1/x", API)).toBeNull();
    expect(rewriteLocation("/otra/ruta", API)).toBeNull();
    expect(rewriteLocation("http://localhost:8000/api/v1/branches/9?a=1", API)).toBe("/bff/api/branches/9?a=1");
    const filtered = filterResponseHeaders(new Headers({ Location: "http://evil.example.test/" }), (v) => rewriteLocation(v, API));
    expect(filtered.get("location")).toBeNull();
  });
});

describe("proxy: ruta (path traversal y URLs absolutas)", () => {
  it("construye /api/v1/<segmentos> codificando cada uno", () => {
    expect(buildApiPath(["workflow", "tasks", "0198a1b2-0000-7000-8000-000000000001", "decisions"])).toBe(
      "/api/v1/workflow/tasks/0198a1b2-0000-7000-8000-000000000001/decisions",
    );
    expect(buildApiPath(["branches"])).toBe("/api/v1/branches");
    expect(buildApiPath(["a b"])).toBe("/api/v1/a%20b");
  });

  it("rechaza segmentos con .. o . o vacíos, o sin segmentos", () => {
    for (const segments of [[], [".."], ["workflow", ".."], [".", "me"], ["", "me"], ["me", ""]]) {
      expect(buildApiPath(segments)).toBeNull();
    }
  });

  it("rechaza separadores, barras invertidas, %, caracteres de control y consulta embebida", () => {
    for (const bad of ["a/b", "a\\b", "..%2f", "%2e%2e", "a%2fb", "a\u0000b", "a\nb", "a?b=1", "a#b"]) {
      expect(buildApiPath(["x", bad])).toBeNull();
    }
  });

  it("rechaza URLs absolutas y esquemas", () => {
    for (const bad of ["http:", "https:", "javascript:alert(1)", "file:", "mailto:a@b"]) {
      expect(buildApiPath([bad])).toBeNull();
    }
    // `//evil.test/x` llega partido en segmentos vacíos.
    expect(buildApiPath(["", "", "evil.test", "x"])).toBeNull();
  });

  it("limita la profundidad y el largo del segmento", () => {
    expect(buildApiPath(Array.from({ length: 9 }, () => "a"))).toBeNull();
    expect(buildApiPath(["a".repeat(129)])).toBeNull();
  });

  it("buildTargetUrl conserva el origen de la API y el prefijo /api/v1, y reenvía la consulta", () => {
    const target = buildTargetUrl(API, ["branches"], "?q=norte&limit=5");
    expect(target?.toString()).toBe("http://localhost:8000/api/v1/branches?q=norte&limit=5");
    expect(buildTargetUrl(API, ["..", "etc"], "")).toBeNull();
    expect(buildTargetUrl(API, ["http:", "", "evil.test"], "")).toBeNull();
  });
});

describe("proxy: rutas de transferencia de documentos", () => {
  it("clasifica solo la subida y la descarga de documentos", () => {
    expect(transferKind("POST", ["documents", "files"])).toBe("upload");
    expect(transferKind("post", ["documents", "files", "0190", "versions"])).toBe("upload");
    expect(transferKind("GET", ["documents", "files", "0190", "versions", "2", "content"])).toBe("download");
  });

  it("el resto de rutas y métodos conserva el comportamiento normal", () => {
    for (const [method, segments] of [
      ["GET", ["documents", "files"]],
      ["GET", ["documents", "files", "0190"]],
      ["PUT", ["documents", "files"]],
      ["DELETE", ["documents", "files", "0190", "versions", "1", "content"]],
      ["POST", ["documents", "files", "0190"]],
      ["POST", ["documents", "files", "0190", "versions", "1"]],
      ["POST", ["documents", "policy"]],
      ["PUT", ["documents", "policy"]],
      ["POST", ["attachments"]],
      ["GET", ["documents", "files", "0190", "versions", "x", "content"]],
      ["GET", ["documents", "files", "0190", "versions", "1", "otro"]],
      ["POST", ["settings", "documents", "files"]],
    ] as const) {
      expect(transferKind(method, segments), `${method} ${segments.join("/")}`).toBeNull();
    }
  });

  it("solo las rutas de transferencia reenvían content-disposition", () => {
    const source = new Headers({ "content-disposition": "attachment; filename*=UTF-8''a.pdf", "content-type": "application/octet-stream", cookie: "x=1" });
    expect(filterRequestHeaders(source).get("content-disposition")).toBeNull();
    const transfer = filterRequestHeaders(source, true);
    expect(transfer.get("content-disposition")).toBe("attachment; filename*=UTF-8''a.pdf");
    expect(transfer.get("content-type")).toBe("application/octet-stream");
    expect(transfer.get("cookie")).toBeNull();

    const upstream = new Headers({ "content-disposition": "attachment", "x-content-type-options": "nosniff", "content-length": "10", "set-cookie": "a=b", "content-type": "application/pdf" });
    expect(filterResponseHeaders(upstream).get("content-disposition")).toBeNull();
    expect(filterResponseHeaders(upstream).get("content-length")).toBeNull();
    const download = filterResponseHeaders(upstream, undefined, true);
    expect(download.get("content-disposition")).toBe("attachment");
    expect(download.get("x-content-type-options")).toBe("nosniff");
    expect(download.get("content-length")).toBe("10");
    expect(download.get("content-type")).toBe("application/pdf");
    expect(download.get("set-cookie")).toBeNull();
  });

  it("identifica las rutas documents/files que saltan proxy.ts", () => {
    expect(isDocumentFilesRoute(["documents", "files"])).toBe(true);
    expect(isDocumentFilesRoute(["documents", "files", "x", "versions", "1", "content"])).toBe(true);
    expect(isDocumentFilesRoute(["documents", "policy"])).toBe(false);
    expect(isDocumentFilesRoute(["attachments"])).toBe(false);
  });

  it("el CSRF se mantiene en la subida (POST) y no aplica a la descarga (GET)", () => {
    expect(checkCsrf("POST", new Headers({ origin: "http://evil.example.test", "x-sigap-csrf": "1" }), ORIGIN)).toEqual({ ok: false, reason: "origin" });
    expect(checkCsrf("POST", new Headers({ origin: ORIGIN }), ORIGIN)).toEqual({ ok: false, reason: "header" });
    expect(checkCsrf("GET", new Headers(), ORIGIN)).toEqual({ ok: true });
  });
});

async function drain(stream: ReadableStream<Uint8Array>): Promise<number> {
  const reader = stream.getReader();
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return total;
    total += value.byteLength;
  }
}

function sourceOf(...sizes: number[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const size of sizes) controller.enqueue(new Uint8Array(size));
      controller.close();
    },
  });
}

describe("proxy: límite de transferencia en streaming", () => {
  it("deja pasar hasta el límite exacto", async () => {
    expect(await drain(sourceOf(4, 6).pipeThrough(limitStream(10)))).toBe(10);
  });

  it("aborta con TransferLimitError al superarlo, sin acumular", async () => {
    await expect(drain(sourceOf(4, 4, 4).pipeThrough(limitStream(10)))).rejects.toBeInstanceOf(TransferLimitError);
    await expect(drain(sourceOf(11).pipeThrough(limitStream(10)))).rejects.toBeInstanceOf(TransferLimitError);
  });
});

describe("matcher de proxy.ts", () => {
  it("excluye documents/files (el proxy truncaría cuerpos de más de 10 MB) y conserva el resto", async () => {
    const { config } = await import("../proxy");
    const matcher = config.matcher[0];
    if (!matcher) throw new Error("sin matcher");
    const source = typeof matcher === "string" ? matcher : matcher.source;
    const regex = new RegExp(`^${source}$`);
    expect(regex.test("/bff/api/documents/files")).toBe(false);
    expect(regex.test("/bff/api/documents/files/0190/versions/1/content")).toBe(false);
    expect(regex.test("/bff/api/documents/files-otro")).toBe(true); // solo el segmento exacto
    expect(regex.test("/bff/api/documents/policy")).toBe(true);
    expect(regex.test("/bff/api/attachments")).toBe(true);
    expect(regex.test("/bandeja")).toBe(true);
    expect(regex.test("/_next/static/x.js")).toBe(false);
  });
});

describe("proxy: plazo por inactividad de las transferencias", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("aborta con TimeoutError tras el plazo sin actividad", () => {
    vi.useFakeTimers();
    const idle = idleTimeout(1000);
    vi.advanceTimersByTime(999);
    expect(idle.signal.aborted).toBe(false);
    vi.advanceTimersByTime(1);
    expect(idle.signal.aborted).toBe(true);
    expect((idle.signal.reason as DOMException).name).toBe("TimeoutError");
  });

  it("la actividad reinicia el plazo: una transferencia larga pero constante no se corta", () => {
    vi.useFakeTimers();
    const idle = idleTimeout(1000);
    for (let i = 0; i < 10; i += 1) {
      vi.advanceTimersByTime(900);
      idle.touch();
    }
    expect(idle.signal.aborted).toBe(false); // 9 s en total, más que el plazo
    vi.advanceTimersByTime(1000);
    expect(idle.signal.aborted).toBe(true);
  });

  it("stop() lo desactiva", () => {
    vi.useFakeTimers();
    const idle = idleTimeout(1000);
    idle.stop();
    vi.advanceTimersByTime(60_000);
    expect(idle.signal.aborted).toBe(false);
  });

  it("limitStream avisa de cada bloque para reiniciar el plazo", async () => {
    let touches = 0;
    await drain(sourceOf(2, 3, 4).pipeThrough(limitStream(100, () => (touches += 1))));
    expect(touches).toBe(3);
  });
});
