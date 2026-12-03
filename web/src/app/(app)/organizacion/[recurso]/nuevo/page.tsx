import type { Metadata } from "next";

import { ResourceNewPage } from "@/components/admin/resource-pages";
import { findResource } from "@/lib/admin-resources";

export async function generateMetadata({ params }: { params: Promise<{ recurso: string }> }): Promise<Metadata> {
  const { recurso } = await params;
  return { title: findResource("organizacion", recurso)?.newLabel ?? "Nuevo registro" };
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ recurso: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { recurso } = await params;
  return <ResourceNewPage group="organizacion" slug={recurso} searchParams={await searchParams} />;
}
