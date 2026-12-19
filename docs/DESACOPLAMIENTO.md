# Qué tan atada está la app a un aparato

Respuesta corta: **a ninguno**. Hoy se usan un Echo Dot y una tableta Android porque es lo que hay en la casa de Zulemom, pero la app solo depende de dos cosas: un navegador moderno (la tableta) y, para la voz sin manos, una skill de Alexa (cualquier aparato con Alexa en la misma cuenta de Amazon). Este documento deja por escrito qué es cada pieza, qué se puede cambiar y cuánto costaría. Nada de lo que está aquí abajo como "alternativa" está probado.

## Las tres capas

| Capa | Qué es | ¿Atada a un aparato? |
|---|---|---|
| **Cerebro y datos** | `voice-brain`, DynamoDB, AppSync, S3, Lambdas, SMS y correo | No. Es AWS en la nube; ningún aparato de la casa participa |
| **Canal de voz** | La skill de Alexa (`alexa-handler`) | A Alexa, no a un modelo de Echo |
| **Pantalla de la persona** | La página `/zulemom` (la "tableta") | A un navegador, no a Android |

El cerebro (`voice-brain`) recibe `{ elderId, utterance, channel, locale, intentHint }` y contesta con acciones y texto. Hoy los canales son `web` y `alexa`. `alexa-handler` (unas 575 líneas) solo traduce entre el formato de Alexa y ese contrato. Agregar otro canal es escribir otro adaptador de ese tamaño; la lógica de medicinas, alertas, tú o usted y el resto no se toca.

## Alexa: ¿estamos atados al Echo Dot?

No. La skill es del tipo *custom skill* en modo desarrollo y funciona en **cualquier aparato registrado en la misma cuenta de Amazon** con la que se creó (ver `docs/ALEXA.md`):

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

No. `/zulemom` es una página web, no una app. Lo que necesita:

1. Un **navegador moderno** con HTTPS.
2. **Micrófono** y **reconocimiento de voz del navegador** (`SpeechRecognition`; en Chrome, Edge y Safari existe, en Firefox no). Sin él, ella aún puede tocar los botones y oír las preguntas.
3. **Bocina** con volumen suficiente.
4. Pantalla **siempre encendida** y la tableta enchufada.
5. Un toque al encender, porque el navegador no deja reproducir audio ni abrir el micrófono solo.

| Aparato | ¿Sirve? | Comentario |
|---|---|---|
| Tableta Android con Chrome (Galaxy Tab A9+) | Sí, es el plan | La opción más barata con buen reconocimiento de voz |
| iPad o iPhone viejo con Safari | Probablemente | Más caro; Safari tiene sus propias reglas de audio |
| Tableta Fire con Silk | Sin comprobar | Hay que probar si el reconocimiento de voz funciona |
| Echo Show con navegador | No lo recomiendo | Navegador limitado; ya se descartó |
| Computadora o laptop vieja | Sí | Sirve para probar y como respaldo |
| Chromebook | Sí | |
| Un celular Android viejo | Sí | Pantalla chica para quien casi no ve |

Hoy **no se ha probado en ninguna tableta real**; el demo se revisó solo en Chromium de escritorio. Lo primero que se hará con la tableta es una prueba de cinco minutos con esta lista.

Cómo se vincula: la tableta entra con un código que genera el administrador (`TabletLink`) y guarda su usuario en el navegador. Cualquier navegador que cumpla la lista sirve, y se puede cambiar de aparato desvinculando el anterior.

## Lo que sí queda atado: AWS

Amplify, Cognito, AppSync, DynamoDB, Lambda, S3, Bedrock, Polly, SES y End User Messaging son AWS. Es una decisión del proyecto, no un accidente. Si se quisiera salir, lo más portátil es la lógica compartida (`amplify/functions/shared/`, sin dependencias de AWS) y lo más pegado son las reglas de autorización de Amplify.

## Qué dejaría preparado para después (no se hace ahora)

1. Dar un nombre al contrato del cerebro (hoy está implícito en `voice-brain/types.ts`) y agregar `channel: 'device'` cuando haga falta.
2. Una pantalla de "Probar la tableta" en `/tableta` que revise micrófono, reconocimiento de voz, bocina y toque inicial, y diga qué falta.
3. Modo quiosco documentado (pantalla fija, sin barras) para Android.
