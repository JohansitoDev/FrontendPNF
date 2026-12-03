import type { Metadata } from "next";

import { ResourceDetailPage } from "@/components/admin/resource-pages";
import { findResource } from "@/lib/admin-resources";

export async function generateMetadata({ params }: { params: Promise<{ recurso: string }> }): Promise<Metadata> {
  const { recurso } = await params;
  const def = findResource("organizacion", recurso);
  return { title: def ? `Detalle: ${def.singular}` : "Detalle" };
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ recurso: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { recurso, id } = await params;
  return <ResourceDetailPage group="organizacion" slug={recurso} id={id} searchParams={await searchParams} />;
}
