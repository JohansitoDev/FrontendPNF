"use client";

import { useEffect, useRef, useState } from "react";

import { usePrefersReducedMotion } from "@/lib/use-reduced-motion";

const DURATION_MS = 700;

/**
 * Cifra que cuenta hasta su valor (decorativo). Con `prefers-reduced-motion` muestra el valor final
 * de inmediato. Lectores de pantalla: la cifra animada es `aria-hidden` y el valor final va en un
 * texto solo para ellos. El valor lo calcula siempre el servidor.
 */
export function CountUp({ value, testId }: { value: number; testId?: string }) {
  const reduced = usePrefersReducedMotion();
  const [display, setDisplay] = useState(value);
  const from = useRef(0);

  useEffect(() => {
    if (reduced) return;
    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const tick = (time: number) => {
      const progress = Math.min(1, (time - start) / DURATION_MS);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(origin + (value - origin) * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
      else from.current = value;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, reduced]);

  const shown = reduced ? value : display;
  return (
    <>
      <span aria-hidden="true" data-testid={testId} data-value={value} className="tabular-nums">
        {shown}
      </span>
      <span className="sr-only">{value}</span>
    </>
  );
}
