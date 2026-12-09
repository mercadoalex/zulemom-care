# telephony/

Configuración de ejemplo para el puente telefónico. Léela junto con [../docs/TELEPHONY.md](../docs/TELEPHONY.md).
Nada aquí se ejecuta por sí solo. Todos los `__PLACEHOLDERS__` hay que reemplazarlos. No subas contraseñas ni tokens.

| Archivo | Para qué |
|---|---|
| `asterisk/pjsip.conf` | HT813 (FXO y FXS) y tableta WebRTC |
| `asterisk/extensions.conf` | Llamada entrante: tableta decide, si no hay desvío |
| `asterisk/http.conf`, `rtp.conf` | WSS y puertos de audio |
| `asterisk/voicemail.conf`, `logger.conf` | Buzón y registro de seguridad |
| `asterisk/agi/bridge.sh` | Consulta `resolveCaller` y registra con `logCall` |
| `asterisk/bridge.env.example` | URL de AppSync, token, id del Elder |
| `fail2ban/jail.local` | Bloqueo de intentos fallidos |
| `make-cert.sh` | CA local y certificado para WSS |
| `install-pi.sh` | Instalación en Raspberry Pi OS |
| `Dockerfile`, `docker-compose.yml` | Alternativa con Docker |
