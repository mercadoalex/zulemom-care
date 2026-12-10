# Avisos a la familia: reporte diario por correo y SMS de alertas

Dos canales, ambos opcionales y por miembro del equipo (se activan en **/familia → Avisos a la familia**):

| Canal | Cuándo | Servicio AWS | Quién lo recibe |
|---|---|---|---|
| Correo con el resumen del día | todos los días a las 20:00 America/Mexico_City | Amazon SES | miembros con `dailyEmail = true` y correo |
| SMS | al crearse una Alert URGENT o DECISION | AWS End User Messaging SMS | miembros con `smsAlerts = true` y teléfono E.164 |

Todos los textos están en español y nombran a la persona mayor con su `displayName` (nunca un nombre fijo).
Cada envío (o intento, o salto) queda en el modelo `NotificationLog`, que /familia muestra como **Notificaciones enviadas**.

## Preferencias

Modelo `NotificationPreference` (una fila por miembro): `dailyEmail`, `smsAlerts`, `quietStart`, `quietEnd` ("HH:mm", hora de
CDMX). Sin fila, todo está apagado (no se envía nada sin que alguien lo active).

- Cada miembro edita las suyas; la familia (FAMILY) edita las de cualquiera.
- Todas las escrituras pasan por la mutación `saveNotificationPrefs` (Lambda `notification-prefs`), que comprueba en el
  servidor que quien llama sea de la familia del círculo o el propio miembro (`CareMember.cognitoSub` = su sub). El modelo es
  de solo lectura para la cuidadora y no hay campo `owner`: así nadie puede activar avisos a otra persona ni suplantar al
  dueño del registro.
- Las horas de silencio cruzan la medianoche (22:00–07:00). Inicio inclusivo, fin exclusivo. Frenan los SMS de decisión;
  **los URGENT siempre se envían**. No afectan al correo diario.

## Reporte diario (Lambda `daily-report`)

### Horario: EventBridge Scheduler con zona horaria

`defineFunction({ schedule })` crea una regla de EventBridge **en UTC**; 20:00 de CDMX sería "02:00 UTC" y se movería de hora
local si México volviera al horario de verano. Por eso la programación está en `amplify/backend.ts` como
`CfnSchedule` de **EventBridge Scheduler**, que admite `scheduleExpressionTimezone`:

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

1. Se llama a Bedrock (Converse) con el **mismo modelo y prompt que la generación `dailySummary`** (Claude 3.5 Haiku,
   `shared/summary-prompt.ts`). No se invoca la `a.generation` misma porque una Lambda no puede: las operaciones
   personalizadas no admiten `allow.resource`. El modelo se puede cambiar con la variable `SUMMARY_MODEL_ID` (Claude 3.5 Haiku
   puede quedar retirado por AWS; entonces conviene apuntar a un modelo vigente y dar acceso en Bedrock).
2. Si falla (sin acceso al modelo, retirado, cuota) o responde vacío, se usa `fallbackSummary`, una plantilla determinista y
   cálida. **El correo siempre llega.** Los datos detallados del correo son siempre los de `buildReport`, no los de la IA.

El texto plano completo del reporte se guarda en `DailySummary` (una fila por persona y día).

### Correo (`shared/report-email.ts`)

HTML y texto plano, en español: `<html lang="es">`, encabezados reales (h1/h2), listas, letra de 18 px, contraste alto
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
Bedrock (Claude 3.5 Haiku, ~1 000 tokens por reporte): centavos al mes.

## Pruebas

`npm run test:logic` cubre el constructor del reporte (Glucerna, dolor, atribución, zona CDMX), la plantilla, el correo,
la ejecución completa con IA, sin IA y con fallos de SES. `npm run test:demo` cubre el modo demo.
