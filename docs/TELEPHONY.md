# Telefonía: contestar con la voz

**Estado: diseño y prototipo. Nada de esto se ha probado con un Asterisk, un HT813 ni una línea Telmex reales.** El código está detrás de `VITE_ENABLE_PHONE=false` (apagado por defecto).

## Contexto

Zulemom (86 años, baja visión, casi siempre en cama) no logra contestar su teléfono fijo Telmex: lo tira y se enreda con el cable. Requisito: **la app no contesta sola.** Ella contesta con la voz ("contesta") y la llamada sigue normal.

## Por qué la tableta y no el Echo

- Echo Connect lo apagó Amazon el 29 de febrero de 2024.
- La API de llamadas de Alexa (`Alexa.Comms.CallSignaling` y WebRTC) existe solo en Alexa Smart Properties: B2B, requiere aprobación de Amazon y está enfocada en EE. UU. No es viable para una familia en México.
- Telmex no expone API ni credenciales SIP para una línea residencial.
- Chime SDK SIP media applications cerró a clientes nuevos el 29 de octubre de 2026.

Por eso el dispositivo donde ella habla es la tableta del Modo Zulemom (`/zulemom`).

## Arquitectura

```mermaid
flowchart LR
  PSTN["Línea Telmex<br/>RJ11"] --> FXO["HT813<br/>puerto FXO"]
  FXO -->|"INVITE tras N timbres"| AST["Asterisk PJSIP<br/>Raspberry Pi 4/5"]
  FXS["HT813<br/>puerto FXS"] --- PH["Teléfono analógico<br/>(de siempre)"]
  AST -->|SIP| FXS
  AST -->|"WSS + DTLS-SRTP<br/>solo red local"| TAB["Tableta /zulemom<br/>SIP.js"]
  AST -->|"AGI bridge.sh<br/>resolveCaller, logCall<br/>token SSM"| API["AppSync<br/>Lambda phone-bridge"]
  TAB -->|"resolveCaller, logCall<br/>JWT Cognito"| API
  API --> DB[("PhoneContact<br/>CallLog, Alert")]
  DB -->|"Alert INFO: número desconocido"| FAM["/familia"]
  TAB -->|"Polly o speechSynthesis"| ANN["Anuncio: Te llama Alejandro,<br/>tu hijo. ¿Quieres contestar?"]
  ANN -->|"Web Speech: contesta"| TAB
  AST -.->|"webhook, no oficial"| HA["Home Assistant"] -.-> ECHO["Echo: Te llama Alejandro,<br/>contesta en la tableta"]
  PSTN -. "sin energía: relé" .-> FXS
```

### Flujo de una llamada

1. Entra la llamada. Tras N timbres el FXO del HT813 descuelga y envía un INVITE a Asterisk (extensión `pstn`).
2. Asterisk contesta ese tramo, da tono de llamada al llamante y ejecuta `bridge.sh resolve`, que consulta `resolveCaller` y devuelve nombre, parentesco y política.
3. Política `DIVERT` (lista blanca activa y número no permitido): no suena la tableta. Va directo al desvío.
4. Si no, Asterisk hace sonar la tableta (`Dial(PJSIP/tablet,30)`).
5. La tableta resuelve el nombre con `resolveCaller`, anuncia "Te llama Alejandro, tu hijo. ¿Quieres contestar?" y escucha hasta 20 s.
6. "Contesta" o "sí" contesta con altavoz. "No" rechaza. Silencio de ~20 s rechaza. Ante la duda se rechaza.
7. Si se rechaza o no hay respuesta, Asterisk desvía al teléfono analógico (FXS) y luego al buzón.
8. Durante la llamada hay un botón gigante "Colgar". Al terminar, la tableta registra la llamada con `logCall`.

**Detalle importante del lado de la red telefónica:** un FXO tiene que descolgar la línea para tener audio. Desde ese momento, para la compañía, la llamada está contestada, aunque Zulemom todavía no haya decidido. El llamante oye el tono de llamada que genera Asterisk. Consecuencias: (a) con "Number of Rings" bajo, quien llama oye menos timbres reales; (b) al rechazar, el llamante no recibe un "ocupado", sino el desvío o el buzón. Es un límite de cualquier gateway FXO.

## Lista de compras (precios aproximados en MXN, a verificar)

| Artículo | Rango aprox. | Notas |
|---|---|---|
| Grandstream HT813 (1 FXS + 1 FXO) | $1,200 a $2,000 | Precios vistos en tiendas mexicanas (PCEL, Cyberpuerta, Hellow, Sears); varían |
| Raspberry Pi 4 o 5 (2 a 4 GB) | $1,300 a $2,500 | Con fuente oficial |
| Caja, tarjeta microSD de 32 GB (mejor SSD USB) | $300 a $900 | La microSD se desgasta; un SSD USB dura más |
| UPS de 600 a 1000 VA | $700 a $2,000 | Para HT813, router y Pi. Consumo total menor a 30 W |
| Cables Ethernet y RJ11 | $100 a $300 | |
| Altavoz con micrófono USB o Bluetooth (opcional) | $500 a $1,500 | Mejora el eco en altavoz |
| Tableta Android con buen altavoz (si no hay) | $2,500 a $5,000 | Chrome actualizado, siempre conectada a la corriente |
| Teléfono analógico | $0 | Se reutiliza el que ya tiene |

Total sin tableta: unos $2,500 a $6,000 MXN. Son estimaciones, no cotizaciones.

## Configuración del HT813

Los nombres de los parámetros se tomaron de la guía del fabricante y de publicaciones de usuarios en los foros de Grandstream. Pueden cambiar con el firmware. Confirma cada uno en la [HT813 Administration Guide](https://docai.grandstream.com/knowledge-base/ht813-administration-guide/).

### Conexión física

```
Pared Telmex (RJ11) ──► puerto FXO ("LINE") del HT813
Teléfono analógico  ──► puerto FXS ("PHONE") del HT813
HT813 (WAN) ──Ethernet──► router.   Pi ──Ethernet──► router.
```

Conecta HT813, router y Pi al UPS.

### Perfil FXS (teléfono de casa)
- Cuenta SIP principal: servidor = IP de la Pi, usuario `ht-fxs`, contraseña la de `pjsip.conf`.

### Puerto FXO (línea Telmex)

| Parámetro | Valor | Por qué |
|---|---|---|
| Unconditional Call Forward to VoIP: User ID | `pstn` | Es la extensión de `[from-pstn]` |
| Unconditional Call Forward to VoIP: SIP Server | IP de la Pi | |
| Number of Rings | 2 o 3 | Con menos de 2, el CallerID puede no llegar a leerse (reporte de usuarios del foro) |
| PSTN Ring Thru FXS | No | Evita que el teléfono analógico suene en paralelo y se mezcle con el flujo de la tableta. Ver "Plan de respaldo" |
| Wait for Dial Tone | No (probar) | |
| Stage Method | 1 | Valor usado por los ejemplos de peering/PBX del foro |
| Current Disconnect Threshold (ms) | probar 600 | Detección de colgado por corte de corriente de línea |

### Parámetros que dependen de la línea de México (hay que medirlos en la casa)

- **CallerID:** Telmex entrega el número entre el primer y segundo timbre. Empieza con el esquema tipo Bellcore / Telcordia (FSK) en "Caller ID Scheme" y confirma con una llamada real que aparezca el número en los registros de Asterisk. Si no llega, prueba el otro esquema FSK (ETSI).
- **Detección de colgado:** muchas líneas analógicas mexicanas no envían inversión de polaridad. Si el firmware ofrece detección por inversión de polaridad, pruébala con y sin; si no funciona, usa la detección por corte de corriente (Current Disconnect Threshold) o por tono de desconexión. Síntoma de que está mal: la llamada no cuelga sola cuando el otro lado cuelga.
- **Impedancia y frecuencia de timbre:** el HT813 permite elegir perfiles de línea. Empieza con los valores de fábrica y ajusta si hay eco o el timbre no se detecta.
- **Tonos:** Asterisk usa `tonezone=mx` en el dialplan. Verifica que exista en `/etc/asterisk/indications.conf`; si no, usa `ring`.

### Plan de respaldo (lifeline), CRÍTICO

El HT813 existe justamente para esto: sus fichas técnicas lo describen como un adaptador con FXS y FXO que ofrece respaldo de línea PSTN cuando se va la energía.

| Falla | Qué debería pasar | Estado |
|---|---|---|
| Se va la luz y el HT813 queda sin energía | El relé conecta la línea Telmex directo al teléfono analógico | Respaldo de hardware del fabricante. **Probar desenchufando** |
| Se cae internet, pero el HT813, la Pi y el router tienen luz | La llamada llega por la LAN a Asterisk, tableta si está conectada, si no desvío al FXS | Funciona en LAN sin internet. Con internet caído solo falla `resolveCaller` y se usa `contacts.local` |
| Se apaga o cuelga la Pi con el HT813 encendido | El FXO no tiene a quién enviar el INVITE | **No verificado.** Probar. Si el teléfono no suena, aplicar una de las mitigaciones |
| Falla la tableta | `qualify` la detecta en ~30 s y Asterisk desvía | Depende del dialplan |

Mitigaciones si la Pi cae y el teléfono no suena:
1. UPS para HT813, router y Pi (reduce el caso de apagones largos).
2. Activar "PSTN Ring Thru FXS = Yes" y aceptar que el teléfono analógico suene en paralelo. Hay que probar cómo convive con el flujo normal.
3. Un conmutador manual RJ11 (A/B) que conecte la línea directo al teléfono, con una etiqueta que cualquier cuidador entienda.
4. Un perro guardián (watchdog) en la Pi y reinicio automático con systemd.

Escribe en la pared junto al teléfono qué hacer si falla: "Mover el cable a la posición B".

## Asterisk

Archivos en [../telephony/](../telephony/README.md): `pjsip.conf`, `extensions.conf`, `http.conf`, `rtp.conf`, `voicemail.conf`, `logger.conf` y el AGI `bridge.sh`.

Instalación en Raspberry Pi OS (64 bits, Debian 12):
```bash
cd telephony
sudo LAN_CIDR=192.168.1.0/24 ./install-pi.sh      # instala Asterisk, fail2ban y ufw; léelo antes de ejecutarlo
sudo ./make-cert.sh pbx.casa.local 192.168.1.50   # CA local y certificado WSS
```
Alternativa con Docker: `telephony/Dockerfile` y `docker-compose.yml` (`network_mode: host`).

### Certificado para la tableta

El navegador exige HTTPS para el micrófono y WSS para el WebSocket (la app se sirve por HTTPS desde Amplify). El certificado de Asterisk debe ser de confianza para la tableta. Opciones:
- CA local (`make-cert.sh`) e instalar `ca.crt` en la tableta. Sin dominio ni nube.
- Dominio propio apuntando a la IP privada de la Pi, con Let's Encrypt por desafío DNS-01 (no abre puertos).

Riesgo: Chrome está agregando restricciones a que una página pública (Amplify) se conecte a una IP privada (Private Network Access). Si bloquea el WSS, la alternativa es servir `/zulemom` también desde la Pi.

### Puente con el backend

`bridge.sh` llama a AppSync con un token en el header `Authorization`. Un autorizador Lambda (`phone-authorizer`) lo compara con un parámetro de SSM Parameter Store. Si el parámetro no existe, rechaza todo.

```bash
# Una vez, con credenciales de tu cuenta. SecureString estándar no tiene costo.
aws ssm put-parameter --region us-east-1 --name /zulemom-care/phone-bridge-token \
  --type SecureString --value "$(openssl rand -base64 32)"
aws ssm get-parameter --region us-east-1 --name /zulemom-care/phone-bridge-token --with-decryption --query Parameter.Value --output text
```
Copia ese valor a `/etc/asterisk/bridge.env` en la Pi (`PHONE_BRIDGE_TOKEN`) junto con `APPSYNC_URL` (campo `data.url` de `amplify_outputs.json`) y `ELDER_ID`.

Por qué un token y no una API key de AppSync: la API key queda dentro del JavaScript público y daría acceso a nombres y teléfonos. Alternativa descartada: una clave IAM de larga duración en la Pi. El token es un secreto único por despliegue; rótalo cambiando el parámetro (cache de 5 minutos).

La tableta no usa el token: usa su sesión de Cognito. El backend comprueba que el usuario sea miembro del círculo.

## Seguridad

- La Pi vive en la red local. **No abras puertos del router hacia ella.** No hay port forwarding.
- `ufw` permite SIP, WSS y RTP solo desde la red local (`install-pi.sh`).
- `fail2ban` con el registro de seguridad de Asterisk.
- Contraseñas SIP largas y únicas. La tableta no puede marcar hacia afuera (`[from-tablet]` cuelga todo), para evitar fraude telefónico.
- Las credenciales SIP de la tableta se guardan solo en su navegador (localStorage), nunca en variables `VITE_*`, porque estas quedan en el JavaScript público.
- `bridge.env` con permisos 640 y fuera de git.
- Los nombres de contactos se limpian antes de entrar al dialplan (evita inyección).
- Zona horaria de los registros y de las horas mostradas: `America/Mexico_City`.

## Anti-fraude

- Número desconocido (o con número oculto): la tableta anuncia "Te llama un número desconocido", y al terminar `logCall` crea una **Alert INFO** para la familia.
- **Lista blanca:** en `/familia > Contactos del teléfono`, marca "Solo dejar sonar la tableta para contactos de la lista blanca". Los demás reciben política `DIVERT`: no suena la tableta, va al teléfono normal o al buzón, y se registra.
- Sin respuesta o duda, se rechaza.

## Anuncio opcional en el Echo (no oficial, frágil)

Asterisk puede avisar a Home Assistant por webhook (línea comentada en `extensions.conf`), y Home Assistant puede decirlo por Alexa con la integración comunitaria `alexa_media_player`. **No es oficial: depende de cookies de la cuenta Amazon y de APIs no documentadas, y puede dejar de funcionar sin aviso.** No lo uses como único aviso.

```yaml
# Home Assistant
automation:
  - alias: "Llamada: avisar en el Echo"
    trigger:
      - platform: webhook
        webhook_id: __ID_SECRETO__
        allowed_methods: [POST]
        local_only: true
    action:
      - service: notify.alexa_media_echo_de_zulemom   # el nombre depende de tu dispositivo
        data:
          message: "Te llama {{ trigger.json.name }}. Contesta en la tableta."
          data:
            type: announce
```

## Riesgos

- **Reconocimiento de voz de una persona mayor:** voz baja, acento, boca seca, en cama. "Contesta" y "no" son palabras cortas y distintas, y hay botón gigante de respaldo. Nunca se contesta por una frase ambigua. Probar con ella, no con nosotros.
- **Eco en altavoz:** la tableta oye al interlocutor por el altavoz. Se usa `echoCancellation`; un altavoz con micrófono externo ayuda. Por esto **colgar por voz está apagado por defecto** (`VITE_PHONE_VOICE_HANGUP=false`): la persona al otro lado podría decir "cuelga" y colgar la llamada. Si se activa, solo cuelga con frases cortas (hasta 3 palabras) o con "la llamada". Sin ambas, no.
- **Latencia:** el anuncio con Polly tarda 1 a 2 s por la red. Si falla, usa `speechSynthesis` local. El reconocimiento de "contesta" corre en la tableta, sin viaje a la nube. El micrófono se abre solo cuando termina el anuncio, para no oírse a sí mismo.
- **El navegador exige un toque** para audio y micrófono: al encender la tableta hay que pulsar "Activar llamadas". Considera un modo quiosco.
- **Audio en reposo:** Android puede dormir el navegador y perder el registro SIP. Mantener la pantalla encendida y la tableta enchufada; ver el plan de pruebas.
- **WebSocket y red:** si cambia la IP de la Pi, hay que actualizar el certificado y la configuración. Usar IP fija o reserva DHCP.
- **Mapeo de `DIALSTATUS`:** no está verificado cómo Asterisk reporta un 603 de la tableta. El dialplan trata cualquier resultado distinto de `ANSWER` como desvío.

## Plan de pruebas

1. **Pruebas sin hardware:** `VITE_ENABLE_PHONE=true VITE_PHONE_MOCK=true npm run dev`, abrir `/zulemom`, pulsar "Activar llamadas" y en la consola `simulateCall('5512345678')`. Probar "contesta", "no", silencio, botones y "Colgar".
2. **Banco de pruebas:** HT813 + Pi + tableta, sin la línea Telmex. Llamar al FXO desde otro teléfono con una línea de prueba, o probar los INVITE con un softphone.
3. **Línea real, CallerID:** llamar con un contacto conocido, con un desconocido y con número oculto. Confirmar nombre, política y alerta.
4. **Detección de colgado:** colgar desde cada lado. Confirmar que la línea se libera.
5. **Respaldo:** desconectar la luz del HT813 (¿suena el teléfono analógico?), apagar la Pi (¿suena?), desconectar internet, apagar la tableta.
6. **Audio:** volumen, eco, claridad con el altavoz en la cama. Medir el retardo.
7. **Con Zulemom:** 10 llamadas de prueba con familiares. Medir cuántas veces entendió "contesta" y cuántas veces el botón fue necesario. Criterio de aceptación sugerido: 8 de 10 sin ayuda y ninguna contestada por error.
8. **Fraude:** llamar desde un número no registrado con lista blanca activa.
9. **Fugas:** `nmap` desde otra red hacia la IP pública de la casa; no debe haber puertos abiertos.

## En el repositorio

| Pieza | Archivo | Estado |
|---|---|---|
| Modelos `PhoneContact`, `CallLog`, campo `Elder.phoneAllowlistOnly` | `amplify/data/resource.ts` | Compila |
| `resolveCaller`, `logCall` | `amplify/functions/phone-bridge` | Implementado, sin probar |
| Autorizador del puente | `amplify/functions/phone-authorizer` | Implementado, sin probar |
| Intenciones `ANSWER_CALL`, `DECLINE_CALL`, `HANG_UP` | `amplify/functions/voice-brain/callIntent.ts` | Probado con frases de ejemplo |
| Cliente SIP.js y simulado | `src/lib/phone/` | Compila, sin probar con Asterisk |
| Pantalla de llamada | `src/components/IncomingCall.tsx` | Prototipo |
| Contactos y llamadas del día | `/familia` | Funcional contra el backend (sin desplegar) |
| Configuración de Asterisk | `telephony/` | Ejemplo sin probar |

El clasificador de voz de llamadas (`callIntent.ts`) lo importan la tableta (respuesta inmediata, sin viaje a la nube) y `voice-brain` (para mantener un solo conjunto de reglas).
