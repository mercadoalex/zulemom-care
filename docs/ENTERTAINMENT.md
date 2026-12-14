# Entretenimiento para Zulemom

Zulemom se aburre y casi no camina. Esta parte de la app le da compañía por voz, sin pantallas complicadas.

| Prioridad | Función | Estado |
|---|---|---|
| 1 | Voces de la familia | Implementada, sin probar contra AWS ni en un Echo |
| 2 | Estante de Zulemom (sugerencias de Audible) | Implementada, sin probar |
| 3 | Libros libres (LibriVox) | Búsqueda, alta y reanudación implementadas; encolado de capítulos y verificación en Echo pendientes |

## Prioridad 1: Voces de la familia

Flujo:
1. En `/familia` alguien graba (o sube) un mensaje. El navegador lo convierte a MP3 y lo sube a `family-voices/{entity_id}/`. Se crea un `FamilyVoice`.
2. Zulemom lo oye de tres formas:
   - `/zulemom`, botón "Escuchar a mi familia".
   - Web, por voz: "quiero oír a mis nietas", "pon a Sofi", "¿qué me mandaron mis hijos?".
   - Alexa, igual, o al abrir la skill: "Sofi te mandó un mensaje. ¿Quieres oírlo?".
3. `voice-brain` (intención `PLAY_FAMILY_VOICE`) elige el mensaje, genera una URL prefirmada, suma `playCount` y registra un `ListeningSession`.

Selección: filtra por nombre o parentesco si lo dijo ("Sofi", "nietas"). Prefiere el mensaje más reciente no escuchado; si ya los escuchó todos, elige uno al azar.

### Formato de audio (decisión)

Alexa `AudioPlayer` reproduce MP3, AAC/MP4 y HLS. `MediaRecorder` entrega formatos distintos según navegador (webm/opus en Chrome y Firefox, mp4/aac en Safari), y webm/opus no sirve en Alexa.

Decisión: el navegador transcodifica **siempre** a **MP3 mono, 22,05 kHz, 64 kbps** antes de subir (`src/lib/audio.ts`, con `@breezystack/lamejs`).
- Un solo formato para web y Alexa.
- Sin servidor de transcodificación ni costo extra.
- ~0,5 MB por minuto. Límite de 120 segundos por mensaje.
- Se aplica también a "Subir audio": cualquier archivo que el navegador pueda decodificar se convierte.

Alternativas descartadas: grabar AAC directo (solo Safari lo produce), transcodificar en Lambda con ffmpeg (capa extra, costo y mantenimiento), MediaConvert (sobredimensionado).

Limitación: la codificación corre en el hilo principal y en un teléfono lento puede tardar unos segundos por minuto de audio.

### URLs prefirmadas

Alexa exige una URL HTTPS en el puerto 443. Las Lambdas firman la URL con las credenciales de su rol, así que la URL caduca cuando caducan esas credenciales (del orden de 1 a 6 horas), aunque se pida más tiempo. Se pide 1 hora y se genera justo antes de reproducir, también al reanudar tras una pausa. Para mensajes de menos de 2 minutos basta.

Si algún día hacen falta URLs de larga duración: CloudFront con URLs firmadas y una clave propia (pendiente).

### Quién puede leer qué

- Storage: cada identidad escribe y lee solo en su carpeta `family-voices/{entity_id}/`. Una regla de S3 no puede expresar "miembros del círculo".
- La lectura por otros miembros pasa por `voiceUrl` (query, función `media-url`) o por `voice-brain`, que comprueban pertenencia al círculo y firman la URL.
- Datos: `FamilyVoice` da CRUD a la familia, y lectura más actualización a cuidadores. Esa actualización no se limita a `playCount`; limitarla por campo queda como TODO.

## Prioridad 2: Estante de Zulemom

Audible no tiene API pública. La app **no reproduce Audible**. La familia compra el audiolibro en la cuenta de Amazon ligada al Echo de Zulemom y ella dice "Alexa, lee <título>" (fuera de nuestra skill, lo reproduce Alexa de forma nativa). La app solo sugiere.

- `/familia`: formulario con título, autor, "de parte de", nota, hora sugerida y origen (Audible o libre). Guarda un `BookSuggestion` con `alexaPhrase` = "Alexa, lee <título>".
- `/zulemom`: a la hora sugerida (`suggestedForTime`, hora local de la tableta, con la pantalla abierta y tras el primer toque) anuncia: "Alejandro le recomendó <título>. Para escucharlo, diga: Alexa, lee <título>.".
- Alexa: al abrir la skill, si no hay voces nuevas, dice la sugerencia más reciente. Intención `ASK_BOOK_SUGGESTION` ("¿qué libro me recomendaron?").
- Intención `RATE_BOOK` ("me gustó", "no me gustó"): cambia el `status` a `LIKED` o `DISLIKED` y crea una `Alert` `INFO` para la familia.

Límites:
- No podemos saber si realmente empezó el libro ni cuánto escuchó. `STARTED` y `ListeningSession.sourceType = AUDIBLE_SUGGESTION` están reservados y hoy nada los escribe.
- "Alexa, lee <título>" solo funciona si el libro ya está en la biblioteca de la cuenta de Amazon.

## Prioridad 3: Libros libres (LibriVox)

LibriVox publica grabaciones de textos de dominio público. Sus grabaciones son de dominio público en EE. UU. (fuente: https://librivox.org/pages/public-domain/). Fuera de EE. UU. conviene verificar el estatus de cada obra.

API usada (https://librivox.org/api/info):
- Búsqueda: `GET https://librivox.org/api/feed/audiobooks?format=json&title=<texto>&fields={id,title,authors,language,totaltime,num_sections}`. Se filtra `language == "Spanish"`.
- Capítulos: `GET .../audiobooks?format=json&id=<id>&extended=1` devuelve `sections[]` con `listen_url`. Comprobado: son MP3 de 64 kbps en `https://www.archive.org/download/...`.
- Buenas prácticas: `User-Agent` identificable; la API puede responder 429, hay que espaciar y cachear (TODO).

Funcionamiento:
- `/familia > Libros libres`: busca (`searchFreeBooks`) y agrega (`addFreeBook`, solo familia). Crea un `BookProgress` con `chapterUrls`, capítulo 0 y offset 0.
- "Sigue con mi libro" (`RESUME_BOOK`) reproduce el capítulo y offset guardados. En Alexa, al pausar o parar, el evento `AudioPlayer.PlaybackStopped` guarda el offset; al terminar un capítulo, avanza al siguiente.
- Cada reproducción registra un `ListeningSession` de tipo `BOOK`.

Pendiente y riesgos:
- **Redirecciones**: `archive.org/download` responde con una redirección a un nodo de datos. No se verificó que Alexa `AudioPlayer` la siga. Si no, hay que resolver la URL final en `free-books` antes de guardarla (TODO marcado en el código). Probar en un Echo real.
- Encolar el siguiente capítulo en `AudioPlayer.PlaybackNearlyFinished` (ENQUEUE con `expectedPreviousToken`): hoy al terminar un capítulo hay que decir "sigue con mi libro".
- Duración escuchada al terminar un capítulo: Alexa no envía offset en `PlaybackFinished`; hoy no se suma.
- La web (`/zulemom`) reproduce libros con "sigue con mi libro" solo si el navegador alcanza `archive.org` (no se probó CORS; un `<audio>` no lo necesita).

### Alternativa descartada por ahora: texto de dominio público leído con Polly

Generar audio por capítulo con Polly neural es-MX y cachearlo en S3 daría control total del formato y de la URL. Se descarta en esta fase por costo (Polly cobra por carácter; un libro entero son cientos de miles de caracteres), por límites de longitud por solicitud y porque LibriVox ya ofrece voces humanas. Retomar si LibriVox no cubre el título deseado.

## Registro de escucha

`ListeningSession` (elderId, sourceType `FAMILY_VOICE`|`BOOK`|`AUDIBLE_SUGGESTION`, itemId, title, startedAt, durationSec).
- `FAMILY_VOICE`: se registra al empezar, con la duración total del mensaje (aproximación).
- `BOOK`: se registra al parar o terminar, con el tiempo realmente escuchado (solo Alexa).
- `/familia` suma el día local del navegador y muestra "Hoy escuchó X minutos".
- Resumen diario con IA: `dailySummary` recibe `events` como texto; falta que quien lo invoque incluya estos minutos (TODO, el resumen está sin cablear).
