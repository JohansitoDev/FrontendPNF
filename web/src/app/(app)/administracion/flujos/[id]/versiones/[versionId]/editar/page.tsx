import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { VersionEditPage } from "@/components/workflow/version-edit-page";
import { UUID_PATTERN } from "@/lib/ids";

export const metadata: Metadata = { title: "Editar borrador" };

export default async function Page({ params }: { params: Promise<{ id: string; versionId: string }> }) {
  const { id, versionId } = await params;
  if (!UUID_PATTERN.test(id) || !UUID_PATTERN.test(versionId)) notFound();
  return <VersionEditPage definitionId={id} versionId={versionId} />;
}
