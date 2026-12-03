import type { Metadata } from "next";

import { SettingsPage, settingsTitle } from "@/components/settings/settings-page";

export async function generateMetadata({ params }: { params: Promise<{ recurso: string }> }): Promise<Metadata> {
  const { recurso } = await params;
  return { title: settingsTitle(recurso) };
}

export default async function Page({ params }: { params: Promise<{ recurso: string }> }) {
  const { recurso } = await params;
  return <SettingsPage slug={recurso} />;
}
