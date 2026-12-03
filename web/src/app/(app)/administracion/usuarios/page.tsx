import type { Metadata } from "next";

import { UsersList } from "@/components/iam/users-list";

export const metadata: Metadata = { title: "Usuarios" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <UsersList searchParams={await searchParams} />;
}
