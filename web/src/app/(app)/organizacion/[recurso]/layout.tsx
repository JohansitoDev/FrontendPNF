import { notFound } from "next/navigation";

import { ORGANIZATION_RESOURCES } from "@/lib/organization";

/** Valida el recurso fuera de `loading.tsx` para que uno inexistente responda 404 real y no 200. */
export default async function OrganizationLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ recurso: string }>;
}) {
  const { recurso } = await params;
  if (!(ORGANIZATION_RESOURCES as readonly string[]).includes(recurso)) notFound();
  return children;
}
