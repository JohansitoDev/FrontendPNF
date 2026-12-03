import type { Metadata } from "next";

import { DefinitionsList } from "@/components/workflow/definitions-list";

export const metadata: Metadata = { title: "Flujos de aprobación" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <DefinitionsList searchParams={await searchParams} />;
}
