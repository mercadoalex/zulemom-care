#!/usr/bin/env bash
# Verificación local de síntesis. No toca AWS. Salida en un directorio temporal.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="$(mktemp -d)"
export CDK_CONTEXT_JSON='{"amplify-backend-namespace":"zulemomcare","amplify-backend-name":"synthcheck","amplify-backend-type":"sandbox"}'
export CDK_OUTDIR="$OUT" AWS_REGION="${AWS_REGION:-us-east-1}" CDK_DEFAULT_ACCOUNT=000000000000 CDK_DEFAULT_REGION=us-east-1
npx tsx scripts/synth-check.ts
n=$(find "$OUT" -name '*.template.json' | wc -l | tr -d ' ')
echo "Síntesis correcta: $n plantillas CloudFormation en $OUT"
