import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { UserDetail } from "@/components/iam/user-detail";
import { UUID_PATTERN } from "@/lib/ids";

export const metadata: Metadata = { title: "Detalle del usuario" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();
  return <UserDetail id={id} />;
}
