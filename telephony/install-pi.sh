#!/usr/bin/env bash
# Instala Asterisk en Raspberry Pi OS (Debian 12, 64 bits). NO se ejecuta solo: léelo primero.
# Uso: sudo LAN_CIDR=192.168.1.0/24 ./install-pi.sh
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Ejecuta con sudo"; exit 1; }
: "${LAN_CIDR:?Define LAN_CIDR, p. ej. 192.168.1.0/24}"
HERE="$(cd "$(dirname "$0")" && pwd)"

apt-get update
apt-get install -y asterisk asterisk-modules curl jq fail2ban ufw openssl

# Respaldo de la configuración previa y copia de la nuestra.
ts="$(date +%s)"; mkdir -p "/etc/asterisk.bak-$ts"; cp -a /etc/asterisk/. "/etc/asterisk.bak-$ts/"
for f in pjsip.conf extensions.conf http.conf rtp.conf voicemail.conf logger.conf; do
  install -o asterisk -g asterisk -m 640 "$HERE/asterisk/$f" "/etc/asterisk/$f"
done
install -d -o asterisk -g asterisk /var/lib/asterisk/agi-bin
install -o asterisk -g asterisk -m 750 "$HERE/asterisk/agi/bridge.sh" /var/lib/asterisk/agi-bin/bridge.sh
[ -f /etc/asterisk/bridge.env ] || install -o asterisk -g asterisk -m 640 "$HERE/asterisk/bridge.env.example" /etc/asterisk/bridge.env
install -m 644 "$HERE/fail2ban/jail.local" /etc/fail2ban/jail.d/asterisk.local
sed -i "s#__LAN_CIDR__#${LAN_CIDR}#" /etc/fail2ban/jail.d/asterisk.local

# Cortafuegos: SIP, WSS y RTP solo desde la red local. No se abre nada a internet.
ufw default deny incoming; ufw default allow outgoing
ufw allow from "$LAN_CIDR" to any port 22 proto tcp
ufw allow from "$LAN_CIDR" to any port 5060 proto udp
ufw allow from "$LAN_CIDR" to any port 8089 proto tcp
ufw allow from "$LAN_CIDR" to any port 10000:10100 proto udp
ufw --force enable

systemctl enable --now asterisk fail2ban
echo "Pendiente: editar /etc/asterisk/*.conf (placeholders __...__), bridge.env, y crear el certificado (make-cert.sh)."
echo "Después: asterisk -rx 'core restart now'. Revisa: asterisk -rx 'pjsip show endpoints'"
