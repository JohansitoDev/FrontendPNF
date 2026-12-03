"use client";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main id="contenido" className="mx-auto max-w-xl p-8">
      <h1 className="mb-3 text-2xl font-semibold">No se pudo completar la solicitud</h1>
      <p role="alert" className="mb-4">
        El servicio no está disponible en este momento (por ejemplo, el proveedor de identidad no responde).
        Su sesión se conserva; intente de nuevo en unos segundos.
      </p>
      <button
        type="button"
        onClick={reset}
        className="min-h-10 rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-muted"
      >
        Reintentar
      </button>
    </main>
  );
}
