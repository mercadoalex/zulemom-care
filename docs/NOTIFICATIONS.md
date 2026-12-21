# Avisos a la familia: reporte diario por correo y SMS de alertas

Dos canales, ambos opcionales y por miembro del equipo (se activan en **/familia → Avisos a la familia**):

| Canal | Cuándo | Servicio AWS | Quién lo recibe |
|---|---|---|---|
| Correo con el resumen del día | todos los días a las 20:00 America/Mexico_City | Amazon SES | miembros con `dailyEmail = true` y correo |
| SMS | al crearse una Alert URGENT o DECISION | AWS End User Messaging SMS | miembros con `smsAlerts = true` y teléfono E.164 |

Los textos están en español por omisión; el correo diario sale en inglés para quien lo elija en Avisos (`NotificationPreference.language`). Los SMS son solo en español. Todos nombran a la persona mayor con su `displayName` (nunca un nombre fijo).
Cada envío (o intento, o salto) queda en el modelo `NotificationLog`, que /familia muestra como **Notificaciones enviadas**.
La lista (Configuración › Avisos) trae las 1,000 más recientes, las más nuevas primero, y se ve de 10 o 20 por página. Un cuadro de búsqueda filtra por persona, canal (SMS, Correo), estado (Enviado, No se envió, Falló), teléfono o texto, sin importar acentos ni mayúsculas; con varias palabras, todas deben aparecer. La lógica está en `shared/list-view.ts`.

## Preferencias

Modelo `NotificationPreference` (una fila por miembro): `dailyEmail`, `smsAlerts`, `quietStart`, `quietEnd` ("HH:mm", hora de
CDMX). Sin fila, todo está apagado (no se envía nada sin que alguien lo active).

- Cada miembro edita las suyas; el administrador del círculo edita las de cualquiera.
- Todas las escrituras pasan por la mutación `saveNotificationPrefs` (Lambda `notification-prefs`), que comprueba en el
  servidor que quien llama sea el administrador del círculo o el propio miembro (`CareMember.cognitoSub` = su sub). El modelo es
  de solo lectura para la cuidadora y no hay campo `owner`: así nadie puede activar avisos a otra persona ni suplantar al
  dueño del registro.
- Las horas de silencio cruzan la medianoche (22:00–07:00). Inicio inclusivo, fin exclusivo. Frenan los SMS de decisión;
  **los URGENT siempre se envían**. No afectan al correo diario.

## Reporte diario (Lambda `daily-report`)

### Horario: EventBridge Scheduler con zona horaria

`defineFunction({ schedule })` (como el de check-doses) crea un schedule de EventBridge Scheduler con la zona **fija en UTC** y
no deja elegir otra; 20:00 de CDMX (UTC-6) sería `cron(0 2 * * ? *)` y se movería de hora local si México volviera al
horario de verano. Por eso el schedule está declarado en `amplify/backend.ts` como `CfnSchedule`, que sí admite
`scheduleExpressionTimezone`:

```ts
scheduleExpression: 'cron(0 20 * * ? *)',
scheduleExpressionTimezone: 'America/Mexico_City',
```

El Scheduler asume un rol que solo puede invocar esa Lambda. Reintentos: 1 como máximo (un fallo no debe repetir correos a
quienes ya lo recibieron). La Lambda no lanza errores por un destinatario: los registra como `FAILED` y sigue.

Repetir un día a mano (consola de Lambda, evento de prueba): `{ "date": "2026-12-08" }`. Actualiza `DailySummary` y vuelve a
enviar el correo.

### Contenido (`amplify/functions/shared/report.ts`, función pura `buildReport`)

Por persona mayor, del día local (00:00–24:00 CDMX): medicinas tomadas / rechazadas / sin registro / pendientes / pospuestas
con quién las registró (o "por voz"); comidas con calificación y texto; líquidos (con la **Glucerna** contada aparte);
ánimo y dolor (lugar e intensidad); alertas del día y las anteriores sin resolver, con si se resolvieron; minutos escuchados
(voces de la familia y libros); llamadas (contestadas, perdidas, de números desconocidos); y la tele programada del día
(la app no puede saber qué vio, solo qué tenía programado).

### Texto del resumen

1. Se llama a Bedrock (Converse) con **Nova Lite** (`us.amazon.nova-lite-v1:0`) y el mismo prompt que la generación
   `dailySummary` (`shared/summary-prompt.ts`). No se invoca la `a.generation` misma porque una Lambda no puede: las operaciones
   personalizadas no admiten `allow.resource`; además `a.generation` solo acepta Claude (hoy Claude Haiku 4.5). El modelo se
   puede cambiar con la variable `SUMMARY_MODEL_ID`, junto con su permiso en `amplify/backend.ts`. Claude 3.5 Haiku, el modelo
   anterior, ya no está vigente en Bedrock.
2. Si falla (sin acceso al modelo, retirado, cuota) o responde vacío, se usa `fallbackSummary`, una plantilla determinista y
   cálida. **El correo siempre llega.** Los datos detallados del correo son siempre los de `buildReport`, no los de la IA.

El texto plano completo del reporte se guarda en `DailySummary` (una fila por persona y día).

### Correo (`shared/report-email.ts`)

HTML y texto plano, en español o inglés según quien lo reciba: `<html lang="es">` o `<html lang="en">`, encabezados reales (h1/h2), listas, letra de 18 px, contraste alto
(#111 sobre blanco), sin imágenes ni tablas de maquetación, enlace con texto descriptivo ("Abrir la app para ver el detalle").
Todo texto del usuario se escapa.

### Configuración (variables de entorno de build, igual que `ALEXA_SKILL_ID`)

| Variable | Qué es |
|---|---|
| `SES_SENDER_EMAIL` | Remitente: una identidad verificada en SES (correo o dominio), p. ej. `avisos@tudominio.mx`. Sin ella el reporte se arma y se guarda, pero no se envía. |
| `APP_URL` | URL de la app (https). Va en el correo y en los SMS. |
| `SUMMARY_MODEL_ID` | Opcional. Perfil de inferencia de Bedrock para el texto. |

Se definen en la consola de Amplify Hosting (Variables de entorno) o en el shell donde corre el sandbox. No son secretos; el
remitente no es sensible. (Si prefieres un secreto de Amplify, cambia `process.env.SES_SENDER_EMAIL` por `secret(...)`).

### Pasos manuales en AWS: SES

SES arranca en **sandbox** por región y cuenta:

1. En SES (misma región que el backend), **Verified identities → Create identity**: verifica el remitente (un correo, o mejor
   un dominio con DKIM). Pon esa dirección en `SES_SENDER_EMAIL`.
2. En sandbox, **cada destinatario también debe estar verificado** (SES le manda un correo con un enlace) y el límite es
   200 correos al día y 1 por segundo. Verifica a Alejandro, Gaby y Paco.
3. Para enviar a cualquier dirección: **Account dashboard → Request production access** (tipo "Transactional", describe
   que son reportes diarios a familiares que se dieron de alta, con baja desde la app). Suele tardar ~24 h.
4. Opcional recomendado: configuration set con eventos de rebote y queja.

El permiso IAM de la Lambda es `ses:SendEmail` sobre `identity/*` de la cuenta y la región del backend.

Costo: SES cobra 0.10 USD por 1 000 correos. Con 3 destinatarios al día son ~90 correos al mes: menos de 1 centavo.
Bedrock (Nova Lite, ~1 500 tokens por reporte): menos de 1 centavo al mes.

## SMS de alertas (Lambda `alert-notifier`)

### Qué se envía

Al crearse una `Alert` con severidad **URGENT** o **DECISION**, un SMS a cada miembro activo con `smsAlerts = true` y un
teléfono E.164 (`+525512345678`). **INFO nunca va por SMS.** Ejemplo (una sola parte, 160 caracteres como máximo):

```
Zulemom: dolor de pecho reportado 14:32. Abra la app: https://app.ejemplo.mx
```

(El nombre es el `displayName` de la persona mayor; la hora es de CDMX.) El texto no lleva datos médicos más allá del tipo de
alerta. Los acentos á é í ó ú se quitan (`gsmSafe`): un solo carácter fuera del alfabeto GSM-7 pasa el mensaje a UCS-2 (70
caracteres por parte) y lo encarece; ñ, ¿ y ¡ se conservan.

### Disparador: DynamoDB Stream de la tabla Alert (no un helper compartido)

Las alertas se crean en cuatro sitios: `check-doses`, `voice-brain`, `phone-bridge` y la propia web (`Hoy.tsx`, con la sesión
del usuario). Un helper compartido solo cubriría a las Lambdas: la web escribe directo en AppSync y no puede ni debe enviar
SMS (necesitaría credenciales de envío en el navegador). Un helper además exige acordarse de llamarlo en cada lugar nuevo.
El stream es un único punto, corre en el servidor y cubre también lo que se agregue mañana. Costo: algo de latencia (segundos)
y un retraso en conseguir la alerta, que aquí no importa. Solo se procesan eventos `INSERT` (filtro en el event source),
`retryAttempts: 2` y el handler nunca lanza por un fallo de envío: un SMS repetido es peor que uno perdido.

### Límite de frecuencia y horas de silencio

- **Máximo 1 SMS por tipo de alerta y persona mayor cada 10 minutos.** `Alert` no tiene un campo de tipo, así que se deduce del
  texto (`alertKind`: dolor, ayuda, caída, respirar, dosis, llamada, otro). La clave es `<severidad>:<tipo>`, así que una
  DECISION de dolor nunca frena a una URGENT de dolor. La memoria del límite son los envíos exitosos en `NotificationLog`; los
  fallidos y saltados no cuentan. Es una comprobación "leer y luego escribir": dos alertas del mismo tipo que lleguen en el
  mismo instante por fragmentos distintos del stream podrían enviarse las dos (raro; el costo es un SMS de más).
- **Horas de silencio** (por miembro, hora de CDMX, pueden cruzar la medianoche): se saltan los SMS de DECISION. **URGENT
  siempre sale**, y también está sujeto al límite de 10 minutos.
- Los saltados se registran en `NotificationLog` con el motivo y se ven en /familia.

### Servicio elegido: AWS End User Messaging SMS (`pinpoint-sms-voice-v2`), no SNS

Ambos pueden llegar a México (+52); se eligió End User Messaging SMS porque es el servicio de SMS actual de AWS (el SMS de SNS
corre sobre él), `SendTextMessage` permite fijar el origen (Sender ID o pool), `MaxPrice` por mensaje, un *configuration set*
con eventos de entrega y listas de baja, y tiene su propio límite de gasto. Según la tabla oficial de países
(<https://docs.aws.amazon.com/sms-voice/latest/userguide/phone-numbers-sms-by-country.html>) México admite **Sender ID sin
registro** y *short codes* dedicados, **no admite long codes** para enviar SMS, y admite SMS bidireccional.

### Identidad de origen para México

- Lo más simple: un **Sender ID alfanumérico** (p. ej. `ZulemomCare`, 3–11 caracteres) solicitado en la consola de End User
  Messaging SMS (Sender IDs → Request). En México no exige registro previo. Pon su nombre (o su ARN) en
  `SMS_ORIGINATION_IDENTITY`. Confirma la entrega en un teléfono real: los Sender ID unidireccionales pueden mostrarse como un
  número genérico según el operador.
- Alternativa más cara y con más control: un **short code dedicado** (solicitud, aprobación del operador, tarifa mensual) o un
  pool con ese short code.
- Sin identidad configurada el handler envía sin origen y AWS elige una ruta compartida; en México puede fallar o no
  entregarse. Para uso real, configura una.

### Sandbox, destinatarios verificados y paso a producción

Las cuentas nuevas están en el **SMS sandbox** (documentación: <https://docs.aws.amazon.com/sms-voice/latest/userguide/sandbox.html>):

- Gasto mensual máximo de **USD 1.00**.
- Solo se puede enviar a **números de destino verificados** (hasta 10). En la consola: *Protect/Sandbox → Add verified
  destination number*; AWS manda un código por SMS al teléfono (el primero es gratis) y se confirma en la consola. Verifica el
  teléfono de cada miembro que activará `smsAlerts`.
- Para enviar a cualquier número: caso de soporte → *Account and Billing → Service Quotas → AWS End User Messaging SMS
  (Pinpoint) → General Limits → SMS Production Access = 1*, indicando tipo **Transaccional**, países (México), cómo se dan de
  alta los destinatarios (se activan ellos mismos en la app) y la plantilla del mensaje. Hay que pedirlo por cada región.

### Límite de gasto

- Límite mensual de la cuenta: en la consola de End User Messaging SMS (*Account settings → SMS spend limit*) o con Service
  Quotas. En el sandbox es de 1 USD; en producción súbelo solo a lo que necesites (con 3 destinatarios, 10 USD al mes
  sobran) para que un error o abuso no se convierta en una factura. Configura además una alarma de AWS Budgets.
- Cada mensaje lleva `MaxPrice: 0.25` (USD): AWS rechaza el envío si el precio por parte supera ese tope.
- El límite de 10 minutos por tipo y persona mayor acota el volumen aun si una Lambda crea muchas alertas.

### Variables y permisos

| Variable | Qué es |
|---|---|
| `SMS_ORIGINATION_IDENTITY` | Sender ID, número, pool, o su ARN/ID (ver arriba). |
| `SMS_CONFIGURATION_SET` | Opcional. Configuration set para eventos de entrega. |
| `APP_URL` | URL de la app, para el texto del SMS. |
| `HELP_SCHEDULER_ROLE_ARN` | Lo pone `backend.ts`: rol con el que EventBridge Scheduler invoca la revisión de 5 minutos de "necesito algo". |

La Lambda tiene `sms-voice:SendTextMessage` (esta acción no admite restringir por destino), lectura del stream de `Alert`, `scheduler:CreateSchedule` solo para horarios `zc-ayuda-*` e `iam:PassRole` solo de su rol del Scheduler. Los SMS de "Necesito ayuda" llevan el enlace "Ya voy" (ver ARCHITECTURE.md).

### Costos estimados

México: unos **USD 0.10 por SMS** (<https://aws.amazon.com/end-user-messaging/pricing/>; la tarifa depende del operador del
destino) más la renta mensual del origen si es un short code. Con 3 destinatarios y de 0 a 3 alertas al día, de 0 a 9 SMS al
día: hasta unos 27 USD al mes en el peor caso, normalmente menos de 5. Un Sender ID no tiene renta mensual (confírmalo al
solicitarlo en la consola).

## Modo demo

En `npm run dev:demo` no se llama a SES ni a SMS. **/familia → Notificaciones enviadas** muestra el mismo registro
(`NotificationLog`) con los envíos **simulados**: quién, canal, texto, hora y, si no se envió, el motivo. Las alertas que se
crean en la demo (voz, "no quiso tomarla", dolor) pasan por la misma lógica de `alert-notifier` (el stream se simula en el
cliente). El botón **Generar reporte de hoy** abre la vista previa del correo con los datos de hoy y lo "envía" a quienes
tienen el correo diario activado.

## Pruebas

`npm run test:logic` cubre el constructor del reporte (Glucerna, dolor, atribución, zona CDMX), la plantilla, el correo,
la ejecución completa con IA, sin IA y con fallos de SES. `npm run test:demo` cubre el modo demo.
