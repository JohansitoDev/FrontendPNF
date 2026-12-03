import type { Metadata } from "next";

import { DefinitionNewPage } from "@/components/workflow/definition-new-page";

export const metadata: Metadata = { title: "Nuevo flujo de aprobación" };

export default function Page() {
  return <DefinitionNewPage />;
}
