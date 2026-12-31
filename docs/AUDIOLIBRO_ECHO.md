# El Echo obedece a la tableta: audiolibros de Audible con una orden hablada

> **Idea de Alejandro Mercado, 31 de diciembre de 2026.** Audible no tiene API y Alexa no deja crear rutinas por código, así
> que Zulemom no puede iniciar un libro. La solución: que la **tableta** de la cama le diga la orden en voz alta al Echo que
> está a su lado. Es una integración *física*, sin APIs no oficiales, sin credenciales y sin quitar ninguna protección.

## Cómo funciona

1. La familia marca un libro de Audible como **actual** (Familia › Entretenimiento).
2. En la tableta aparecen los botones **"Mi audiolibro"** y **"Pausar audiolibro"** (o ella dice "pon mi audiolibro").
3. La tableta pide a Amazon Polly (voz neural es-MX, `Mia`) que diga: *"Alexa."* — pausa de 600 ms — *"reproduce \<libro\> de Audible"*.
4. El Echo despierta con "Alexa" y ejecuta la orden con **su** cuenta y **su** biblioteca, en el cuarto de ella.

## El comando que lo descubrió

Esta es la prueba de 5 minutos que mostró que el Echo obedece a otra bocina, con la voz de Polly y una pausa de 600 ms después
de "Alexa". Se hizo en una Mac con la bocina cerca del Echo Dot (se sugirió unos 40 cm y volumen medio-alto; la distancia exacta no se midió):

```bash
export AWS_PROFILE=experiment AWS_REGION=us-east-1
T="reproduce El murmullo de las abejas de Audible"
aws polly synthesize-speech --engine neural --language-code es-MX --voice-id Mia --output-format mp3 --text-type ssml --text "<speak>Alexa.<break time=\"600ms\"/>$T</speak>" /tmp/cmd-b.mp3 >/dev/null && afplay /tmp/cmd-b.mp3
```

(En zsh no se pegan comentarios con `#` en la terminal interactiva: dan `parse error`. Por eso va sin ellos.)

### Qué se probó

| Voz | Resultado en el Echo Dot |
|---|---|
| `say -v Paulina` de macOS (voz antigua) | El Echo **despertó** pero no ejecutó la orden |
| Polly neural `Mia`, "Alexa." + pausa de 600 ms + orden | **Funcionó** |
| Polly neural `Mia` sin pausa | No se confirmó el resultado |

Todavía **no** se ha probado con la tableta real de su mamá (volumen de su bocina, distancia y ruido del cuarto).

## Reglas de seguridad (están en el código)

- La orden la arma **siempre el código**, con formas fijas: `reproduce <título> de Audible` o `pausa`
  (`amplify/functions/shared/alexa-command.ts`). El servidor (`speak`) rechaza cualquier otro texto en modo orden y arma él
  mismo el SSML.
- **El título de un libro de Audible no puede contener la palabra "Alexa"** (la tableta lo diría y el Echo lo tomaría como
  una orden). "Alexander" sí se permite. Se valida en la pantalla y en el servidor.
- **Nada de lo que la tableta diga cerca del Echo debe llevar la palabra "Alexa"**, salvo la orden misma: "Voy a poner tu
  audiolibro", no "Le pido a Alexa…". Hay una prueba que lo vigila para las respuestas nuevas.
- Solo la familia marca el libro actual, y solo si confirmó que ya está en su biblioteca de Audible.
- **Compras por voz desactivadas** (o con código) en el Echo, por si Alexa ofrece comprar un libro que no está en la biblioteca.
- Un solo Echo en el cuarto: otro cercano también obedecería.

## Cómo se comprueba que sonó

Zulemom no puede saberlo con certeza (Audible no tiene API). Hay tres capas, de menor a mayor confianza:

1. **Escucha de 10 segundos:** tras la orden, la tableta espera 3 s y mide el **volumen** del cuarto con su micrófono; lo compara
   con el ruido de antes (`src/lib/roomSound.ts`). **No graba ni envía audio.** Dice "se oyó audio", no "sonó el libro": una
   televisión encendida daría un falso positivo. El umbral hay que calibrarlo con la tableta real.
2. **Prueba guiada:** la familia dice la frase frente al Echo y confirma "sonó" o "no sonó". Queda la fecha y quién.
3. Su mamá, que se da cuenta.

## Pantalla siempre encendida

La tableta es la de emergencia: la página pide al navegador **no apagar la pantalla** (Screen Wake Lock, `src/lib/wakeLock.ts`)
y, si se pierde, muestra "Toque aquí para mantener la pantalla encendida". Además: tableta enchufada y sin apagado automático.

## Observación pendiente

Algunas respuestas que la tableta dice por voz **ya** incluyen frases con "Alexa" (por ejemplo "Para escucharlo, di: Alexa, …"
en las sugerencias de libros, y las frases de las rutinas de tele). Con esta técnica, el Echo las ejecutaría de verdad. Hay que
decidir si eso es deseable o si esas frases deben decirse sin la palabra "Alexa" cuando las dice la tableta.

## Siguiente: retroalimentación, al estilo "si a los 10 segundos te sales"

Idea de Alejandro: medir si un libro engancha, como en Netflix. Si lo abandona, es porque no le gustó, y se le sugiere otro.

**Qué sí se puede medir** (sin API de Audible): lo que pasa por la tableta.

| Señal | Cómo se obtiene | Qué dice |
|---|---|---|
| Pidió el libro | Toque en "Mi audiolibro" o "pon mi audiolibro" | Inicio de una sesión |
| Pausó pronto | "Pausar audiolibro" o "pausa" a los pocos minutos | Abandono probable |
| Duración | Hora de la pausa menos la del inicio | Cuánto escuchó, como mínimo |
| Se oyó audio | La escucha de 10 s tras la orden | Que empezó |
| Dejó de pedirlo | Días sin pedirlo | Pérdida de interés |
| Lo dijo | "No me gustó" (ya existe: `RATE_BOOK`) | Señal explícita |

**Propuesta:**
1. Un registro por sesión (`BookSession`: persona, libro, inicio, fin si lo hubo, motivo, si se oyó audio). Solo marcas de tiempo;
   nada de audio.
2. Regla de abandono: dos sesiones seguidas de menos de 2 minutos, o una semana sin pedirlo = **"Quizá no le engancha"**.
3. Qué pasa entonces: aviso a la familia con la sugerencia del siguiente libro del estante, y, por voz, la tableta le pregunta a ella
   "¿Quieres probar otro libro?" (ya existe una intención para el aburrimiento, `BORED_SUGGEST`).
4. Para la familia, una vista simple: libro, sesiones de la semana, duración media y la etiqueta.

**Límites a decir con honestidad:** solo se ven las sesiones iniciadas desde la tableta; si ella le habla directo al Echo, no se
ven. La duración es un mínimo (no se sabe si se quedó dormida escuchando). Es una señal orientativa, no una medición.

**Cuándo:** después del 15 de enero, y solo cuando el control por tableta ya funcione bien en el cuarto de ella.
