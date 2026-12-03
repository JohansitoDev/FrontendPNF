import { SearchX } from "lucide-react";
import Link from "next/link";

import { ListFilters, type FilterSelect } from "@/components/admin/list-filters";
import { Pager } from "@/components/pager";
import { ProblemView } from "@/components/problem-view";
import { Badge } from "@/components/ui/badge";
import { Table, TableCell, TableHead, TableRow } from "@/components/ui/table";
import { listUsers } from "@/lib/iam-data";
import { parseCursor, parseHistory, parseSearch } from "@/lib/filters";
import { formatDateTime } from "@/lib/format";
import { USER_STATUS_LABELS } from "@/lib/iam";

type RawParams = Record<string, string | string[] | undefined>;

const BASE = "/administracion/usuarios";
const PAGE_SIZE = 20;

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Listado paginado de usuarios con búsqueda, estado y «pendientes de asignar» (`unassigned` de la API: sin institución). */
export async function UsersList({ searchParams }: { searchParams: RawParams }) {
  const search = parseSearch(searchParams.q);
  const cursor = parseCursor(searchParams.cursor);
  const history = parseHistory(searchParams.prev);
  const statusRaw = one(searchParams.status);
  const status = statusRaw === "active" || statusRaw === "disabled" ? statusRaw : undefined;
  const unassignedRaw = one(searchParams.unassigned);
  const unassigned = unassignedRaw === "true" ? true : unassignedRaw === "false" ? false : undefined;

  const result = await listUsers({
    limit: PAGE_SIZE,
    ...(search ? { q: search } : {}),
    ...(cursor ? { cursor } : {}),
    ...(status ? { status } : {}),
    ...(unassigned !== undefined ? { unassigned } : {}),
  });

  const selects: FilterSelect[] = [
    {
      name: "status",
      label: "Estado",
      value: status ?? "",
      options: [
        { value: "", label: "Todos" },
        { value: "active", label: "Activos" },
        { value: "disabled", label: "Deshabilitados" },
      ],
    },
    {
      name: "unassigned",
      label: "Institución",
      value: unassigned === undefined ? "" : String(unassigned),
      options: [
        { value: "", label: "Todos" },
        { value: "true", label: "Pendientes de asignar (sin institución)" },
        { value: "false", label: "Con institución" },
      ],
    },
  ];
  const filtered = Boolean(search || status || unassigned !== undefined);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Usuarios</h1>
      <p className="max-w-3xl text-sm text-muted-foreground">
        Los usuarios se crean solos al iniciar sesión por primera vez (JIT). Un usuario nuevo no tiene institución ni roles hasta que se le asigna un rol.
      </p>
      <ListFilters key={JSON.stringify([status, unassigned])} basePath={BASE} initial={search ?? ""} title="Usuarios" selects={selects} />
      {!result.ok ? (
        <ProblemView problem={result.problem} returnTo={BASE} />
      ) : result.data.items.length === 0 ? (
        <div role="status" className="flex items-start gap-3 rounded-md border border-border bg-muted p-4 text-sm" data-testid="sin-resultados">
          <SearchX aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <p className="font-semibold">{filtered ? "No hay usuarios con esos filtros." : "No hay usuarios todavía."}</p>
        </div>
      ) : (
        <>
          <p role="status" className="text-sm text-muted-foreground" data-testid="contador-resultados">
            {result.data.items.length === 1 ? "1 usuario en esta página" : `${result.data.items.length} usuarios en esta página`}
            {result.data.nextCursor ? " (hay más páginas)" : ""}
          </p>
          <Table>
            <caption className="sr-only">Usuarios</caption>
            <thead role="rowgroup">
              <TableRow>
                {["Nombre", "Correo", "Estado", "Institución", "Último acceso"].map((h) => (
                  <TableHead key={h}>{h}</TableHead>
                ))}
              </TableRow>
            </thead>
            <tbody role="rowgroup">
              {result.data.items.map((user) => (
                <TableRow key={user.id}>
                  <TableCell label="Nombre">
                    <Link href={`${BASE}/${user.id}`} className="text-primary underline underline-offset-2">
                      {user.display_name}
                    </Link>
                  </TableCell>
                  <TableCell label="Correo">{user.email ?? "—"}</TableCell>
                  <TableCell label="Estado">
                    <Badge variant={user.status === "active" ? "success" : "warning"}>{USER_STATUS_LABELS[user.status] ?? user.status}</Badge>
                  </TableCell>
                  <TableCell label="Institución">{user.institution_id ? "Asignado" : "Pendiente de asignar"}</TableCell>
                  <TableCell label="Último acceso">{formatDateTime(user.last_login_at)}</TableCell>
                </TableRow>
              ))}
            </tbody>
          </Table>
          <Pager
            basePath={BASE}
            query={{ q: search, status, unassigned: unassigned === undefined ? undefined : String(unassigned) }}
            cursor={cursor}
            history={history}
            nextCursor={result.data.nextCursor}
          />
        </>
      )}
    </div>
  );
}
