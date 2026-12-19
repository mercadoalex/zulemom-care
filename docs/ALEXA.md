# Skill de Alexa (es-MX)

> Las frases de ejemplo de este documento están de **tú**. Cada persona puede configurarse de **usted** (Configuración › Datos de la persona › Cómo le hablamos): la skill, las respuestas de voz y los recordatorios cambian a la otra forma. Ver ARCHITECTURE.md, "Tú o usted".


La skill es un **custom skill** privado en modo desarrollo. No necesita certificación pública y funciona en tus Echo asociados a la misma cuenta de Amazon con la que entras a developer.amazon.com.

Archivos: `alexa-skill/skill-package/skill.json`, `alexa-skill/skill-package/models/es-MX.json`, `alexa-skill/ask-resources.json`. Backend: `amplify/functions/alexa-handler`.

## Frases

| Frase | Intent | Acción en voiceBrain |
|---|---|---|
| "ya tomé mi pastilla" | ConfirmDoseIntent | `CONFIRM_DOSE` |
| "no quiero tomar la pastilla" | RefuseDoseIntent | `REFUSE_DOSE` (alerta DECISION) |
| "ya comí" | LogMealIntent | `LOG_MEAL` |
| "ya tomé agua" | LogWaterIntent | `LOG_WATER` |
| "me siento mal" | ReportSymptomIntent | `REPORT_SYMPTOM` |
| "qué me toca" / "cómo voy hoy" | AskStatusIntent | `ASK_STATUS` |
| "si ya me tomé la diosmina de las 12" / "qué pastillas me he tomado hoy" | AskDoseTakenIntent (slots `med`, tipo `MEDICINE`, y `time`, `AMAZON.TIME`) | `ASK_DOSE_TAKEN`: contesta con lo anotado hoy; si una toma ya pasó y no está anotada, le pide preguntar a quien la cuida para no tomarla dos veces |
| "necesito ayuda" | CallFamilyIntent | `CALL_FAMILY`: pregunta "¿Qué necesitas?" y espera la respuesta (HelpAnswerIntent, con el tipo `HELP_NEED`; "me siento mal"; UrgentIntent). Si no contesta, urgente. Ver ARCHITECTURE.md, "Necesito ayuda" |
| "es urgente" / "auxilio" / "socorro" | UrgentIntent | `CALL_FAMILY` urgente de inmediato |
| "necesito que me cambien" / "me hice" / "estoy mojada" | NeedChangeIntent | `NEED_CHANGE`: queda como pendiente en /hoy y avisa a la familia (DECISION), sin repetir en 15 min |
| "quiero oír a mi familia" / "pon a Sofi" / "qué me mandaron" | PlayFamilyVoiceIntent (slot `who`, `AMAZON.SearchQuery`) | `PLAY_FAMILY_VOICE`, reproduce el audio |
| "qué libro me recomendaron" | AskBookSuggestionIntent | `ASK_BOOK_SUGGESTION` |
| "me gustó" / "no me gustó" | RateBookLikedIntent / RateBookDislikedIntent | `RATE_BOOK` (alerta INFO) |
| "sigue con mi libro" | ResumeBookIntent | `RESUME_BOOK` |
| pausa, sigue, siguiente | AMAZON.PauseIntent / ResumeIntent / NextIntent | controles de AudioPlayer |
| "sí" / "no" | AMAZON.YesIntent / NoIntent | responde a "¿quieres oírlo?" |
| "estoy aburrida" / "qué hago" / "quiero ver la tele" | BoredIntent | `BORED_SUGGEST` (una sugerencia) |
| "qué hay hoy en la tele" / "a qué hora es mi novela" | AskTvScheduleIntent | `ASK_TV_SCHEDULE` |
| "mañana viene Rosa" / "quién me cuida el sábado" | AskCaregiverIntent (slots `day`, `AMAZON.DATE`, y `person`, `CAREGIVER_NAME`) | `ASK_CAREGIVER`: contesta con Cuidadora y respaldo ("Mañana Rosa descansa. Te acompaña Gaby.") |
| "hasta cuándo viene la cuidadora" / "cuándo descansa" | CaregiverUntilIntent | `ASK_CAREGIVER`: el próximo descanso y cuándo regresa |
| "qué hay de nuevo" / "qué noticias hay" / "repíteme las noticias" | NewsIntent | `ASK_NEWS`: le repite las noticias de la familia de hoy. Al abrir la skill desde las 11:30 se las dice una vez sola (`NEWS_TODAY`) |
| "dile {frase}" | CatchAllIntent (`AMAZON.SearchQuery`) | clasificador del cerebro |
| "mi código es 123456" | LinkIntent | vincula el dispositivo |

Invocación: "Alexa, abre mi cuidadora". Si prefieres otra, cambia `invocationName` en `es-MX.json` (por ejemplo "zulemom"; debe cumplir las reglas de nombres de invocación).

## Audio (AudioPlayer)

`skill.json` declara la interfaz `AUDIO_PLAYER`; sin ella Alexa rechaza las directivas de audio. Si cambia el manifiesto en una skill ya creada, hay que volver a guardar el modelo y reconstruirlo.

- Al abrir la skill, prioridades: (1) es hora de una medicina, (2) voz nueva de la familia ("Sofi te mandó un mensaje. ¿Quieres oírlo?", espera un "sí"), (3) un programa de tele en los próximos 15 minutos, (4) libro sugerido, (5) saludo normal.
- Cuando la respuesta pide decir una frase "Alexa, ..." (rutina de tele o "Alexa, lee ..."), la skill cierra la sesión para que esa frase la atienda Alexa. Ver [TV.md](TV.md).
- La skill no controla el Fire TV; solo sugiere la frase de la Rutina que creó la familia.
- Reproducir: la respuesta lleva voz ("Te habla Sofi, tu nieta.") y una directiva `AudioPlayer.Play` con la URL prefirmada de S3 (HTTPS, 1 hora, generada en el momento). Con `Play` la sesión termina.
- Pausa y reanudar: Alexa devuelve `token` y `offsetInMilliseconds` en `context.AudioPlayer`; la skill pide una URL nueva con ese offset.
- Eventos `AudioPlayer.*`: no admiten voz. `PlaybackStopped` y `PlaybackFinished` guardan el progreso de libros (`BookProgress`) y registran la escucha. `PlaybackFailed` se registra en CloudWatch.
- Audible: no se reproduce desde la skill. "Alexa, lee <título>" lo atiende Alexa de forma nativa con la biblioteca de la cuenta Amazon del Echo.
- Pendiente: encolar el siguiente capítulo en `PlaybackNearlyFinished`; verificar que Alexa siga la redirección de `archive.org` (ver [ENTERTAINMENT.md](ENTERTAINMENT.md)).

## Paso 1: desplegar el backend y obtener el ARN

1. Despliega el backend (sandbox o Hosting). Aún no tienes skill ID, así que `alexa-handler` rechazará todo.
2. Localiza la Lambda `alexa-handler` (consola de Lambda, región us-east-1, nombre que contiene `alexahandler`). Copia su ARN.

## Paso 2: crear la skill

Opción A, consola:
1. https://developer.amazon.com/alexa/console/ask → **Create Skill**.
2. Nombre "Mi cuidadora", idioma **Spanish (MX)**, tipo **Other**, modelo **Custom**, hosting **Provision your own**.
3. En **Build > Interaction Model > JSON Editor** pega `alexa-skill/skill-package/models/es-MX.json` y **Save and Build**.
4. En **Build > Endpoint** elige **AWS Lambda ARN** y pega el ARN de la región default (`us-east-1`).
5. Copia el **Skill ID** (`amzn1.ask.skill.…`).

Opción B, ASK CLI:
```bash
npm i -g ask-cli && ask configure
# editar alexa-skill/skill-package/skill.json: reemplazar REPLACE_WITH_ALEXA_HANDLER_LAMBDA_ARN
cd alexa-skill && ask deploy --target skill-metadata
```

## Paso 3: dar permiso a tu skill (skill ID)

El permiso para `alexa-appkit.amazon.com` se crea en el despliegue y lo limita a tu skill ID.

- Sandbox: `ALEXA_SKILL_ID=amzn1.ask.skill.xxxx npx ampx sandbox`
- Hosting: Amplify console > App settings > Environment variables > `ALEXA_SKILL_ID`, y vuelve a desplegar la rama.

Sin esta variable `alexa-handler` falla cerrado.

## Paso 4: probar

1. En la consola de Alexa: pestaña **Test**, activa **Development**, idioma es-MX. Escribe o di "abre mi cuidadora".
2. En un Echo real: misma cuenta Amazon, idioma del dispositivo Español (México). La skill en desarrollo ya aparece. Di "Alexa, abre mi cuidadora".

## Paso 5: vincular el dispositivo con la persona

1. En la web, entra a `/familia` y pulsa **Generar código para <nombre>**. El código dura 15 minutos.
2. Di: "Alexa, abre mi cuidadora" y luego "mi código es 4 8 2 9 1 7".
3. Alexa confirma. Desde ese momento ese Echo queda ligado a ese Elder (`AlexaLink` en `LINKED`).

Elegimos un código y no account linking OAuth porque para una persona de 86 años con baja visión es mucho más simple: se dicta una sola vez y lo hace un familiar o cuidador. Riesgo: un código de 6 dígitos se puede adivinar. Mitigación actual: vence en 15 minutos y se consume al usarse. Pendiente: limitar intentos por dispositivo.

## Confirmar la pastilla por voz

Al abrir la skill ("Alexa, abre mi cuidadora"), si hay una pastilla pendiente (de 5 minutos antes a 60 minutos después de su hora, hora de CDMX), **es lo primero que pregunta**, antes de mensajes de la familia, tele o libros:

> "{nombre}, ¿ya te tomaste tu pastilla de la presión (Losartán)?" (varias a la misma hora: "¿ya te tomaste tus pastillas de las 9: Losartán y Metformina?")

La respuesta llega por `AMAZON.YesIntent` / `AMAZON.NoIntent` o por el `CatchAllIntent`, y voiceBrain la interpreta (`shared/dose-confirm.ts`, la misma lógica de la tableta):

| Dice | Resultado |
| --- | --- |
| sí, ya, ya me la tomé | TAKEN, `recordedBy: "voz"` ("Registrado por {nombre} (por voz)" en /hoy) |
| no, todavía no, al rato | "Está bien, le recuerdo en 15 minutos". Máximo 2 veces; después ya no se le vuelve a preguntar |
| no quiero, no me la voy a tomar | REFUSED y una alerta DECISION a la familia |
| no se entiende, o "no, pero ya me la tomé" | Pregunta una vez más y luego se detiene. No registra nada |

Sin confirmar a los 30 minutos: una alerta DECISION a la familia ("{nombre} no ha confirmado su pastilla de las 9"). A los 60 minutos: MISSED, sin repetir la alerta (lo ejecuta `check-doses`, cada 15 minutos).

## Recordatorios de pastillas (Alexa Reminders API)

**Una skill personalizada no puede empezar una conversación sola.** Alexa solo habla cuando la persona invoca la skill, así que la skill no puede decir "es hora de su pastilla" por iniciativa propia. Por eso se usan recordatorios: Alexa los dice en voz alta a la hora de cada toma y la persona responde abriendo la skill.

1. La familia activa **Recordatorios de pastillas en Alexa** en `/familia` (campo `AlexaLink.remindersEnabled`).
2. Al abrir la skill, si falta el permiso `alexa::alerts:reminders:skill:readwrite`, la respuesta lleva una **tarjeta de permisos** (`AskForPermissionsConsent`). Se acepta en la app de Alexa. El permiso está declarado en `skill.json`.
3. Con el permiso, la skill crea un recordatorio **diario** por cada hora distinta de `Medication.schedule` (medicinas activas), en `America/Mexico_City`, con el texto: "{nombre}, es hora de tu pastilla. Di: Alexa, abre mi cuidadora" (nombre = `displayName`). Los tokens (`alertToken`) se guardan por hora en `AlexaLink.reminderTokens`. Junto con cada token se guarda el texto; si el nombre o la redacción cambian, el recordatorio se borra y se vuelve a crear la siguiente vez que abre la skill.
4. **Sincronización** (`shared/reminders.ts`, `planReminderSync`): crea los que faltan, borra los que ya no hacen falta (medicina borrada, suspendida o con otra hora) y recrea los que llevan otro nombre. Corre al abrir la skill y con los eventos `SKILL_PERMISSION_ACCEPTED` / `SKILL_PERMISSION_CHANGED` (suscritos en `skill.json`).

Limitación: la Reminders API necesita el token de una solicitud de Alexa, que solo existe cuando la persona usa la skill. Un cambio en las medicinas llega a Alexa la próxima vez que se abre la skill (o al aceptar permisos), no en el instante de guardar. Entre tanto, un recordatorio viejo puede sonar a una hora anterior; la tableta (/zulemom) sigue preguntando a la hora correcta.

Estado: la lógica está probada con datos en memoria (`npm run test:logic`). Las llamadas reales a la Reminders API y la tarjeta de permisos solo se pueden probar con un Echo y la skill desplegada (no hay simulación local).
