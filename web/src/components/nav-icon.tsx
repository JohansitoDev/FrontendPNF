import { Bookmark, Building2, Calculator, Coins, FileText, Hash, Home, Inbox, Layers, MapPin, Network, Package, Percent, Ruler, ScrollText, ShieldCheck, Tags, User, UserCog, Users, Workflow, type LucideIcon } from "lucide-react";

import type { MenuIcon } from "@/lib/menu";

const ICONS: Record<MenuIcon, LucideIcon> = {
  home: Home,
  user: User,
  building: Building2,
  network: Network,
  "map-pin": MapPin,
  users: Users,
  inbox: Inbox,
  tags: Tags,
  layers: Layers,
  ruler: Ruler,
  bookmark: Bookmark,
  package: Package,
  "user-cog": UserCog,
  shield: ShieldCheck,
  scroll: ScrollText,
  workflow: Workflow,
  hash: Hash,
  coins: Coins,
  percent: Percent,
  calculator: Calculator,
  "file-text": FileText,
};

/** Icono decorativo del menú: el texto del enlace siempre acompaña. */
export function NavIcon({ name, className }: { name: MenuIcon; className?: string }) {
  const Icon = ICONS[name];
  return <Icon aria-hidden="true" className={className ?? "size-4 shrink-0"} />;
}
