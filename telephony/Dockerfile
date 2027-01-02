# Alternativa a install-pi.sh: Asterisk en Docker (arm64/amd64) con curl y jq para el AGI.
# Los paquetes de Debian 12 incluyen Asterisk 20. Verifica nombres de paquetes antes de usarlo.
FROM debian:bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends asterisk asterisk-modules curl jq ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY asterisk/agi/bridge.sh /var/lib/asterisk/agi-bin/bridge.sh
RUN chmod 750 /var/lib/asterisk/agi-bin/bridge.sh && chown asterisk:asterisk /var/lib/asterisk/agi-bin/bridge.sh
# Sin root desde el arranque (el paquete crea el usuario asterisk y sus carpetas). SIP usa el puerto 5060, que no requiere root.
USER asterisk
CMD ["asterisk", "-f"]
