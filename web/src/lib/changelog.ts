/** Interpreta el CHANGELOG (Keep a Changelog) para la página /novedades. Solo lectura. */

export interface ChangelogSection {
  title: string;
  items: string[];
}

export interface ChangelogRelease {
  version: string;
  /** Fecha ISO (AAAA-MM-DD) o null si el encabezado no la trae (p. ej. «Unreleased»). */
  date: string | null;
  sections: ChangelogSection[];
}

const RELEASE = /^## \[([^\]]+)\](?:\s*-\s*(\d{4}-\d{2}-\d{2}))?\s*$/;

export function parseChangelog(markdown: string): ChangelogRelease[] {
  const releases: ChangelogRelease[] = [];
  let release: ChangelogRelease | null = null;
  let section: ChangelogSection | null = null;
  let item: string | null = null;
  const flush = () => {
    if (item !== null && section) section.items.push(item);
    item = null;
  };
  for (const raw of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const releaseMatch = RELEASE.exec(raw);
    if (releaseMatch) {
      flush();
      release = { version: releaseMatch[1] ?? "", date: releaseMatch[2] ?? null, sections: [] };
      releases.push(release);
      section = null;
      continue;
    }
    if (!release) continue;
    if (raw.startsWith("### ")) {
      flush();
      section = { title: raw.slice(4).trim(), items: [] };
      release.sections.push(section);
      continue;
    }
    if (!section) continue;
    if (raw.startsWith("- ")) {
      flush();
      item = raw.slice(2).trim();
    } else if (raw.trim() && item !== null && raw.startsWith("  ")) {
      item += ` ${raw.trim()}`; // continuación de una viñeta
    } else if (!raw.trim()) {
      flush();
    }
  }
  flush();
  return releases.filter((r) => r.sections.some((s) => s.items.length > 0));
}

/** Parte un texto en trozos normales y de código (`...`) para presentarlo sin HTML crudo. */
export function splitInlineCode(text: string): Array<{ code: boolean; text: string }> {
  return text
    .split(/(`[^`]+`)/)
    .filter((part) => part.length > 0)
    .map((part) => (part.length > 1 && part.startsWith("`") && part.endsWith("`") ? { code: true, text: part.slice(1, -1) } : { code: false, text: part }));
}
