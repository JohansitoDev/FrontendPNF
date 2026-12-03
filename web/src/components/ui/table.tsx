import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Tabla responsiva: en pantallas < 768 px cada fila pasa a tarjeta (CSS en globals.css) y cada celda
 * muestra su encabezado desde `data-label`. Los roles ARIA explícitos conservan la semántica de
 * tabla cuando el CSS cambia el `display`.
 */
export function Table({ className, ...props }: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="w-full overflow-x-auto rounded-md border border-border">
      <table role="table" className={cn("sigap-stack w-full caption-top text-left text-sm", className)} {...props} />
    </div>
  );
}

export function TableHead({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return <th scope="col" role="columnheader" className={cn("bg-muted px-3 py-2 font-semibold", className)} {...props} />;
}

export function TableCell({
  className,
  label,
  ...props
}: React.TdHTMLAttributes<HTMLTableCellElement> & { label?: string }) {
  return <td role="cell" data-label={label ?? ""} className={cn("border-t border-border px-3 py-2 align-top", className)} {...props} />;
}

export function TableRow(props: React.HTMLAttributes<HTMLTableRowElement>) {
  return <tr role="row" {...props} />;
}
