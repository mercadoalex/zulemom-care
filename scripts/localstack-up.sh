#!/usr/bin/env bash
# Levanta LocalStack, informa su edición y qué servicios de este proyecto cubre la licencia, y (opcional)
# hace el bootstrap de CDK y el despliegue local. Nunca usa credenciales reales: fuerza test/test y anula ~/.aws.
#
# Uso:
#   scripts/localstack-up.sh            # arranca, informa y hace bootstrap de CDK
#   scripts/localstack-up.sh --deploy   # además: npx ampx sandbox --once --identifier local (solo si no hay bloqueos; FORCE=1 lo intenta igual)
#   scripts/localstack-up.sh --down     # detiene LocalStack
#   scripts/localstack-up.sh --fresh-license   # descarta la licencia guardada y pide una nueva (úselo después de cambiar el token)
# Códigos de salida: 0 = listo, 2 = no se pudo arrancar, 3 = la licencia no cubre servicios obligatorios.
set -uo pipefail
cd "$(dirname "$0")/.."
# shellcheck source=/dev/null
source scripts/localstack-env.sh
LS=http://localhost:4566

if [ "${1:-}" = "--down" ]; then localstack stop; exit 0; fi

# Una variable de entorno LOCALSTACK_AUTH_TOKEN TIENE PRIORIDAD sobre ~/.localstack/auth.json (comprobado).
# Se avisa porque es la causa más común de seguir usando un token viejo después de `localstack auth set-token`.
if [ -n "${LOCALSTACK_AUTH_TOKEN:-}" ] && [ -f "$HOME/.localstack/auth.json" ]; then
  echo "ATENCIÓN: LOCALSTACK_AUTH_TOKEN (termina en ...${LOCALSTACK_AUTH_TOKEN: -4}) está definida y anula ~/.localstack/auth.json."
  echo "          Si quiere usar el token de auth.json: unset LOCALSTACK_AUTH_TOKEN y quítela de ~/.zshrc, ~/.zprofile o su CI."
fi

if [ "${1:-}" = "--fresh-license" ]; then
  localstack stop >/dev/null 2>&1 || true
  rm -f "$HOME/Library/Caches/localstack-cli/license.json"   # caché de licencia: se regenera al arrancar
  echo "Licencia guardada descartada; se pedirá una nueva al arrancar."
fi

command -v docker >/dev/null && docker info >/dev/null 2>&1 || { echo "Docker no está corriendo."; exit 2; }
command -v localstack >/dev/null || { echo "Falta el CLI de LocalStack (brew install localstack/tap/localstack-cli)."; exit 2; }
if [ -z "${LOCALSTACK_AUTH_TOKEN:-}" ] && [ ! -f "$HOME/.localstack/auth.json" ]; then
  echo "Falta el token: 'localstack auth set-token <token>' o exporta LOCALSTACK_AUTH_TOKEN."; exit 2
fi

if ! curl -s -m 3 "$LS/_localstack/health" >/dev/null; then
  echo "Arrancando LocalStack..."
  # LAMBDA_IGNORE_ARCHITECTURE: Amplify fija una Lambda auxiliar en arm64. CORS: para el servidor de Vite.
  localstack start -d -e LAMBDA_IGNORE_ARCHITECTURE=1 -e EXTRA_CORS_ALLOWED_ORIGINS=http://localhost:5173 >/dev/null 2>&1 || true
  for _ in $(seq 1 40); do curl -s -m 3 "$LS/_localstack/health" >/dev/null && break; sleep 3; done
fi
curl -s -m 3 "$LS/_localstack/health" >/dev/null || { echo "LocalStack no respondió en $LS."; exit 2; }

python3 - <<'PY'
import json,os,time,urllib.request
i=json.load(urllib.request.urlopen("http://localhost:4566/_localstack/info"))
print(f"LocalStack {i.get('version','?').split(':')[0]}, edición {i.get('edition')}, licencia activada: {i.get('is_license_activated')}")
# Origen del token (solo los últimos 4 caracteres) y plan que activó la licencia.
tok, src = os.environ.get("LOCALSTACK_AUTH_TOKEN"), "variable LOCALSTACK_AUTH_TOKEN"
if not tok:
    try:
        tok, src = json.load(open(os.path.expanduser("~/.localstack/auth.json"))).get("LOCALSTACK_AUTH_TOKEN"), "~/.localstack/auth.json"
    except Exception:
        pass
print(f"Token activo: {src}, termina en ...{tok[-4:] if tok else '?'}")
try:
    lic = json.load(open(os.path.expanduser("~/Library/Caches/localstack-cli/license.json")))
    print(f"Plan de la licencia: {lic.get('license_type')} (emitida {lic.get('issue_date')}, vence {lic.get('expiry_date')})")
except Exception:
    print("Plan de la licencia: no se pudo leer la caché de licencia")
PY

# Sondeo REAL por servicio: el endpoint de salud dice "available" aunque la licencia no lo incluya.
required_ok=1
probe() { # probe <obligatorio|opcional> <servicio> <comando aws...>
  local kind="$1" name="$2"; shift 2
  local out; out="$("$@" --output text 2>&1 | head -c 300 | tr '\n' ' ')"
  local st="OK"
  case "$out" in
    *"not included within your LocalStack license"*) st="NO INCLUIDO EN LA LICENCIA";;
    *"not currently supported by LocalStack"*) st="NO SOPORTADO POR LOCALSTACK";;
    *"Could not connect"*) st="SIN CONEXIÓN";;
  esac
  printf '  %-18s %-10s %s\n' "$name" "($kind)" "$st"
  if [ "$st" != "OK" ] && [ "$kind" = obligatorio ]; then required_ok=0; fi
}
echo "Servicios del proyecto:"
probe obligatorio cognito-idp aws cognito-idp list-user-pools --max-results 1
probe obligatorio cognito-identity aws cognito-identity list-identity-pools --max-results 1
probe obligatorio appsync aws appsync list-graphql-apis
probe obligatorio dynamodb aws dynamodb list-tables
probe obligatorio s3 aws s3api list-buckets
probe obligatorio lambda aws lambda list-functions
probe obligatorio events aws events list-rules
probe obligatorio ssm aws ssm describe-parameters
probe obligatorio iam aws iam list-roles --max-items 1
probe obligatorio cloudformation aws cloudformation list-stacks
probe opcional bedrock-runtime aws bedrock list-foundation-models
probe opcional polly aws polly describe-voices --language-code es-MX
probe opcional scheduler aws scheduler list-schedules
probe opcional ses aws ses list-identities
probe opcional sns aws sns list-topics

if ! aws ssm get-parameter --name /cdk-bootstrap/hnb659fds/version >/dev/null 2>&1; then
  echo "Bootstrap de CDK en LocalStack (cuenta 000000000000, us-east-1)..."
  npx --yes aws-cdk@latest bootstrap aws://000000000000/us-east-1 2>&1 | tail -2
else
  echo "Bootstrap de CDK ya existe en LocalStack."
fi

if [ "$required_ok" -eq 0 ]; then
  echo
  echo "BLOQUEO: la licencia de LocalStack de este equipo no cubre servicios obligatorios (ver arriba)."
  echo "Sin AppSync y Cognito no se puede desplegar el backend de Amplify Gen 2. Ver docs/LOCALSTACK.md."
  [ "${1:-}" = "--deploy" ] && [ "${FORCE:-}" != 1 ] && exit 3
fi

if [ "${1:-}" = "--deploy" ]; then
  echo "Desplegando el sandbox en LocalStack..."
  npx ampx sandbox --once --identifier local
  exit $?
fi
[ "$required_ok" -eq 0 ] && exit 3
echo "Listo. Siguiente: scripts/localstack-up.sh --deploy, y luego TARGET=localstack scripts/smoke-sandbox.sh"
