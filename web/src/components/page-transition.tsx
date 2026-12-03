"use client";

import { usePathname } from "next/navigation";

/** Entrada breve al cambiar de página (CSS `sigap-enter`; se desactiva con prefers-reduced-motion). */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="sigap-enter">
      {children}
    </div>
  );
}
