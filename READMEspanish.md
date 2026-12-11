[English](README.md) | Español

<p align="center">
  <img src="public/logo.svg" alt="Zulemom Care" width="300">
</p>

# Zulemom Care

Web app para familias que cuidan a distancia a una persona mayor. Proyecto para el hackathon AWS "Amplify Your Ideas" (7 dic 2026 – 15 ene 2027), categoría #social-good.

La usuaria real es Zulemom, 86 años, con baja visión, casi siempre en cama. Los cuidadores (Rosa, en el modo demo) registran medicina, comida, agua y ánimo en segundos. La familia solo recibe alertas cuando hay que decidir algo, y un resumen diario con IA. Zulemom también puede hablar: desde una tableta (`/zulemom`) o desde un Echo con Alexa. Y se entretiene: oye mensajes de voz de sus nietas, recibe sugerencias de audiolibros y retoma libros de dominio público ([docs/ENTERTAINMENT.md](docs/ENTERTAINMENT.md)). Tele: la familia crea Rutinas de Alexa para el Fire TV y la app se las sugiere ([docs/TV.md](docs/TV.md)). Prototipo de teléfono: la tableta contesta llamadas del teléfono fijo solo cuando ella dice "contesta" ([docs/TELEPHONY.md](docs/TELEPHONY.md)).

> Estado: scaffold. Las pantallas están casi vacías y varias funciones son stubs (ver "Estado").

## Arquitectura

AWS Amplify Gen 2 (us-east-1):

- **Frontend**: React + Vite + TypeScript, Amplify UI (`Authenticator`), Amplify Hosting.
- **Auth**: Cognito con email, grupos `FAMILY` y `CAREGIVER`.
- **Data**: AppSync + DynamoDB. Modelos: CareCircle, Elder, Medication, DoseEvent, CareLog, VitalReading, BedCareEvent, Alert, DailySummary, AlexaLink, FamilyVoice, ListeningSession, BookSuggestion, BookProgress, TvRoutine, PhoneContact, CallLog.
- **Storage**: S3, `prescriptions/{entity_id}/*` y `family-voices/{entity_id}/*` (MP3).
- **Funciones**: `check-doses` (cada 15 min), `parse-prescription` (Bedrock Nova), `voice-brain` (cerebro de voz), `speak` (Polly), `alexa-handler` (con AudioPlayer), `media-url`, `free-books` (LibriVox), `phone-bridge` y `phone-authorizer` (telefonía).
- **IA**: Bedrock Nova Lite (resumen del correo diario, recetas) y AI Kit `dailySummary` (Claude Haiku 4.5).

Diagrama y modelo de autorización: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Skill de Alexa: [docs/ALEXA.md](docs/ALEXA.md). Entretenimiento: [docs/ENTERTAINMENT.md](docs/ENTERTAINMENT.md). Telefonía: [docs/TELEPHONY.md](docs/TELEPHONY.md). Tele: [docs/TV.md](docs/TV.md). Prueba del Amplify skill: [docs/AGENT_TOOLKIT_PROOF.md](docs/AGENT_TOOLKIT_PROOF.md).

## Rutas

| Ruta | Para quién | Qué es |
|---|---|---|
| `/hoy` | Ambos roles (pantalla de inicio tras iniciar sesión) | Tomas, cuidados en cama (postura, piel, movilización), presión y peso, compañía, registro rápido (comida, líquidos, sueño, baño, señales) |
| `/familia` | Familia | Voces de la familia, estante de libros, libros libres, minutos escuchados, vinculación de Alexa |
| `/medicinas` | Familia | Medicinas y recetas |
| `/analisis` | Ambos roles | Análisis de hábitos con gráficas SVG y observaciones por reglas (no es diagnóstico; ver `docs/ANALISIS.md`) |
| `/zulemom` | Zulemom (tableta) | Botones gigantes "Hablar" y "Escuchar a mi familia", y el botón rojo URGENCIA |

## Requisitos

- Node.js 22 y npm.
- Cuenta AWS con credenciales configuradas (`aws sts get-caller-identity`) y región `us-east-1`.
- Región con acceso a Bedrock (Nova y Claude) y Polly.

## Probar sin backend (modo demo)

`npm run dev:demo`: todas las pantallas con datos de ejemplo, sin AWS ni LocalStack. Selector de roles: Familia (Alejandro) o Cuidadora (Rosa); ambos entran a `/hoy`. Ver [docs/DEMO.md](docs/DEMO.md).

## Correr en local

```bash
npm ci
export AWS_REGION=us-east-1
npx ampx sandbox          # despliega un backend personal y genera amplify_outputs.json
# en otra terminal:
npm run dev
```

Sin `amplify_outputs.json` la app compila y muestra un aviso de configuración. Con la skill de Alexa, arranca el sandbox con `ALEXA_SKILL_ID=... npx ampx sandbox` (ver [docs/ALEXA.md](docs/ALEXA.md)).

Comprobaciones:

```bash
npm run build                  # frontend
npx tsc -p amplify --noEmit    # backend (requiere haber corrido el sandbox una vez: genera .amplify/generated)
npm run test:logic             # lógica de las Lambdas con datos en memoria, sin AWS
npm run test:demo              # modo demo: seed + lógica real de voz contra el cliente en memoria
scripts/synth-check.sh         # sintetiza el backend (CDK) sin credenciales
scripts/smoke-sandbox.sh       # prueba de humo contra un sandbox desplegado (ver el script)
```

Validación local con LocalStack: ver [docs/LOCALSTACK.md](docs/LOCALSTACK.md). Con una licencia que no incluya AppSync y Cognito no se puede desplegar el backend ahí.

## Desplegar en Amplify Hosting

1. Sube el repo a GitHub.
2. Amplify console > **Create new app** > GitHub > elige repo y rama `main`. Amplify detecta `amplify.yml`.
3. Si la consola pide un rol de servicio, créalo con la política `AmplifyBackendDeployFullAccess`.
4. En **Environment variables** añade `ALEXA_SKILL_ID` (cuando tengas la skill).
5. En **Rewrites and redirects** añade una regla SPA: origen `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp|mp3)$)([^.]+$)/>`, destino `/index.html`, tipo `200 (Rewrite)`.
6. Guarda y despliega.

## Estimación de costos (placeholder, a validar con la calculadora de AWS)

| Servicio | Supuesto | Costo mensual aprox. |
|---|---|---|
| Amplify Hosting | build y tráfico bajos | dentro del free tier |
| Cognito | < 50 usuarios | $0 |
| AppSync + DynamoDB | miles de operaciones | ~$0 a unos centavos |
| Lambda | `check-doses` ~2 900 ejecuciones/mes | $0 |
| S3 (voces, recetas) | unos MB | $0 |
| Bedrock (Nova + Claude) | cientos de llamadas cortas | ~$1 |
| Polly neural | ~100 frases cortas/día | ~$1 a $3 (5 M de caracteres gratis el primer año) |

Bedrock y Polly no tienen free tier equivalente a los demás servicios: ponles un presupuesto en AWS Budgets.

## Estado

| Pieza | Estado |
|---|---|
| Auth, Data, Storage, rutas | Listas |
| Modo Zulemom (voz, Polly, recordatorio) | Implementado, sin probar contra backend |
| `voice-brain` | Reglas funcionales; Bedrock en TODO |
| `speak`, `alexa-handler`, `parse-prescription` | Implementadas, sin probar |
| `check-doses` | Implementada (genera dosis del día, MISSED a los 30 min y alerta); sin probar con datos reales |
| `/hoy`, `/medicinas`, alertas y resumen en `/familia` | Vacías (TODO) |
| Voces de la familia (grabar, MP3, reproducir en web y Alexa) | Implementado, sin probar contra AWS ni en un Echo |
| Estante de Zulemom (sugerencias, anuncio, calificar) | Implementado, sin probar |
| Libros libres LibriVox (buscar, agregar, retomar) | Implementado; encolado de capítulos y redirecciones de archive.org pendientes |
| Resumen diario con minutos escuchados | Pendiente (el resumen no está cableado) |
| Tele (rutinas de Alexa registradas, programa del día, "estoy aburrida") | Implementado, sin probar contra AWS ni con un Fire TV. La skill NO controla el Fire TV |
| Telefonía (contestar con la voz, contactos, llamadas) | Prototipo detrás de `VITE_ENABLE_PHONE`; sin probar con Asterisk ni HT813 |
| Recordatorios con Alexa Reminders | Fase 2, documentado |

## Pasos manuales

1. Instalar el Amplify skill en el AWS Agent Toolkit y capturar la prueba (ver `docs/AGENT_TOOLKIT_PROOF.md`).
2. Credenciales AWS y región `us-east-1`; en una cuenta nueva, bootstrap de CDK desde la consola de Amplify.
3. Bedrock > **Model catalog** (us-east-1): probar **Nova Lite** y **Claude Haiku 4.5** una vez en el playground. Claude pide aceptar el acuerdo de Anthropic la primera vez.
4. Polly: comprobar que la voz neural es-MX (`Mia`) está disponible en la región.
5. Conectar el repo de GitHub en Amplify Hosting (sección anterior).
6. Alexa: crear la skill en developer.amazon.com, copiar su Skill ID a `ALEXA_SKILL_ID`, redeploy ([docs/ALEXA.md](docs/ALEXA.md)).
7. Crear usuarios y asignarlos a los grupos `FAMILY` / `CAREGIVER` (Cognito), y crear el primer CareCircle y Elder.
8. Presupuesto en AWS Budgets.
9. Voces de la familia: dar permiso de micrófono al navegador en la tableta y en los teléfonos que graben (HTTPS requerido).
10. Audible: comprar los libros en la cuenta de Amazon del Echo de Zulemom. La app no puede hacerlo ni comprobarlo.
11. Alexa: después de actualizar `skill.json` (interfaz `AUDIO_PLAYER`) y el modelo, volver a guardar y construir la skill, y probar en un Echo real la reproducción de libros de archive.org.
12. Revisar la licencia de cada libro libre antes de usarlo fuera de EE. UU.
13. Telefonía (opcional): comprar el HT813, preparar la Pi con `telephony/`, crear el token en SSM y activar `VITE_ENABLE_PHONE=true`. Ver `docs/TELEPHONY.md` (incluye la lista de compras y el plan de pruebas).
14. Tele: activar HDMI-CEC en la tele y en el Fire TV, crear las Rutinas en la app de Alexa y registrarlas en `/familia > Tele` con la misma frase (guía en `docs/TV.md`). Si la tele usa cable o Izzi con caja propia, probablemente no se pueda controlar.

## Créditos

Aplicación desarrollada con mucho ❤️ por **Alejandro Mercado** (mercadoalex[at]gmail.com) para:

- Cuidadores familiares que atienden a un padre, madre, cónyuge o ser querido en el hogar
- Familiares que viven lejos y no siempre pueden estar presentes en persona
- Hermanos adultos que coordinan entre sí las responsabilidades de cuidado
- Cónyuges y parejas que gestionan la salud de un ser querido en el día a día

## Licencia

Código original creado para el hackathon. El directorio `.kiro/skills/aws-amplify` es una copia del skill oficial de AWS (repo `aws/agent-toolkit-for-aws`) y conserva su licencia.
