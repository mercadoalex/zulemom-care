#!/usr/bin/env bash
# Prueba de humo contra el sandbox desplegado. No despliega nada.
#
# Requisitos: `npx ampx sandbox --once` ya corrió (existe amplify_outputs.json) y hay credenciales de AWS
# con permisos de Cognito admin y Lambda invoke en la cuenta del sandbox.
#
# Credenciales: el script NUNCA las guarda en disco. Opciones:
#   a) ya tiene variables AWS_* exportadas, o
#   b) ASSUME_ROLE_ARN=arn:aws:iam::<cuenta>:role/<rol> scripts/smoke-sandbox.sh
#      (asume el rol con credenciales temporales solo para este proceso)
#   c) TARGET=localstack scripts/smoke-sandbox.sh
#      (apunta a LocalStack con credenciales ficticias; lo que el servicio no soporte sale como SKIP,
#       nunca como aprobado. Código de salida 2 = nada se pudo validar. Ver docs/LOCALSTACK.md)
#
# Uso: scripts/smoke-sandbox.sh        (KEEP_USERS=1 para conservar los usuarios de prueba)
set -euo pipefail
cd "$(dirname "$0")/.."
TARGET="${TARGET:-${ZULEMOM_TARGET:-aws}}"
if [ "$TARGET" = localstack ]; then
  # shellcheck source=/dev/null
  source scripts/localstack-env.sh   # credenciales test/test, ~/.aws anulado, endpoints a LocalStack
  curl -s -m 3 http://localhost:4566/_localstack/health >/dev/null || { echo "LocalStack no responde: corre scripts/localstack-up.sh"; exit 2; }
  export TARGET
  aws sts get-caller-identity --query Arn --output text
  exec npx tsx scripts/smoke-sandbox.ts
fi
[ -f amplify_outputs.json ] || { echo "Falta amplify_outputs.json: corre antes 'npx ampx sandbox --once'."; exit 2; }
export AWS_REGION="${AWS_REGION:-us-east-1}" AWS_DEFAULT_REGION="${AWS_REGION:-us-east-1}"

if [ -n "${ASSUME_ROLE_ARN:-}" ]; then
  creds="$(aws sts assume-role --role-arn "$ASSUME_ROLE_ARN" --role-session-name zulemom-smoke --duration-seconds 3600 --output json)"
  eval "$(printf '%s' "$creds" | python3 -c 'import sys,json;c=json.load(sys.stdin)["Credentials"];print("export AWS_ACCESS_KEY_ID=%s AWS_SECRET_ACCESS_KEY=%s AWS_SESSION_TOKEN=%s"%(c["AccessKeyId"],c["SecretAccessKey"],c["SessionToken"]))')"
  unset creds
fi
aws sts get-caller-identity --query Arn --output text
exec npx tsx scripts/smoke-sandbox.ts
