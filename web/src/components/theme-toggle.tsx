"use client";

import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { persistTheme, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const OPTIONS: Array<{ value: Theme; label: string; Icon: LucideIcon }> = [
  { value: "light", label: "Claro", Icon: Sun },
  { value: "dark", label: "Oscuro", Icon: Moon },
  { value: "system", label: "Sistema", Icon: Monitor },
];

/** Conmutador claro/oscuro/sistema. Guarda la cookie `sigap_theme`; el servidor la lee en cada carga. */
export function ThemeToggle({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState<Theme>(initial);

  function choose(next: Theme) {
    persistTheme(next);
    setTheme(next);
  }

  return (
    <div role="group" aria-label="Tema de color" className="inline-flex rounded-md border border-input bg-background p-0.5">
      {OPTIONS.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={theme === value}
          onClick={() => choose(value)}
          className={cn(
            "inline-flex min-h-9 items-center gap-1.5 rounded px-2.5 text-sm font-medium transition-colors",
            theme === value ? "bg-primary text-primary-foreground" : "hover:bg-muted",
          )}
        >
          <Icon aria-hidden="true" className="size-4" />
          <span className="sr-only sm:not-sr-only">{label}</span>
        </button>
      ))}
    </div>
  );
}
