#!/usr/bin/env bash
# E2E local del web (U9) contra el stack real: PostgreSQL 18 y Keycloak en contenedores (compose),
# migraciones Alembic, CLI de la API (institución, rol y rol del administrador), semilla sintética,
# uvicorn y `next build && next start` (los dos últimos los arranca y detiene Playwright).
#
# Uso (desde la raíz del repositorio):  bash web/e2e/run-local.sh      o      pnpm test:e2e
#
# Requisitos: podman (con `podman compose`), uv, node 24, pnpm y Chromium de Playwright
# (`pnpm --filter web exec playwright install chromium`).
#
# Variables opcionales (puertos alternativos para no tocar procesos ajenos):
#   E2E_POSTGRES_PORT (15432)  E2E_KEYCLOAK_PORT (18080)  E2E_API_PORT (18000)  E2E_WEB_PORT (3000)
# El puerto 3000 es el que el realm dev tiene registrado; si está ocupado el script falla, o bien se
# fija E2E_WEB_PORT y se importa una COPIA temporal del realm con ese puerto (nunca se edita el
# realm versionado).
#
# Los specs `z-*` y `zz-*` (U12, U13, U14 y fase 02 U1 y U2) crean datos y cambian roles: requieren el entorno limpio que este script
# crea en cada ejecución (compose nuevo y `down -v` al terminar); no se pueden repetir contra un realm usado.
#
# Todos los secretos se generan al azar en cada ejecución y viven solo en el entorno del proceso:
# no se escribe ningún .env. Al terminar (también ante error o Ctrl+C) se hace `down -v` del compose.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

POSTGRES_PORT="${E2E_POSTGRES_PORT:-15432}"
KEYCLOAK_PORT="${E2E_KEYCLOAK_PORT:-18080}"
API_PORT="${E2E_API_PORT:-18000}"
WEB_PORT="${E2E_WEB_PORT:-3000}"
PROJECT="sigap-e2e"
COMPOSE=(podman compose -p "$PROJECT" -f "$ROOT/infrastructure/dev/compose.yaml")
RUN_DIR="$ROOT/web/e2e/.run"

port_busy() {
  node -e 'const s=require("net").connect({port:Number(process.argv[1]),host:"127.0.0.1"});s.on("connect",()=>{console.log("busy");process.exit(0)});s.on("error",()=>process.exit(1))' "$1" >/dev/null 2>&1
}

for pair in "web:$WEB_PORT" "api:$API_PORT" "postgres:$POSTGRES_PORT" "keycloak:$KEYCLOAK_PORT"; do
  if port_busy "${pair#*:}"; then
    echo "El puerto ${pair#*:} (${pair%%:*}) está ocupado. Libérelo o fije E2E_*_PORT." >&2
    exit 1
  fi
done

secret() { node -e 'console.log(require("crypto").randomBytes(24).toString("base64url"))'; }

DOCUMENTS_TMP=""
cleanup() {
  status=$?
  set +e
  "${COMPOSE[@]}" down -v >/dev/null 2>&1
  rm -rf "$RUN_DIR"
  [ -n "$DOCUMENTS_TMP" ] && rm -rf "$DOCUMENTS_TMP"
  exit $status
}
trap cleanup EXIT INT TERM

# --- entorno (solo en memoria) ---------------------------------------------------------------
export POSTGRES_HOST=127.0.0.1 POSTGRES_PORT POSTGRES_DB=sigap KEYCLOAK_PORT
POSTGRES_SUPERUSER_PASSWORD="$(secret)"; export POSTGRES_SUPERUSER_PASSWORD
SIGAP_MIGRATOR_PASSWORD="$(secret)"; export SIGAP_MIGRATOR_PASSWORD
SIGAP_APP_PASSWORD="$(secret)"; export SIGAP_APP_PASSWORD
SIGAP_BFF_PASSWORD="$(secret)"; export SIGAP_BFF_PASSWORD
KC_BOOTSTRAP_ADMIN_USERNAME=e2e-admin; export KC_BOOTSTRAP_ADMIN_USERNAME
KC_BOOTSTRAP_ADMIN_PASSWORD="$(secret)"; export KC_BOOTSTRAP_ADMIN_PASSWORD
SIGAP_DEV_USERS_PASSWORD="$(secret)"; export SIGAP_DEV_USERS_PASSWORD
OIDC_CLIENT_SECRET="$(secret)"; export OIDC_CLIENT_SECRET
BFF_SESSION_ENCRYPTION_KEY="$(node -e 'console.log(require("crypto").randomBytes(32).toString("base64"))')"; export BFF_SESSION_ENCRYPTION_KEY

# Directorio temporal de documentos (adaptador local, ADR 0014): fuera del repositorio y borrado al terminar.
DOCUMENTS_TMP="$(mktemp -d)"
if command -v cygpath >/dev/null 2>&1; then SIGAP_DOCUMENTS_DIR="$(cygpath -m "$DOCUMENTS_TMP")"; else SIGAP_DOCUMENTS_DIR="$DOCUMENTS_TMP"; fi
export SIGAP_DOCUMENTS_DIR

export OIDC_CLIENT_ID=sigap-web
export OIDC_AUDIENCE=sigap-api
export OIDC_ISSUER_URL="http://localhost:${KEYCLOAK_PORT}/realms/sigap-dev"
export WEB_BASE_URL="http://localhost:${WEB_PORT}"
export API_BASE_URL="http://127.0.0.1:${API_PORT}"
export BFF_DATABASE_URL="postgres://sigap_bff:${SIGAP_BFF_PASSWORD}@127.0.0.1:${POSTGRES_PORT}/sigap"
export E2E_WEB_PORT="$WEB_PORT" E2E_API_PORT="$API_PORT"
export SIGAP_ENV=development NEXT_TELEMETRY_DISABLED=1

# --- realm: copia temporal solo si el web no usa el puerto registrado (3000) ------------------
if [ "$WEB_PORT" != "3000" ]; then
  mkdir -p "$RUN_DIR"
  sed "s#http://localhost:3000#http://localhost:${WEB_PORT}#g" "$ROOT/infrastructure/keycloak/realm-sigap-dev.json" > "$RUN_DIR/realm-sigap-dev.json"
  if command -v cygpath >/dev/null 2>&1; then
    KEYCLOAK_REALM_FILE="$(cygpath -m "$RUN_DIR/realm-sigap-dev.json")"
  else
    KEYCLOAK_REALM_FILE="$RUN_DIR/realm-sigap-dev.json"
  fi
  export KEYCLOAK_REALM_FILE
fi

# --- infraestructura -------------------------------------------------------------------------
echo "==> Levantando PostgreSQL y Keycloak (proyecto $PROJECT)"
"${COMPOSE[@]}" up -d

echo "==> Esperando PostgreSQL"
for _ in $(seq 1 60); do
  if "${COMPOSE[@]}" exec -T postgres pg_isready -h 127.0.0.1 -U postgres -d sigap >/dev/null 2>&1; then break; fi
  sleep 2
done
"${COMPOSE[@]}" exec -T postgres pg_isready -h 127.0.0.1 -U postgres -d sigap >/dev/null

echo "==> Esperando Keycloak"
for _ in $(seq 1 90); do
  if curl -fsS "$OIDC_ISSUER_URL/.well-known/openid-configuration" >/dev/null 2>&1; then break; fi
  sleep 2
done
curl -fsS "$OIDC_ISSUER_URL/.well-known/openid-configuration" >/dev/null

# Permisos de administración (U12): crear y modificar Catálogo y Organización, más su lectura.
ADMIN_PERMISSION_ARGS=()
READER_PERMISSION_ARGS=()
for resource in rubric category unit brand model; do
  for action in read create update; do
    ADMIN_PERMISSION_ARGS+=(--permission "catalog.${resource}.${action}")
  done
  READER_PERMISSION_ARGS+=(--permission "catalog.${resource}.read")
done
for resource in branch department location employee; do
  for action in create update; do
    ADMIN_PERMISSION_ARGS+=(--permission "organization.${resource}.${action}")
  done
  READER_PERMISSION_ARGS+=(--permission "organization.${resource}.read")
done

# Permisos de identidad y auditoría (U13): solo el administrador; el rol de solo lectura no los recibe.
for permission in identity.user.read identity.user.update identity.role.read identity.role.create   identity.user_role.assign identity.user_role.revoke identity.permission.read audit.event.read; do
  ADMIN_PERMISSION_ARGS+=(--permission "$permission")
done

# Definiciones de workflow (U14): solo el administrador; E2E-LECTOR no recibe ninguna.
for permission in workflow.definition.read workflow.definition.create workflow.definition.update workflow.definition.publish; do
  ADMIN_PERMISSION_ARGS+=(--permission "$permission")
done

# Documentos (fase 02, U2): solo el administrador; E2E-LECTOR no recibe ninguna.
for permission in documents.policy.read documents.policy.manage documents.file.upload documents.file.manage; do
  ADMIN_PERMISSION_ARGS+=(--permission "$permission")
done

# Configuración compartida (fase 02, U1): solo el administrador; E2E-LECTOR no recibe ninguna.
for resource in code_format currency tax_rate rounding; do
  for action in read manage; do
    ADMIN_PERMISSION_ARGS+=(--permission "settings.${resource}.${action}")
  done
done

echo "==> Migraciones y datos base (CLI de la API)"
(
  cd "$ROOT/api"
  uv run alembic upgrade head
  uv run python -m app.cli create-institution --code E2E --name "Institución E2E sintética"
  uv run python -m app.cli create-role --institution-code E2E --code E2E-ADMIN \
    --name "Administrador E2E (sintético)" \
    --permission organization.branch.read --permission organization.department.read \
    --permission organization.location.read --permission organization.employee.read \
    --permission workflow.task.read --permission workflow.task.decide \
    "${ADMIN_PERMISSION_ARGS[@]}"
  # Rol de solo lectura (U12): se asigna a un usuario dentro de la prueba de «solo lectura».
  uv run python -m app.cli create-role --institution-code E2E --code E2E-LECTOR \
    --name "Lector E2E (sintético)" "${READER_PERMISSION_ARGS[@]}"
)

echo "==> Compilando el web"
pnpm --filter web build

echo "==> Playwright (arranca la API y el web, ejecuta las pruebas y los detiene)"
pnpm --filter web exec playwright test "$@"
