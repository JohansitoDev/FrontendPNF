import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DefinitionDetail } from "@/components/workflow/definition-detail";
import { UUID_PATTERN } from "@/lib/ids";

export const metadata: Metadata = { title: "Detalle del flujo" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();
  return <DefinitionDetail id={id} />;
}
