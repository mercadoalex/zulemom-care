# Qué necesita la app y qué tan atada está a un aparato

## Requisitos de hardware (léelo primero)

| Pieza | ¿Obligatoria? | Para qué |
|---|---|---|
| **Un aparato con Alexa** (Echo Dot, Echo Pop o Echo Show vendido en México, con Alexa en español de México) | **Sí, para la voz sin manos** | Que ella pida ayuda, confirme la pastilla y oiga a su familia sin tocar nada. La skill de Alexa es el único canal de voz sin manos que existe hoy |
| **Una cuenta de Amazon** con la que se creó la skill | Sí, si hay Alexa | La skill está en modo desarrollo: solo funciona en los aparatos de esa cuenta |
| **Una tableta o cualquier aparato con navegador** | Sí | La pantalla de la persona (`/zulemom`): preguntas, fotos, llamadas, "Necesito ayuda" por pantalla |

Dicho sin rodeos: **sin un aparato Alexa, la app funciona, pero ella no puede hablarle a la casa sin tocar una pantalla.** Para una persona que casi no ve y pasa el día en cama, eso es la diferencia entre un recordatorio y una compañía. Por eso, para usar la app como está pensada, hay que conseguir un Echo.

- Dónde comprarlo en México: [Echo Dot en amazon.com.mx](https://www.amazon.com.mx/s?k=echo+dot) (también hay Echo Pop y Echo Show; el modelo exacto no importa mientras acepte Alexa en español de México). Los precios y modelos cambian, así que no los fijo aquí.
- Hoy el proyecto se probó con la skill en la consola de Alexa, no en un Echo físico. Falta esa prueba.
- Los pasos para vincularlo están en [ALEXA.md](ALEXA.md).

La tableta es la otra mitad. Cualquier aparato con navegador sirve (detalle más abajo), pero ninguno se ha probado todavía.

## Diagrama de capas

```mermaid
flowchart TB
  subgraph casa["En la casa (hardware)"]
    ECHO["Aparato con Alexa<br/>Echo Dot, Pop, Show<br/>OBLIGATORIO para la voz sin manos"]
    TAB["Tableta o cualquier navegador<br/>Android, iPad, Chromebook, laptop<br/>OBLIGATORIO (pantalla de la persona)"]
    FAM["Teléfonos y computadoras<br/>de la familia y la cuidadora"]
  end

  subgraph canales["Canales (adaptadores, uno por tipo de entrada)"]
    ALEXA["alexa-handler<br/>traduce Alexa a nuestro contrato"]
    WEB["SPA React /zulemom, /hoy, /familia<br/>habla con AppSync"]
    FUTURO["Otros canales, no hechos:<br/>aparato propio, botón, teléfono"]
  end

  subgraph cerebro["Cerebro (no depende de ningún aparato)"]
    VB["voice-brain<br/>entrada: elderId, utterance, channel, locale<br/>salida: texto y acciones"]
    LOGICA["Lógica compartida<br/>medicinas, alertas, tú o usted, historial"]
  end

  subgraph nube["Datos y avisos (AWS)"]
    DATA[("AppSync, DynamoDB, S3, Cognito")]
    AVISOS["SMS, correo, reporte diario<br/>Bedrock, Polly"]
  end

  ECHO --> ALEXA --> VB
  TAB --> WEB
  FAM --> WEB
  WEB --> VB
  WEB --> DATA
  FUTURO -.-> VB
  VB --> LOGICA --> DATA
  DATA --> AVISOS
  AVISOS --> FAM
```

Las flechas punteadas no existen todavía. El diagrama general de servicios está en [ARCHITECTURE.md](ARCHITECTURE.md).

## Las tres capas

| Capa | Qué es | ¿Atada a un aparato? |
|---|---|---|
| **Cerebro y datos** | `voice-brain`, DynamoDB, AppSync, S3, Lambdas, SMS y correo | No. Es AWS en la nube; ningún aparato de la casa participa |
| **Canal de voz** | La skill de Alexa (`alexa-handler`) | A Alexa, no a un modelo de Echo |
| **Pantalla de la persona** | La página `/zulemom` (la "tableta") | A un navegador, no a Android |

El cerebro (`voice-brain`) recibe `{ elderId, utterance, channel, locale, intentHint }` y contesta con acciones y texto. Hoy los canales son `web` y `alexa`. `alexa-handler` (unas 575 líneas) solo traduce entre el formato de Alexa y ese contrato. Agregar otro canal es escribir otro adaptador de ese tamaño; la lógica de medicinas, alertas, tú o usted y el resto no se toca.

## Alexa: ¿estamos atados al Echo Dot?

Sí a Alexa, no a un modelo. La skill es del tipo *custom skill* en modo desarrollo y funciona en **cualquier aparato registrado en la misma cuenta de Amazon** con la que se creó (ver `docs/ALEXA.md`):

- Echo Dot, Echo Pop, Echo Show, Echo Spot (una pantalla ayuda a una persona con poca vista, pero ella ya no ve bien; el volumen y el micrófono importan más).
- La app de Alexa en un teléfono o tableta (sirve para probar).
- Fire TV y tabletas Fire con Alexa.

Lo que sí es de Alexa y no se lleva a otro lado:

- **La voz sin manos y sin tocar nada**, que es lo que más importa en la cama.
- Los recordatorios que la skill crea dentro de Alexa (`reminders.ts`). Al eliminar la cuenta no se borran solos; se quitan desde la app de Alexa.
- Las rutinas de tele y Audible, que atiende Alexa de forma nativa (ver `docs/TV.md`). La skill solo sugiere la frase.
- El idioma: `es-MX`.

Límite importante: una skill en modo desarrollo solo sirve en los aparatos de la cuenta de quien la creó. Para otras familias hay que publicarla (certificación de Amazon) o invitarlas a una prueba beta. Hoy eso no está hecho.

### Si Alexa dejara de servir

| Opción | Qué cubre | Esfuerzo | Notas |
|---|---|---|---|
| **Solo la tableta** | Todo salvo la voz sin manos: ya tiene micrófono, pregunta de la pastilla, "Necesito ayuda" y llamadas | Ninguno, ya existe | Hay que tocar la pantalla una vez al encenderla (el navegador exige un toque para audio y micrófono) |
| **Aparato propio** (Raspberry Pi con micrófono, bocina y palabra de activación abierta como openWakeWord) | Voz sin manos, sin Amazon | Medio: un adaptador nuevo con `channel: 'device'`, más armar y mantener el aparato | Es el reemplazo más cercano; el cerebro ya existe |
| **Home Assistant (Assist)**, de código abierto | Voz local con aparatos de su ecosistema | Medio | Habría que escribir un adaptador que llame al cerebro por AppSync |
| **Botón físico de ayuda** (botón grande por Wi-Fi o Zigbee) | Solo "Necesito ayuda" | Bajo | Complementa, no reemplaza |
| **Llamada telefónica** (Amazon Connect o similar) | Voz por teléfono, sin pantalla ni bocina | Alto y con costo por minuto | Útil si no hay internet en casa |
| Google Assistant / Nest | No sirve | | Google cerró en 2023 las Acciones conversacionales a terceros |
| Siri / HomePod | No sirve | | No admite skills conversacionales de terceros |

## La tableta: ¿tiene que ser Android?

No. `/zulemom` es una página web, no una app nativa. Eso cambia el tamaño del problema: no hay que reescribir nada por sistema operativo (ni una app de iOS y otra de Android). El mismo código corre en cualquier navegador moderno. Lo que puede variar de un aparato a otro no es la app sino lo que el navegador permite hacer, y se arregla con ajustes pequeños de JavaScript o de configuración, no con otra versión.

Esas son las capacidades del navegador que usa:

1. **HTTPS**, para el micrófono.
2. **Reconocimiento de voz** (`SpeechRecognition` o `webkitSpeechRecognition`). Chrome, Edge y Safari lo tienen; Firefox no. Sin él ella aún puede tocar los botones y oír las preguntas, pero no contestar con la voz.
3. **Audio**, que el navegador solo deja empezar tras un toque.
4. **Pantalla encendida.** La app hoy no la mantiene encendida por código (no usa la API de Wake Lock); se resuelve con el ajuste del aparato o un modo quiosco. Es un ajuste que vale la pena agregar.
5. Un tamaño de pantalla y bocina razonables.

Lo que probablemente haya que ajustar, según el aparato, es poco: permisos del micrófono, reglas de audio de Safari en iPad, y la API de pantalla encendida. Es trabajo de pruebas, no de reescritura.

| Aparato | Esperado | Comentario |
|---|---|---|
| Tableta Android con Chrome (Galaxy Tab A9+) | Funciona | Es el plan |
| iPad o iPhone con Safari | Debería funcionar | Hay que probar el audio y el micrófono |
| Chromebook, laptop | Debería funcionar | Sirve para probar |
| Celular Android viejo | Debería funcionar | Pantalla chica para quien casi no ve |
| Tableta Fire con Silk | Por probar | Hay que ver si el reconocimiento de voz está disponible |
| Echo Show con navegador | No lo recomiendo | Navegador limitado; ya se descartó |

"Debería funcionar" quiere decir que la teoría lo respalda, no que alguien lo haya visto. **No se ha probado en ninguna tableta real**; el demo se revisó solo en Chromium de escritorio.

Cómo se vincula: la tableta entra con un código que genera el administrador (`TabletLink`) y guarda su usuario en el navegador. Para cambiar de aparato se desvincula el anterior y se vincula el nuevo.

## Lo que sí queda atado: AWS

Amplify, Cognito, AppSync, DynamoDB, Lambda, S3, Bedrock, Polly, SES y End User Messaging son AWS. Es una decisión del proyecto, no un accidente. Si se quisiera salir, lo más portátil es la lógica compartida (`amplify/functions/shared/`, sin dependencias de AWS) y lo más pegado son las reglas de autorización de Amplify.

## Qué dejaría preparado para después (no se hace ahora)

1. Dar un nombre al contrato del cerebro (hoy está implícito en `voice-brain/types.ts`) y agregar `channel: 'device'` cuando haga falta.
2. Una pantalla de "Probar la tableta" en `/tableta` que revise micrófono, reconocimiento de voz, bocina y toque inicial, y diga qué falta.
3. Modo quiosco documentado (pantalla fija, sin barras) para Android.
