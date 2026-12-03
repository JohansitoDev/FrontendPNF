import type { Metadata } from "next";

import { RoleNewPage } from "@/components/iam/role-new-page";

export const metadata: Metadata = { title: "Nuevo rol" };

export default function Page() {
  return <RoleNewPage />;
}
