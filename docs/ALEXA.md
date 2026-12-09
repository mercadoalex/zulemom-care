# Skill de Alexa (es-MX)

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
| "necesito ayuda" | CallFamilyIntent | `CALL_FAMILY` (alerta URGENT) |
| "dile {frase}" | CatchAllIntent (`AMAZON.SearchQuery`) | clasificador del cerebro |
| "mi código es 123456" | LinkIntent | vincula el dispositivo |

Invocación: "Alexa, abre mi cuidadora". Si prefieres otra, cambia `invocationName` en `es-MX.json` (por ejemplo "zulemom"; debe cumplir las reglas de nombres de invocación).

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

## Fase 2: recordatorios de pastillas con Alexa Reminders API (stub)

No implementado. Plan:
1. Añadir en `skill.json` el permiso `alexa::alerts:reminders:skill:readwrite` y pedirlo con una tarjeta de permisos (`AskForPermissionsConsent`) cuando la persona vincula el dispositivo.
2. Crear los recordatorios durante una sesión de la skill con `ReminderManagementServiceClient` (usa el `apiEndpoint` y el `apiAccessToken` del evento).
3. Por cada `Medication.schedule` ("HH:mm"), crear un recordatorio recurrente con la zona horaria del Elder (hoy pendiente en el modelo).
4. Mantenerlos sincronizados cuando cambie el horario.

Mientras tanto, el recordatorio proactivo vive en el Modo Zulemom (web) mientras la tableta esté abierta.
