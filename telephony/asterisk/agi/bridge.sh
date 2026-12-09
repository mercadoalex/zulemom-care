#!/usr/bin/env bash
# AGI de Asterisk: puente con el backend de zulemom-care.
#   bridge.sh resolve <numero>                       -> fija CALLER_NAME, CALLER_REL, CALLER_POLICY
#   bridge.sh log <numero> <ANSWERED|DECLINED|MISSED> <segundos>
# Dependencias: bash, curl, jq. Credenciales en /etc/asterisk/bridge.env.
set -u
# shellcheck source=/dev/null
source /etc/asterisk/bridge.env

cmd="${1:-}"; number="${2:-}"
while IFS= read -r line; do [ -z "$line" ] && break; done   # consume el entorno AGI

# Los nombres vienen de la base de datos: se limpian para no inyectar comillas ni saltos en el AGI.
clean() { printf '%s' "$1" | tr -cd '[:alnum:] áéíóúüñÁÉÍÓÚÜÑ.,-' | cut -c1-60; }
setvar() { printf 'SET VARIABLE %s "%s"\n' "$1" "$(clean "$2")"; read -r _; }

post() {  # $1 = cuerpo JSON
  curl -sS --max-time 3 -H "Authorization: ${PHONE_BRIDGE_TOKEN}" -H 'Content-Type: application/json' \
    -d "$1" "${APPSYNC_URL}"
}

case "$cmd" in
  resolve)
    q='query($e:ID!,$p:String){resolveCaller(elderId:$e,phone:$p){known name relationship policy}}'
    body=$(jq -nc --arg q "$q" --arg e "$ELDER_ID" --arg p "$number" '{query:$q,variables:{e:$e,p:$p}}')
    resp=$(post "$body" 2>/dev/null) || resp=""
    name=$(printf '%s' "$resp" | jq -r '.data.resolveCaller.name // empty' 2>/dev/null)
    policy=$(printf '%s' "$resp" | jq -r '.data.resolveCaller.policy // empty' 2>/dev/null)
    rel=$(printf '%s' "$resp" | jq -r '.data.resolveCaller.relationship // empty' 2>/dev/null)
    if [ -z "$policy" ] && [ -f /etc/asterisk/contacts.local ]; then   # respaldo sin internet
      line=$(grep -F "$number" /etc/asterisk/contacts.local | head -n1 || true)
      if [ -n "$line" ]; then IFS='|' read -r _ name rel _ <<<"$line"; policy="RING_TABLET"; fi
    fi
    setvar CALLER_NAME "${name:-Número desconocido}"
    setvar CALLER_REL "${rel:-}"
    setvar CALLER_POLICY "${policy:-RING_TABLET_UNKNOWN}"
    ;;
  log)
    status="${3:-MISSED}"; dur="${4:-0}"
    q='mutation($e:ID!,$n:String,$s:String!,$d:Int){logCall(elderId:$e,direction:"IN",fromNumber:$n,status:$s,durationSec:$d)}'
    body=$(jq -nc --arg q "$q" --arg e "$ELDER_ID" --arg n "$number" --arg s "$status" --argjson d "${dur}" '{query:$q,variables:{e:$e,n:$n,s:$s,d:$d}}')
    post "$body" >/dev/null 2>&1 || true
    ;;
esac
exit 0
