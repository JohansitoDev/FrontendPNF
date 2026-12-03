import type { Metadata } from "next";
import Link from "next/link";

import { Alert, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableCell, TableHead, TableRow } from "@/components/ui/table";
import { MENU } from "@/lib/menu";
import { findResource } from "@/lib/admin-resources";

type PreviewPageProps = {
  params: Promise<{ slug: string[] }>;
};

const SETTINGS_TITLES: Record<string, string> = {
  "formatos-de-codigo": "Formatos de código",
  monedas: "Monedas",
  impuestos: "Tasas de impuesto",
  redondeo: "Redondeo",
  documentos: "Documentos",
};

const NEW_TITLES: Record<string, string> = {
  "/administracion/usuarios": "Nuevo usuario",
  "/administracion/roles": "Nuevo rol",
  "/administracion/flujos": "Nuevo flujo de aprobación",
  "/bandeja": "Nueva solicitud",
};

function titleFor(path: string): string {
  const item = MENU.flatMap((section) => section.items).find((link) => link.href === path);
  if (item) return item.label;
  if (path === "/novedades") return "Novedades";
  const setting = path.split("/").at(-1);
  if (setting && SETTINGS_TITLES[setting]) return SETTINGS_TITLES[setting];
  return "Vista de demostración";
}

export async function generateMetadata({ params }: PreviewPageProps): Promise<Metadata> {
  const { slug } = await params;
  return { title: titleFor(`/${slug.join("/")}`) };
}

export default async function PreviewPage({ params }: PreviewPageProps) {
  const { slug } = await params;
  const path = `/${slug.join("/")}`;
  const isNew = path.endsWith("/nuevo");
  const isKnownPath =
    MENU.flatMap((section) => section.items).some((item) => item.href === path) ||
    path === "/novedades" ||
    Boolean(SETTINGS_TITLES[path.split("/").at(-1) ?? ""]);
  const isDetail = !isNew && !isKnownPath;
  const resourcePath = isNew || isDetail ? path.split("/").slice(0, -1).join("/") : path;
  const [, group, resourceSlug] = resourcePath.split("/");
  const resource =
    (group === "catalogo" || group === "organizacion") && resourceSlug
      ? findResource(group, resourceSlug)
      : undefined;
  const title = titleFor(resourcePath);
  const heading = isNew
    ? resource?.newLabel ?? NEW_TITLES[resourcePath] ?? `Nuevo: ${title.toLowerCase()}`
    : isDetail
      ? `Detalle: ${title}`
      : title;
  const baseHref = resource ? `/preview/${resource.group}/${resource.slug}` : `/preview${resourcePath}`;
  const canCreate = Boolean(
    resource || NEW_TITLES[resourcePath],
  );

  const rows = resource?.slug === "empleados"
    ? [
        ["EMP-001", "Ana Ejemplo", "ana.ejemplo@demo.test", "Activo"],
        ["EMP-002", "Luis Muestra", "luis.muestra@demo.test", "Activo"],
        ["EMP-003", "Carla Prueba", "carla.prueba@demo.test", "Inactivo"],
      ]
    : resource
      ? [
          [`${resource.slug.slice(0, 3).toUpperCase()}-001`, `Ejemplo de ${resource.singular}`, "Activo", "03 dic 2026"],
          [`${resource.slug.slice(0, 3).toUpperCase()}-002`, `Segundo ${resource.singular}`, "Activo", "02 dic 2026"],
          [`${resource.slug.slice(0, 3).toUpperCase()}-003`, `Tercer ${resource.singular}`, "Inactivo", "01 dic 2026"],
        ]
      : path.includes("bandeja")
        ? [
            ["SOL-2026-0142", "Solicitud de compra de equipos", "Pendiente", "Ana Ejemplo"],
            ["SOL-2026-0141", "Reposición de materiales", "En revisión", "Luis Muestra"],
            ["SOL-2026-0138", "Solicitud de mantenimiento", "Pendiente", "Carla Prueba"],
          ]
        : path.includes("auditoria")
          ? [
              ["03 dic 2026, 09:12", "Usuario inició sesión", "Ana Ejemplo", "Correcto"],
              ["03 dic 2026, 08:45", "Rol actualizado", "Luis Muestra", "Correcto"],
              ["02 dic 2026, 16:30", "Solicitud consultada", "Carla Prueba", "Correcto"],
            ]
          : path.includes("usuarios")
            ? [
                ["USR-001", "Ana Ejemplo", "ana.ejemplo@demo.test", "Activo"],
                ["USR-002", "Luis Muestra", "luis.muestra@demo.test", "Activo"],
                ["USR-003", "Carla Prueba", "carla.prueba@demo.test", "Pendiente"],
              ]
            : path.includes("flujos")
              ? [
                  ["FLU-COMPRA", "Aprobación de compras", "Publicado", "2 niveles"],
                  ["FLU-MANT", "Solicitud de mantenimiento", "Borrador", "1 nivel"],
                  ["FLU-ALM", "Salida de almacén", "Publicado", "1 nivel"],
                ]
              : [
                  ["Configuración general", "Valores institucionales", "Activo", "03 dic 2026"],
                  ["Parámetros", "Preferencias del sistema", "Activo", "02 dic 2026"],
                ];

  const columns = resource?.slug === "empleados"
    ? ["Código", "Nombre", "Correo institucional", "Estado"]
    : path.includes("bandeja")
      ? ["Solicitud", "Trámite", "Estado", "Solicitante"]
      : path.includes("auditoria")
        ? ["Fecha", "Evento", "Actor", "Resultado"]
        : path.includes("usuarios")
          ? ["Código", "Usuario", "Correo", "Estado"]
          : path.includes("flujos")
            ? ["Código", "Flujo de aprobación", "Estado", "Etapas"]
            : ["Código", "Nombre", "Estado", "Actualización"];

  if (isNew) {
    const fields = resource?.fields ?? [
      { name: "name", label: "Nombre", kind: "text" as const, required: true },
      { name: "description", label: "Descripción", kind: "textarea" as const },
    ];
    return (
      <div className="max-w-3xl space-y-6">
        <PageIntro title={heading} />
        <Card>
          <CardHeader>
            <CardTitle>Datos del registro</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-5 sm:grid-cols-2">
            {fields.map((field) => (
              <label key={field.name} className="space-y-1.5 text-sm">
                <span className="block font-medium">{field.label}{field.required ? " *" : ""}</span>
                {field.kind === "textarea" ? (
                  <textarea disabled rows={3} className="w-full rounded-md border border-input bg-muted px-3 py-2" />
                ) : (
                  <input
                    disabled
                    type={field.kind === "email" ? "email" : "text"}
                    placeholder={`Vista previa de ${field.label.toLowerCase()}`}
                    className="min-h-10 w-full rounded-md border border-input bg-muted px-3 py-2"
                  />
                )}
              </label>
            ))}
            <div className="flex gap-2 sm:col-span-2">
              <Button disabled>Guardar</Button>
              <Link href={baseHref} className="inline-flex min-h-10 items-center rounded-md border border-input px-4 py-2 text-sm">
                Cancelar
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageIntro title={heading} />
      {isDetail ? (
        <Card>
          <CardHeader>
            <CardTitle>Información del registro</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Detail label="Código" value={rows[0]?.[0] ?? "DEMO-001"} />
            <Detail label="Nombre" value={rows[0]?.[1] ?? title} />
            <Detail label="Estado" value="Activo" />
            <Detail label="Última actualización" value="03 dic 2026" />
            <Link href={baseHref} className="text-sm text-primary underline underline-offset-2 sm:col-span-2">
              Volver al listado
            </Link>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>{title}</CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">3 registros de muestra · datos ficticios</p>
            </div>
            {canCreate ? (
              <Link
                href={`${baseHref}/nuevo`}
                className="inline-flex min-h-10 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
              >
                {resource?.newLabel ?? "Nuevo"}
              </Link>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="block max-w-sm space-y-1.5 text-sm">
              <span className="font-medium">Buscar</span>
              <input
                disabled
                placeholder={`Buscar en ${title.toLowerCase()}`}
                className="min-h-10 w-full rounded-md border border-input bg-muted px-3 py-2"
              />
            </label>
            <Table>
              <thead>
                <TableRow>
                  {columns.map((column) => <TableHead key={column}>{column}</TableHead>)}
                </TableRow>
              </thead>
              <tbody>
                {rows.map((row, rowIndex) => (
                  <TableRow key={`${row[0]}-${rowIndex}`}>
                    {row.map((cell, cellIndex) => (
                      <TableCell key={`${cellIndex}-${cell}`} label={columns[cellIndex]}>
                        {cellIndex === 2 && cell === "Activo" ? <Badge variant="success">{cell}</Badge> : cell}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </tbody>
            </Table>
            <Link
              href={`${baseHref}/${encodeURIComponent(rows[0]?.[0] ?? "demo-001")}`}
              className="text-sm text-primary underline underline-offset-2"
            >
              Ver ejemplo de detalle
            </Link>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function PageIntro({ title }: { title: string }) {
  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-semibold uppercase tracking-wide text-primary">Vista previa local</p>
        <h1 className="mt-1 text-2xl font-semibold">{title}</h1>
      </div>
      <Alert role="status">
        <div>
          <AlertTitle>Datos de demostración</AlertTitle>
          <p>Esta pantalla sirve para revisar el diseño; los datos son ficticios y las acciones están desactivadas.</p>
        </div>
      </Alert>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium">{label}</p>
      <p className="text-sm text-muted-foreground">{value}</p>
    </div>
  );
}
