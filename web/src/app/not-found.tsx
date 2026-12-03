import Link from "next/link";

export default function NotFound() {
  return (
    <main id="contenido" className="mx-auto max-w-xl p-8">
      <h1 className="mb-3 text-2xl font-semibold">Página no encontrada</h1>
      <Link href="/" className="font-medium text-primary underline underline-offset-2">
        Ir al inicio
      </Link>
    </main>
  );
}
