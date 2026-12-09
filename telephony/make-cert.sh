#!/usr/bin/env bash
# Crea una CA local y un certificado para la Pi (para WSS). Se ejecuta en la Pi, NO se sube a internet.
# Uso: ./make-cert.sh pbx.casa.local 192.168.1.50
# Después instala ca.crt como "certificado de confianza" en la tableta (Ajustes > Seguridad > Instalar certificado).
# Alternativa sin instalar nada en la tableta: un dominio propio apuntando a la IP privada + Let's Encrypt con DNS-01.
set -euo pipefail
HOST="${1:?hostname, p. ej. pbx.casa.local}"; IP="${2:?IP de la Pi}"
OUT="${OUT:-/etc/asterisk/keys}"; mkdir -p "$OUT"; cd "$OUT"
openssl genrsa -out ca.key 4096
openssl req -x509 -new -nodes -key ca.key -sha256 -days 1825 -subj "/CN=zulemom-care local CA" -out ca.crt
openssl genrsa -out asterisk.key 2048
openssl req -new -key asterisk.key -subj "/CN=${HOST}" -out asterisk.csr
printf 'subjectAltName=DNS:%s,IP:%s\nextendedKeyUsage=serverAuth\n' "$HOST" "$IP" > san.ext
openssl x509 -req -in asterisk.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out asterisk.crt -days 825 -sha256 -extfile san.ext
cat asterisk.crt asterisk.key > asterisk.pem
chown -R asterisk:asterisk "$OUT" 2>/dev/null || true; chmod 600 ca.key asterisk.key
echo "Listo. Instala $OUT/ca.crt en la tableta. Guarda ca.key fuera de la Pi si puedes."
