import { Plus, SearchX } from "lucide-react";
import Link from "next/link";

import { ListFilters, type FilterSelect } from "@/components/admin/list-filters";
import { Pager } from "@/components/pager";
import { ProblemView } from "@/components/problem-view";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableCell, TableHead, TableRow } from "@/components/ui/table";
import { getMyPermissions } from "@/lib/api";
import { parseCursor, parseHistory, parseSearch } from "@/lib/filters";
import { permissionCountText } from "@/lib/iam";
import { listRoles } from "@/lib/iam-data";
import { ENTITY_STATUS_LABELS, groupPermissionCodes } from "@/lib/labels";
import { cn } from "@/lib/utils";

type RawParams = Record<string, string | string[] | undefined>;

const BASE = "/administracion/roles";
const PAGE_SIZE = 20;

/** Listado de roles con sus permisos agrupados por módulo (no hay edición ni baja de roles en la API). */
export async function RolesList({ searchParams }: { searchParams: RawParams }) {
  const search = parseSearch(searchParams.q);
  const cursor = parseCursor(searchParams.cursor);
  const history = parseHistory(searchParams.prev);
  const raw = Array.isArray(searchParams.status) ? searchParams.status[0] : searchParams.status;
  const status = raw === "active" || raw === "inactive" ? raw : undefined;

  const created = (Array.isArray(searchParams.creado) ? searchParams.creado[0] : searchParams.creado) === "1";
  const [result, permissions] = await Promise.all([
    listRoles({ limit: PAGE_SIZE, ...(search ? { q: search } : {}), ...(cursor ? { cursor } : {}), ...(status ? { status } : {}) }),
    getMyPermissions(),
  ]);
  const canCreate = permissions.ok && permissions.data.grants.some((g) => g.permission === "identity.role.create");
  const selects: FilterSelect[] = [
    {
      name: "status",
      label: "Estado",
      value: status ?? "",
      options: [
        { value: "", label: "Todos" },
        { value: "active", label: "Activos" },
        { value: "inactive", label: "Inactivos" },
      ],
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Roles</h1>
        {canCreate ? (
          <Link href={`${BASE}/nuevo`} className={cn(buttonVariants())} data-testid="boton-nuevo">
            <Plus aria-hidden="true" className="size-4" />
            Nuevo rol
          </Link>
        ) : null}
      </div>
      {created ? (
        <div role="status">
          <Alert variant="success" data-testid="aviso-exito">
            <AlertTitle>Rol creado.</AlertTitle>
          </Alert>
        </div>
      ) : null}
      <p className="max-w-3xl text-sm text-muted-foreground">
        Un rol agrupa permisos. Una vez creado no se edita ni se desactiva desde la aplicación. Los permisos de cada rol se consultan en su fila.
      </p>
      <ListFilters key={String(status)} basePath={BASE} initial={search ?? ""} title="Roles" selects={selects} />
      {!result.ok ? (
        <ProblemView problem={result.problem} returnTo={BASE} />
      ) : result.data.items.length === 0 ? (
        <div role="status" className="flex items-start gap-3 rounded-md border border-border bg-muted p-4 text-sm" data-testid="sin-resultados">
          <SearchX aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <p className="font-semibold">{search || status ? "No hay roles con esos filtros." : "No hay roles todavía."}</p>
        </div>
      ) : (
        <>
          <p role="status" className="text-sm text-muted-foreground" data-testid="contador-resultados">
            {result.data.items.length === 1 ? "1 rol en esta página" : `${result.data.items.length} roles en esta página`}
            {result.data.nextCursor ? " (hay más páginas)" : ""}
          </p>
          <Table>
            <caption className="sr-only">Roles</caption>
            <thead role="rowgroup">
              <TableRow>
                {["Código", "Nombre", "Estado", "Permisos"].map((h) => (
                  <TableHead key={h}>{h}</TableHead>
                ))}
              </TableRow>
            </thead>
            <tbody role="rowgroup">
              {result.data.items.map((role) => (
                <TableRow key={role.id} data-testid={`rol-${role.code}`}>
                  <TableCell label="Código">
                    <span className="font-mono">{role.code}</span>
                  </TableCell>
                  <TableCell label="Nombre">
                    {role.name}
                    {role.description ? <p className="text-xs text-muted-foreground">{role.description}</p> : null}
                  </TableCell>
                  <TableCell label="Estado">
                    <Badge variant={role.status === "active" ? "success" : "default"}>{ENTITY_STATUS_LABELS[role.status] ?? role.status}</Badge>
                  </TableCell>
                  <TableCell label="Permisos">
                    <details>
                      <summary className="cursor-pointer text-primary underline underline-offset-2">
                        {permissionCountText(role.permissions.length)}
                        <span className="sr-only"> del rol {role.code}</span>
                      </summary>
                      <div className="mt-2 space-y-3">
                        {groupPermissionCodes(role.permissions).map((group) => (
                          <div key={group.module}>
                            <h3 className="text-sm font-semibold">{group.label}</h3>
                            <ul className="list-disc pl-5">
                              {group.items.map((item) => (
                                <li key={item.code}>
                                  {item.label} <span className="font-mono text-xs text-muted-foreground">{item.code}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    </details>
                  </TableCell>
                </TableRow>
              ))}
            </tbody>
          </Table>
          <Pager basePath={BASE} query={{ q: search, status }} cursor={cursor} history={history} nextCursor={result.data.nextCursor} />
        </>
      )}
    </div>
  );
}
