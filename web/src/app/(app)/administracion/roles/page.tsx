import type { Metadata } from "next";

import { RolesList } from "@/components/iam/roles-list";

export const metadata: Metadata = { title: "Roles" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <RolesList searchParams={await searchParams} />;
}
