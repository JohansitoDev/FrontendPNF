import type { Metadata } from "next";

export const metadata: Metadata = { title: "Error de autenticación" };

const MESSAGES: Record<string, string> = {
  proveedor: "El proveedor de identidad no está disponible. Intente de nuevo en unos minutos.",
  transaccion: "El intento de inicio de sesión expiró o no es válido. Inicie sesión de nuevo.",
  autenticacion: "No se pudo completar el inicio de sesión. Inicie sesión de nuevo.",
};

export default async function AuthErrorPage({ searchParams }: { searchParams: Promise<{ motivo?: string }> }) {
  const { motivo } = await searchParams;
  const message = (motivo && MESSAGES[motivo]) || "No se pudo iniciar sesión.";
  return (
    <main id="contenido" className="mx-auto max-w-xl p-8">
      <h1 className="mb-3 text-2xl font-semibold">No se pudo iniciar sesión</h1>
      <p role="alert" className="mb-4">
        {message}
      </p>
      <a href="/auth/login" className="font-medium text-primary underline underline-offset-2">
        Intentar de nuevo
      </a>
    </main>
  );
}
