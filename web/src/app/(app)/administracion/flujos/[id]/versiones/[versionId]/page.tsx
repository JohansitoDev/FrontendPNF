import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { VersionView } from "@/components/workflow/version-view";
import { UUID_PATTERN } from "@/lib/ids";

export const metadata: Metadata = { title: "Versión del flujo" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string; versionId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id, versionId } = await params;
  if (!UUID_PATTERN.test(id) || !UUID_PATTERN.test(versionId)) notFound();
  return <VersionView definitionId={id} versionId={versionId} searchParams={await searchParams} />;
}
