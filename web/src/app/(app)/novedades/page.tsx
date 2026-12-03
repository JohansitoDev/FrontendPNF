import type { Metadata } from "next";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CHANGELOG_MARKDOWN } from "@/content/changelog.generated";
import { parseChangelog, splitInlineCode } from "@/lib/changelog";
import { APP_VERSION } from "@/lib/version";

export const metadata: Metadata = { title: "Novedades" };

const DATE = new Intl.DateTimeFormat("es-DO", { timeZone: "UTC", dateStyle: "long" });

function Inline({ text }: { text: string }) {
  return (
    <>
      {splitInlineCode(text).map((part, index) =>
        part.code ? (
          <code key={index} className="rounded bg-muted px-1 py-0.5 text-xs">
            {part.text}
          </code>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}

/** El changelog entra en el build como cadena generada (scripts/sync-changelog.mjs), sin leer archivos en ejecución. */
export default function NewsPage() {
  const releases = parseChangelog(CHANGELOG_MARKDOWN);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Novedades</h1>
        <p className="text-sm text-muted-foreground">
          Versión actual: <strong data-testid="version-actual">{APP_VERSION}</strong>
        </p>
      </div>
      {releases.map((release) => (
        <Card key={release.version} data-testid={`version-${release.version}`}>
          <CardHeader>
            <CardTitle>
              Versión {release.version}
              {release.date ? (
                <span className="ml-2 text-sm font-normal text-muted-foreground">
                  · <time dateTime={release.date}>{DATE.format(new Date(`${release.date}T00:00:00Z`))}</time>
                </span>
              ) : null}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {release.sections.map((section) => (
              <section key={section.title} aria-label={`${section.title} en ${release.version}`}>
                <h3 className="mb-1 font-medium">{section.title}</h3>
                <ul className="list-disc space-y-1 pl-5 text-sm">
                  {section.items.map((item, index) => (
                    <li key={index}>
                      <Inline text={item} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
