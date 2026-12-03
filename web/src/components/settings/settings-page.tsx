import { notFound } from "next/navigation";

import { DocumentsPolicyForm } from "@/components/settings/documents-policy-form";
import { RoundingForm } from "@/components/settings/rounding-form";
import { ConfigManager } from "@/components/settings/config-manager";
import { AccessDenied, ProblemView } from "@/components/problem-view";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { getMyPermissions } from "@/lib/api";
import { OFFICIAL_SOURCE_WARNING, ROUNDING_PERMISSION, findSettingsResource, settingsPermissions } from "@/lib/settings";
import { documentPermissions } from "@/lib/documents";
import { getDocumentPolicy, getRoundingPolicy, listSettings } from "@/lib/settings-data";

export const ROUNDING_SLUG = "redondeo";
export const ROUNDING_TITLE = "Redondeo";
export const DOCUMENTS_SLUG = "documentos";
export const DOCUMENTS_TITLE = "Documentos";
const BASE = "/administracion/configuracion";

export function settingsTitle(slug: string): string {
  if (slug === ROUNDING_SLUG) return ROUNDING_TITLE;
  if (slug === DOCUMENTS_SLUG) return DOCUMENTS_TITLE;
  return findSettingsResource(slug)?.title ?? "Configuración";
}

function Warning() {
  return (
    <Alert role="note" data-testid="aviso-fuente-oficial">
      <AlertTitle>Fuente oficial requerida</AlertTitle>
      <p>{OFFICIAL_SOURCE_WARNING}</p>
    </Alert>
  );
}

/** Pantallas de Configuración: formatos de código, monedas, tasas de impuesto y redondeo. */
export async function SettingsPage({ slug }: { slug: string }) {
  const resource = findSettingsResource(slug);
  if (!resource && slug !== ROUNDING_SLUG && slug !== DOCUMENTS_SLUG) notFound();
  const permissions = await getMyPermissions();
  const grants = permissions.ok ? permissions.data.grants : [];
  if (slug === DOCUMENTS_SLUG) return <DocumentsSettings grants={grants} />;
  const can = settingsPermissions(resource?.permission ?? ROUNDING_PERMISSION, grants);
  if (!can.read) return <AccessDenied />;

  if (!resource) {
    const rounding = await getRoundingPolicy();
    return (
      <div className="max-w-3xl space-y-4">
        <h1 className="text-2xl font-semibold">Política de redondeo</h1>
        <p className="text-sm text-muted-foreground">
          Define cómo se redondean los importes calculados (impuestos y totales) y si el redondeo se aplica a cada línea o solo al total. No hay valor por defecto.
        </p>
        <Warning />
        {!rounding.ok ? (
          <ProblemView problem={rounding.problem} returnTo={`${BASE}/${ROUNDING_SLUG}`} />
        ) : (
          <RoundingForm policy={rounding.data.policy} etag={rounding.data.etag} canManage={can.manage} />
        )}
      </div>
    );
  }

  const result = await listSettings(resource);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{resource.title}</h1>
      <p className="max-w-3xl text-sm text-muted-foreground">{resource.intro}</p>
      <Warning />
      {!result.ok ? (
        <ProblemView problem={result.problem} returnTo={`${BASE}/${resource.slug}`} />
      ) : (
        <ConfigManager
          slug={resource.slug}
          items={result.data.items}
          hasMore={result.data.nextCursor !== null}
          canManage={can.manage}
          year={new Date().getFullYear()}
        />
      )}
    </div>
  );
}

async function DocumentsSettings({ grants }: { grants: ReadonlyArray<{ permission: string; scope_type: string }> }) {
  const can = documentPermissions(grants);
  if (!can.readPolicy) return <AccessDenied />;
  const result = await getDocumentPolicy();
  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">Política de documentos</h1>
      <p className="text-sm text-muted-foreground">
        Define el tamaño máximo, los tipos de archivo permitidos y si se pueden descargar archivos sin escanear. No hay valores por defecto: sin política no se puede subir ningún archivo.
      </p>
      <Warning />
      {!result.ok ? (
        <ProblemView problem={result.problem} returnTo={`${BASE}/${DOCUMENTS_SLUG}`} />
      ) : (
        <DocumentsPolicyForm policy={result.data.policy} etag={result.data.etag} canManage={can.managePolicy} />
      )}
    </div>
  );
}
