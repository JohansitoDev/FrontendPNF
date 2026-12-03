import type { Metadata } from "next";

export const metadata: Metadata = { title: "Sesión cerrada" };

export default function SignedOutPage() {
  return (
    <main id="contenido" className="mx-auto max-w-xl p-8">
      <h1 className="mb-3 text-2xl font-semibold">Sesión cerrada</h1>
      <p className="mb-4">Su sesión se cerró correctamente.</p>
      <a href="/auth/login" className="font-medium text-primary underline underline-offset-2">
        Iniciar sesión de nuevo
      </a>
    </main>
  );
}
