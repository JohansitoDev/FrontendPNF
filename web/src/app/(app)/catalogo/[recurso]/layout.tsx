import { notFound } from "next/navigation";

import { findResource } from "@/lib/admin-resources";

/** Valida el recurso fuera de `loading.tsx` para que uno inexistente responda 404 real y no 200. */
export default async function CatalogLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ recurso: string }>;
}) {
  const { recurso } = await params;
  if (!findResource("catalogo", recurso)) notFound();
  return children;
}
