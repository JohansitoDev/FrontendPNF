import { notFound } from "next/navigation";

import { UUID_PATTERN } from "@/lib/ids";

/**
 * Valida el parámetro fuera de la frontera de `loading.tsx`: así un identificador inválido responde
 * 404 real (con el esqueleto el estado de la respuesta ya se envió como 200 al llegar a la página).
 */
export default async function TaskLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();
  return children;
}
