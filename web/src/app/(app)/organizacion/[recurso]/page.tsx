import type { Metadata } from "next";

import { ResourceList, resourceTitle } from "@/components/admin/resource-list";

export async function generateMetadata({ params }: { params: Promise<{ recurso: string }> }): Promise<Metadata> {
  const { recurso } = await params;
  return { title: resourceTitle("organizacion", recurso) };
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ recurso: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { recurso } = await params;
  return <ResourceList group="organizacion" slug={recurso} searchParams={await searchParams} />;
}
