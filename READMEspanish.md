[English](README.md) | Español

<p align="center">
  <img src="public/logo.png" alt="Zulemom Care" width="300">
</p>

<h3 align="center">Cuidar juntos a quien nos cuidó.</h3>

<p align="center">
  <a href="https://zulemom.care"><strong>Abrir la app</strong></a> ·
  <a href="#pruebela">Cuentas de prueba</a> ·
  <a href="docs/VIDEO_GUION.md">Guion del video</a> ·
  <a href="docs/ARCHITECTURE.md">Arquitectura</a>
</p>

# Zulemom Care

Mi mamá tiene 86 años. Casi no ve y ya no se levanta de la cama. La cuidamos entre varios, y no vivimos en la misma
casa. Todos los días salían las mismas preguntas en distintos chats: *¿ya se tomó la pastilla? ¿quién la cambió de
postura? ¿comió?* Las respuestas llegaban tarde, o nunca.

**Zulemom Care** es la app que hicimos para ella: un solo lugar donde la cuidadora anota en segundos, la familia ve el
día completo desde donde esté y solo recibe avisos cuando hace falta, y Zulemom tiene una tableta hecha para sus ojos.

Hackathon de AWS **"Amplify Your Ideas"** · **#social-good** · hecha con **AWS Amplify Gen 2** y **Kiro**, con el skill
de Amplify del AWS Agent Toolkit ([prueba](docs/AGENT_TOOLKIT_PROOF.md)).

<p align="center">
  <img src="docs/screenshots/tablet-photos.png" alt="La tableta de Zulemom con una foto de la familia, la hora, el día y el pie en letra grande" width="720">
</p>

## Para quien evalúa (guía de 2 minutos)

**Qué es:** una app de cuidado para una persona real: mi mamá, de 86 años, con glaucoma y diabetes, que ya no se levanta de
la cama. La cuidadora anota en segundos, la familia ve el día desde cualquier lugar, y ella tiene una tableta y una skill de
Alexa hechas para alguien que casi no ve. Categoría: **#social-good** (salud, personas mayores atendidas en casa).

| Criterio | Dónde mirar |
|---|---|
| **Innovación** | "Necesito ayuda" pregunta qué necesita, avisa primero a la cuidadora **que está de turno** y a la familia solo si nadie contesta, y cuando alguien toca "Ya voy" la tableta se lo dice en voz alta. Un mismo cerebro de voz sirve a la tableta y a Alexa. A cada persona se le habla de tú o de usted, según decide el administrador. |
| **Ejecución** | 27 modelos de DynamoDB con listas de miembros por registro; los permisos del administrador y la validación de los formularios se cumplen en el **servidor** (Lambdas `circle-write` y `media-url`), no solo en la pantalla; cada formulario valida antes de enviar, muestra el error junto al campo y avisa el progreso y el resultado; historial de cambios; exportar y eliminar la cuenta; aviso de privacidad preliminar (`/privacidad`). **932 pruebas de lógica y 36 del demo**, lint sin errores, verificación de plantillas de CloudFormation, español e inglés. **Accesibilidad:** 0 problemas WCAG 2.1 A/AA con axe-core en 16 pantallas (incluidas la tableta, el menú del celular y el memorial público). **Carga por partes:** la primera descarga bajó de 526 KB a 331 KB comprimidos; el código del teléfono y del MP3 solo se baja cuando se usa. Los cambios del memorial, de las sesiones y del registro de tomas pasaron además por una revisión independiente del código con un segundo agente, y se corrigió lo que encontró. Ver [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). |
| **Utilidad e impacto** | Una usuaria concreta con un problema real. Sustituye a un grupo de WhatsApp donde "¿ya se tomó la pastilla?" quedaba sin respuesta. No diagnostica: el análisis son reglas fijas y revisadas ([docs/ANALISIS.md](docs/ANALISIS.md)). |
| **Agent Toolkit** | Prueba de que el skill de Amplify se instaló y se usó: [docs/AGENT_TOOLKIT_PROOF.md](docs/AGENT_TOOLKIT_PROOF.md). |

**App publicada, con un clic:** [/AmplifyYourIdeas](https://zulemom.care/AmplifyYourIdeas) abre el inicio de sesión con una cuenta de prueba compartida ya escrita (familiar o cuidadora, sin permisos de administrador; ver [docs/EVALUACION.md](docs/EVALUACION.md)).
**Pruébela sin AWS:** `npm ci && npm run dev:demo` (datos de muestra en el navegador; ver [docs/DEMO.md](docs/DEMO.md)).
**Qué hace falta en la casa:** [qué hace falta](#qué-hace-falta-en-la-casa) y [docs/DESACOPLAMIENTO.md](docs/DESACOPLAMIENTO.md).
**Licencia:** Apache-2.0 ([LICENSE](LICENSE)).

## Qué hace

**Para Zulemom: su tableta** (`/zulemom`)
- Letra enorme y botones gigantes, amarillo sobre negro para su poca visión. Nada más en la pantalla.
- A la hora de cada medicina **le pregunta en voz alta** si ya se la tomó, y ella contesta con la voz o con un botón.
- **"Necesito ayuda" le pregunta qué necesita:** algo (su pomada, agua), se siente mal o es urgente. Lo práctico va a la
  cuidadora **de turno**; si nadie contesta en 5 minutos, a la familia. Si se siente mal o es urgente, a todos a la vez.
  Dolor de pecho, una caída o no contestar se tratan como urgencia de inmediato.
- **"Ya voy":** cada SMS de aviso trae su propio enlace. Cuando Rosa lo toca, la tableta le dice en voz alta a Zulemom
  "Rosa ya viene en camino".
- **Botón de URGENCIA:** 5 segundos para cancelar y luego la familia y la cuidadora de turno reciben un SMS.
- **Fotos de la familia como salvapantallas:** cuando nadie usa la tableta, las fotos de la familia llenan la pantalla
  con la hora, el día y el pie en letra grande ("Sofi, tu nieta"). Un toque las quita. Nunca tapan una pregunta de
  pastilla, una llamada ni el botón de urgencia.
- **Pastillero:** si la familia usa pastillero semanal (un color por día; mañana, tarde y noche), la pregunta de la
  pastilla dice la cajita y el compartimento ("sus pastillas de la tarde, en la cajita del jueves"). Hay una guía
  imprimible para llenarlo.
- **Noticias de la familia:** cumpleaños y noticias que escriben la familia o la cuidadora ("Hoy es el examen profesional
  de Fernanda"). La tableta y Alexa se las dicen una vez, en su primera interacción desde las 11:30, y se las repiten
  cuando pregunta "¿qué hay de nuevo?".
- **Puede preguntar** "¿ya me tomé la pastilla de las 12?" o "¿mañana viene Rosa?", y se le contesta con lo anotado y
  con el horario de la cuidadora.
- **Un círculo rojo con el número** en "Ver fotos de mi familia" y "Escuchar a mi familia" cuando llegó algo nuevo.
- Mensajes de voz de sus nietas, audiolibros y rutinas de tele con Alexa.
- **Su audiolibro de Audible, desde la tableta:** un botón, y la tableta le dice la orden a su Echo ("Alexa, reproduce … de Audible") con una voz de Polly. Sin API de Audible ni trucos con el DRM: solo libros que la familia confirma que ya están en su biblioteca. Detalle en [docs/AUDIOLIBRO_ECHO.md](docs/AUDIOLIBRO_ECHO.md).

**Para la cuidadora** (celular)
- Anota tomas, presión, comidas, líquidos, sueño, baño y cambios de postura con uno o dos toques.
- **Cuidados en cama:** cambio de postura cada 2 o 3 horas (lo indica su médico). Pasado ese tiempo, la app lo marca
  en rojo para prevenir llagas.
- **Foto de cada medicina** (la caja o la pastilla) y su cajita y compartimento del pastillero en "Ahora toca", para
  encontrarla rápido.

**Para la familia** (desde donde esté)
- Tablero **Hoy:** lo que toca ahora, lo atrasado y cómo va el día.
- **Correo diario a las 8 p. m.** con un resumen escrito con Amazon Bedrock (Nova Lite), y **SMS** solo cuando algo
  es urgente o pide una decisión.
- **Análisis:** tendencias de presión, peso, sueño, comidas y baño, con observaciones por reglas. Orienta;
  **no diagnostica**.
- **Cuidadora y respaldo:** el horario de la cuidadora (días y horas), un calendario del mes con descansos y quién la
  cubre, "por definir" mientras se busca a alguien, y el mensaje listo para pedir reemplazo a agencias de confianza.
- **Fotos y voces de la familia:** cada quien sube desde su celular. La foto de la persona (opcional) sale en Hoy y en la ficha para una cuidadora de reemplazo.
- **Dar de baja a una persona, con un memorial si falleció:** el administrador elige el motivo, descarga un ZIP con su información y escribe "Si entiendo". Si falleció, se puede crear un **memorial** (foto, unas palabras, fotos elegidas, mensajes de la familia y velas) que se comparte con un enlace que se puede apagar. El administrador lo puede **editar** después (ortografía, fotos, foto principal), **destacar** un mensaje de la familia hasta arriba y borrar mensajes; cada familiar puede borrar los suyos. Quien lo visita enciende una vela y, si quiere, deja su nombre y desde dónde: **solo la familia ve quién fue**; la página pública muestra solo el número. Un círculo cuida hasta 3 personas y tiene hasta 30 miembros activos.

## Responsable desde el diseño

- **Solo el círculo de cuidado ve los datos.** Cada registro lleva las listas de miembros de su círculo y AppSync las
  hace cumplir, no solo la interfaz ([modelo de autorización](docs/ARCHITECTURE.md)).
- **Un administrador por círculo** (quien registró a la persona). Solo él entra a Configuración e invita; la invitación
  crea la cuenta en Cognito y manda un correo con la marca y una contraseña temporal. Sus permisos se cumplen en el
  servidor: la persona, las medicinas y el equipo son de solo lectura para la familia y se guardan con funciones Lambda
  que comprueban al administrador. Cualquiera puede marcar el pastillero.
- **Historial de cambios:** cada edición de medicinas, de los datos de la persona y del equipo se anota en el servidor,
  con quién y qué ([docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)).
- **Sus datos son suyos:** el administrador puede exportar todo en un ZIP (CSV, fotos, voces) y eliminar la cuenta
  escribiendo "Si entiendo". Las recetas escaneadas caducan a los 30 días; los respaldos de DynamoDB (hasta 35 días) y
  los registros de Lambda sobreviven a la eliminación.
- **Sin diagnósticos.** El análisis usa reglas fijas y revisadas (sin IA) y siempre remite al médico ([docs/ANALISIS.md](docs/ANALISIS.md)).
- **Privacidad:** las fotos se reducen y **pierden su ubicación GPS** antes de subirse; los archivos viven en S3 y solo
  se muestran con URLs firmadas de corta duración, después de comprobar que quien pide es del círculo.
- **Un pedido de ayuda nunca se calla:** los avisos de ayuda no tienen límite de frecuencia, y si no contesta es urgente.
  El enlace "Ya voy" es único por SMS, vence en 24 horas y solo contesta al tocar el botón (no cuando el teléfono lo
  abre para la vista previa).
- **Nunca estorba:** el salvapantallas, las alertas y las horas de silencio están pensados para que lo importante
  siempre se vea.
- **Español e inglés**, según el navegador de cada quien (con un botón para cambiar). Las páginas impresas salen en el idioma de la pantalla y el correo diario, en el que elija cada persona. La voz y los SMS son solo en español. Lo que escribe la familia no se traduce.
- **Tú o usted** por persona, lo decide el administrador; la tableta, Alexa y los recordatorios lo siguen.

<p align="center">
  <img src="docs/screenshots/today.png" alt="Tablero Hoy: lo que toca ahora, medicinas, presión, postura, comidas, líquidos y ánimo" width="49%">
  <img src="docs/screenshots/tablet-pill.png" alt="La tableta de Zulemom preguntando por su pastilla en letra gigante" width="49%">
  <img src="docs/screenshots/settings.png" alt="Configuración del administrador, dividida en secciones con íconos" width="49%">
  <img src="docs/screenshots/sign-in.png" alt="Inicio de sesión con la marca" width="49%">
  <img src="docs/screenshots/tablet-ayuda.png" alt="La tableta le pregunta qué necesita después de decir necesito ayuda" width="49%">
  <img src="docs/screenshots/ya-voy.png" alt="La página Ya voy que Rosa abre desde el SMS" width="49%">
  <img src="docs/screenshots/calendario.png" alt="Calendario de la cuidadora con descansos, quién cubre y días que no le tocan" width="49%">
  <img src="docs/screenshots/guia-pastillero.png" alt="Guía imprimible para llenar el pastillero semanal" width="49%">
</p>

## Qué hace falta en la casa

<img src="public/echo-dot.png" alt="Echo Dot en el cuarto de mi mamá" width="240" align="right">

- **Un aparato con Alexa** (un Echo Dot, Pop o Show vendido en México, con Alexa en español de México) para la voz sin manos. La voz habla solo en español, porque se hizo para mi mamá; la app en sí es bilingüe. La app funciona sin él, pero entonces ella tiene que tocar una pantalla para hablarle. Ver [Echo Dot en amazon.com.mx](https://www.amazon.com.mx/s?k=echo+dot).
- **Una tableta o cualquier aparato con navegador moderno** para su pantalla. Es una página web, no una app nativa, así que Android, iPad, Chromebook y laptop deberían servir. Ninguno se ha probado todavía en equipo real.

Diagrama de capas y alternativas: [docs/DESACOPLAMIENTO.md](docs/DESACOPLAMIENTO.md).

<a id="pruebela"></a>
## Pruébela

**App publicada, con un clic:** https://zulemom.care/AmplifyYourIdeas (región de AWS `us-east-1`).
El inicio de sesión se abre con una cuenta de prueba compartida ya escrita; solo pulse Entrar.

| Cuenta | Papel | Qué verá |
|---|---|---|
| `family-test@zulemom.care` | Familiar, **no** administradora | Hoy, Familia, Medicinas, Análisis y la tableta; Configuración dice que solo la administradora puede cambiar |
| `caregiver-test@zulemom.care` | Cuidadora | Hoy y el registro rápido; sin Configuración |

Las dos cuentas traen 30 días de datos de ejemplo de "Zulemom" (inventados) y tienen los avisos apagados: oprimir URGENCIA no
le manda SMS a nadie ([docs/EVALUACION.md](docs/EVALUACION.md)). La cuenta de administrador no es pública; pídala en el
formulario de entrega si quiere ver Configuración, exportar y dar de baja.

**Sin AWS:** `npm ci && npm run dev:demo` abre todas las pantallas con datos de ejemplo en el navegador ([docs/DEMO.md](docs/DEMO.md)).

## Cómo está hecha

<p align="center"><em>React + Vite + TypeScript · AWS Amplify Gen 2 · us-east-1</em></p>

| Pieza | Servicio de AWS | Para qué |
|---|---|---|
| Hosting | Amplify Hosting | Compila y publica `main` en cada fusión |
| Inicio de sesión | Amazon Cognito | Correo, grupos `FAMILY` / `CAREGIVER`, invitaciones; correos con la marca enviados por SES |
| Datos | AWS AppSync + DynamoDB | 27 modelos con listas de miembros por registro y reglas por campo |
| Archivos | Amazon S3 | Fotos y voces de la familia, fotos de medicinas, recetas; una carpeta por identidad |
| Lógica | AWS Lambda (19 funciones) | Revisión de tomas, cerebro de voz, invitaciones, vinculación de la tableta, reporte diario, alertas, enlace "Ya voy", fotos y memorial, escrituras del administrador, baja y eliminación |
| IA | Amazon Bedrock (Nova Lite) | Resumen diario y lectura de recetas |
| Voz | Amazon Polly | Voz neural en español (es-MX) para la tableta |
| Correo / SMS | Amazon SES, AWS End User Messaging SMS | Reporte diario, invitaciones, alertas |
| Horarios | Amazon EventBridge Scheduler | Reporte diario a las 8 p. m., hora de la Ciudad de México; la revisión de 5 minutos después de avisarle a la cuidadora |

Detalles: [arquitectura y autorización](docs/ARCHITECTURE.md), [avisos](docs/NOTIFICATIONS.md),
[reglas del análisis](docs/ANALISIS.md), [Alexa](docs/ALEXA.md), [entretenimiento](docs/ENTERTAINMENT.md), [tele](docs/TV.md),
[prototipo de teléfono](docs/TELEPHONY.md).

**Hecha con Kiro y el skill de Amplify** del [AWS Agent Toolkit](https://github.com/aws/agent-toolkit-for-aws): el
agente siguió las guías de Gen 2 del skill para el andamiaje, los datos, la autenticación, el almacenamiento, las
funciones, la IA y el hosting ([prueba](docs/AGENT_TOOLKIT_PROOF.md)).

## Costo

Todo se cobra por uso, sin servidores prendidos todo el tiempo. Cada recurso lleva la etiqueta `project=zulemom-care`.

- **Único:** el logo, generado con un modelo de imágenes de Bedrock, USD 0.16.
- **Fijo:** el dominio `zulemom.care`, USD 49 al año (terminación de nicho con precio premium), y una zona hospedada de Route 53,
  USD 0.50 al mes.
- **Por uso, medido:** en diciembre de 2026, con una familia de prueba, **centavos** (casi todo cae en el nivel gratuito).
- **Por uso, estimado** con precios de lista de AWS (`us-east-1`) y estas suposiciones por familia al mes: 60 frases habladas
  al día en la tableta (126 mil caracteres de Polly neural, USD 16 por millón), 45 mil operaciones de AppSync (USD 4 por
  millón), DynamoDB bajo demanda, 6 mil invocaciones de Lambda y 90 correos. **No incluye:** SMS ni soporte.

| Familias | Por mes, sin caché de voz | Por mes, con caché de voz (80 %) |
|---|---|---|
| 1 | USD 2.3 | USD 0.7 |
| 100 | ~USD 230 | ~USD 70 |
| 1,000 | ~USD 2,300 | ~USD 700 |
| 10,000 | orden de magnitud: ~USD 23,000 | ~USD 7,000 |

Casi todo el costo es la voz de la tableta (en el Echo la voz es la de Alexa y no cuesta), así que guardar en caché las frases
habladas es el mayor ahorro. Más en el artículo y en [docs/ARTICULO.md](docs/ARTICULO.md).

Costo real por etiqueta:

```bash
aws ce get-cost-and-usage --time-period Start=2026-12-01,End=2027-01-01 --granularity MONTHLY \
  --metrics UnblendedCost --filter '{"Tags":{"Key":"project","Values":["zulemom-care"]}}'
```

## Estado

| Área | Estado |
|---|---|
| Inicio de sesión, invitaciones, administrador, Configuración, Mi cuenta | Publicado |
| Hoy, medicinas, cuidados en cama, presión y peso, registro rápido | Publicado |
| Análisis (gráficas y reglas) | Publicado |
| Tableta de Zulemom: pregunta de la pastilla, URGENCIA, fotos de la familia, noticias, "Necesito ayuda" | Publicado |
| Pastillero, fotos de medicinas, horario y calendario de la cuidadora | Publicado |
| Cuenta de la tableta (se vincula una vez con un código; solo abre su pantalla; entra sola) | Hecha; falta probarla en la tableta real |
| Correo diario (SES) | Publicado; remitente verificado |
| SMS de alertas y "Ya voy" | Publicado; SMS está en sandbox, así que solo llega a números verificados |
| Español / inglés | Toda la app, incluidas las páginas impresas (reporte médico, ficha, guía del pastillero) y el correo diario, que cada persona recibe en el idioma que elija. La voz (Alexa y la tableta) y los SMS de alerta son solo en español, porque se hicieron para mi mamá. Lo que escribe la familia no se traduce |
| Permisos del administrador, historial, exportar y eliminar la cuenta | Hechos; falta comprobarlos en el AWS real |
| Foto de la persona, dar de baja, memorial (enlace público y velas) | Desplegados; memorial creado y comprobado en el AWS real (1 de enero de 2027) |
| Dominio propio `zulemom.care` (certificado administrado por Amplify) y correo propio (`avisos@`, `ayuda@`) | Desplegados |
| Formularios en ventana con validación antes de enviar (equipo, medicinas, persona, cuenta) | Hechos; el resto está en [docs/PENDIENTES.md](docs/PENDIENTES.md) |
| Página de entrada (`/AmplifyYourIdeas`) y cuentas de prueba para quien evalúa | Desplegadas; cuentas `family-test@zulemom.care` y `caregiver-test@zulemom.care` ([docs/EVALUACION.md](docs/EVALUACION.md)) |
| Skill de Alexa | Skill de desarrollo, probada en la consola de Alexa; falta en su Echo |
| Rutinas de tele | Hechas; falta probarlas en un Fire TV real |
| Puente con el teléfono de casa | Prototipo detrás de una bandera (`VITE_ENABLE_PHONE`); sin probar con el equipo |

Lo que sigue: [docs/PENDIENTES.md](docs/PENDIENTES.md).

## Correrla usted mismo

```bash
npm ci
npm run dev:demo                  # todas las pantallas con datos de ejemplo, sin AWS
# o con su propio backend:
export AWS_REGION=us-east-1
npx ampx sandbox                  # despliega un backend personal y escribe amplify_outputs.json
npm run dev
```

Verificaciones: `npm run build`, `npm run lint`, `npm run test:logic` (lógica de las Lambdas, en memoria),
`npm run test:demo`, `npm run synth:check` (sintetiza el backend sin credenciales).

**Despliegue:** la app se creó con `aws amplify create-app` y la rama `main` conectada a este repositorio; Amplify
Hosting la compila con [`amplify.yml`](amplify.yml) en cada fusión. Necesita la variable `SES_SENDER_EMAIL` y una regla
de reescritura para SPA. Los pasos manuales (acceso a los modelos de Bedrock, SES, SMS, Alexa) están en
[docs/NOTIFICATIONS.md](docs/NOTIFICATIONS.md) y [docs/ALEXA.md](docs/ALEXA.md). Cuentas de prueba: `scripts/seed-accounts.ts`.

## Créditos

Aplicación desarrollada con mucho ❤️ por **Alejandro Mercado** (mercadoalex[at]gmail.com), para Zulemom, y para:

- Cuidadores familiares que atienden a un padre, madre, cónyuge o ser querido en el hogar
- Familiares que viven lejos y no siempre pueden estar presentes en persona
- Hermanos adultos que coordinan entre sí las responsabilidades de cuidado
- Cónyuges y parejas que gestionan la salud de un ser querido en el día a día

Tipografía: Atkinson Hyperlegible (SIL Open Font License).

## Licencia

Código original creado para el hackathon, bajo la [licencia Apache 2.0](LICENSE) (ver también [NOTICE](NOTICE)). El directorio `.kiro/skills/aws-amplify` es una copia del skill oficial de
AWS (repositorio `aws/agent-toolkit-for-aws`) y conserva su licencia.
