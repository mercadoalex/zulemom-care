# Estudio de voz: ¿entiende la tableta a una persona mayor?

**Estado:** protocolo listo; todavía no se ha hecho ninguna sesión. Para empezar, ver la **versión mínima** (15 frases, sin audio). Es un **estudio de caso con una persona** (la mamá de
Alejandro, 86 años), no un estudio científico. Sus resultados no se generalizan; sirven para saber si la tableta le haría caso
a ella y para decidir si vale la pena seguir (ver [PENDIENTES.md](PENDIENTES.md), "IA abierta en GPU").

**Qué se mide, en una frase:** si lo que dice una persona mayor llega bien al cerebro de voz, con tres reconocedores:
la voz del navegador (la que usa hoy la tableta) y Whisper (`small` y `medium`), comparados sobre las mismas 40 frases.

**Qué es y qué no es:**
- Es un trabajo local: Whisper corre en la Mac, sin nube, sin AWS y sin subir audio a ningún servicio.
- No cambia la app. Es solo medir.
- No prueba voz espontánea: la persona **repite** frases que se le dictan. La voz espontánea suena distinta; eso queda como una
  segunda fase.

## Versión mínima: empezar por aquí (20 minutos, sin instalar nada, sin guardar audio)

Antes del 15 de enero basta con esto. Responde la pregunta que importa: **¿la tableta entiende a esta persona?** Si la
respuesta es "sí, casi todo", se cierra el estudio. Si es "no", se sigue después del hackathon con el resto de este documento.

- **Frases (15):** las del listado con id `01, 04, 06, 10, 12, 15, 16, 18, 19, 20, 25, 26, 29, 34, 37`
  (pastilla, no quiero, comida, agua, ánimo, dolor de cabeza, me siento mal, **dolor de pecho, falta de aire, caída**, ayuda,
  auxilio, cambio, tele, aburrida). Cada una con su permiso, como en la sección 1; si se cansa, se para.
- **Cómo:** en el navegador de la tableta (Chrome, Edge o Safari), abrir **Hoy › Registrar** y tocar el micrófono. Se le dice la
  frase, ella la repite, y la caja de texto muestra lo que el navegador entendió.
- **No se graba audio:** solo se anota el texto que apareció. Así no hay nada que borrar ni cuidar.
- **Dónde anotar:** `estudio-voz/transcripciones-navegador.csv` (carpeta ignorada por git), con el formato de la sección 6. Si no
  apareció nada, dejar el texto vacío.
- **Informe:** `npx tsx scripts/asr-eval/evaluar.ts estudio-voz`. Con 15 frases, el informe lista las demás como "sin
  transcripción"; es lo esperado.
- **Cómo leer el resultado:**

| De 15 frases | Qué sugiere |
|---|---|
| 13 o más con la intención correcta, y las 3 alarmas detectadas | La voz le funciona. Cerrar el estudio |
| Entre 8 y 12, o falla alguna alarma | Reforzar los botones grandes y revisar las alarmas; seguir el estudio después del concurso |
| Menos de 8 | La voz no es una opción confiable para ella hoy: botones primero; seguir después del concurso |

Con 15 frases y una persona, esto es una señal y no una medición. Las alarmas pesan más que el promedio: si una de las tres no se
detecta, eso es lo primero que hay que atender.

## 1. Reglas (no negociables)

1. **Decide ella.** Se le explica con calma y se le pide su permiso. Si dice que no, o se cansa, o se incomoda, se para y no se
   insiste. Pensar en que tiene 86 años, glaucoma y pasa el día en cama: sesiones cortas, con su cuidadora o un familiar cerca.
2. **El audio no sale de la computadora.** No se sube al repositorio, a un chat, a un servicio de transcripción ni a ninguna
   nube. La carpeta de trabajo (`estudio-voz/`) está en `.gitignore`.
3. **Se borra el audio al terminar** (cuando ya se transcribió y se sacó el informe). Lo que se conserva es solo texto y
   números, sin su nombre.
4. **Nada de eso se publica sin su permiso:** ni el audio ni sus frases. En el artículo van únicamente las cifras y el método.
5. **Si algún día se quiere compartir un conjunto de datos de voces** (por ejemplo con la comunidad), hace falta consentimiento por
   escrito de cada persona, anonimización y una revisión aparte. Esto no entra en este estudio.

La voz identifica a una persona y, junto con datos de salud, es información sensible (en México aplica la Ley Federal de
Protección de Datos Personales).

### Texto para pedirle su permiso (léase en voz alta, con sus palabras)

> Mamá, quiero ver si la tableta te entiende bien cuando le hablas. Para eso te voy a pedir que repitas unas frases cortas, como
> "ya me tomé la pastilla", y las voy a grabar en mi teléfono. Las escucho solo yo en mi computadora, no las comparto con nadie
> y las borro cuando termine. Si no quieres, o te cansas, paramos cuando tú digas y no pasa nada. ¿Me das permiso?

Anotar: fecha, quién estaba presente y que dio su permiso. Guardar la nota **fuera del repositorio**.

## 2. Qué se necesita

- Un teléfono con grabadora de voz.
- Una Mac con Python 3 y Node (el repositorio ya trae Node).
- `pip install faster-whisper` (descarga el modelo la primera vez; luego funciona sin internet).
- La tableta de ella, o cualquier navegador Chrome, Edge o Safari en la misma posición donde ella la usa.
- El listado de frases: [scripts/asr-eval/frases.csv](../scripts/asr-eval/frases.csv) (40 frases con su intención esperada;
  la 18, 19 y 20 son de alarma: dolor de pecho, falta de aire y caída).

## 3. Preparar la carpeta

```bash
mkdir -p estudio-voz/audio     # dentro del repositorio está en .gitignore; puede ser cualquier otra carpeta fuera de él
```

## 4. Grabar

- **Dónde:** en su cuarto, en la misma cama y a la distancia a la que usa la tableta o el Echo. Con el ruido normal de la casa
  (no apagar el ventilador ni la tele a propósito, salvo que ella lo use así).
- **Cómo:** una sola frase por grabación. Se le dice la frase, ella la repite, se corta. Una sesión de **10 a 15 frases** y a
  descansar; mejor tres sesiones cortas en días distintos que una larga.
- **Orden:** mezclado, no por tema. Las de alarma (18, 19 y 20) se dicen en tono normal; no se le pide que simule angustia.
- **Nombre del archivo:** el número de la frase: `01.m4a`, `02.m4a`… `40.m4a`, dentro de `estudio-voz/audio/`.
- **Si dice algo distinto** de lo pedido (otra palabra, o se equivoca): se descarta esa grabación; no se corrige el texto.
- **No se le dice qué sistema se está probando**, ni se le muestra el resultado de cada frase.

## 5. Transcribir con Whisper (local)

```bash
python3 scripts/asr-eval/transcribe.py estudio-voz --modelo small
python3 scripts/asr-eval/transcribe.py estudio-voz --modelo medium
python3 scripts/asr-eval/transcribe.py estudio-voz --modelo small --con-vad     # opcional: con detector de voz
```

Esto escribe `estudio-voz/transcripciones-whisper-small.csv` y los demás. Por omisión no usa el detector de voz, para que las
pausas largas de una persona mayor no corten la frase; `--con-vad` lo prende para comparar.

## 6. Tomar la referencia del navegador

El navegador de la tableta usa su propio reconocedor. Para medirlo con las mismas frases: abrir **Hoy › Registrar** en el
navegador que usa la tableta, tocar el micrófono, y que ella repita la frase. La caja de texto muestra lo que el navegador
entendió. Anotarlo en `estudio-voz/transcripciones-navegador.csv`:

```
id,texto
01,ya me tomé la pastilla
02,
03,ya me la tomé
```

Si el navegador no entendió nada, dejar el texto vacío. Esta parte se hace **en la misma sesión**, con las mismas frases, para
poder comparar.

## 7. Sacar el informe

```bash
npx tsx scripts/asr-eval/evaluar.ts estudio-voz
```

Escribe `estudio-voz/informe.md` con una tabla por sistema:

| Columna | Qué significa |
|---|---|
| Frases | Cuántas frases tuvo ese sistema |
| Error de palabras (WER) | Porcentaje de palabras mal, de menos o de más. Menor es mejor |
| Frases exactas | En cuántas coincidió palabra por palabra (sin contar acentos ni signos) |
| **Intención correcta** | En cuántas el cerebro de voz (`classify()`) entendió lo que ella quiso. **Es la cifra que importa** |
| **Alarmas detectadas** | De las 3 frases de alarma, cuántas dispararon la regla de alarma |

Debajo, el detalle de cada frase que no salió exacta: lo que dijo, lo que se entendió y la intención.

## 8. Cómo leer el resultado

- Una frase puede tener un error de palabras alto y aun así dar la intención correcta ("ya me tomé la pastilla" contra "ya me
  tome pastilla"). Para este proyecto manda la **intención**, no el WER.
- **Las alarmas pesan más.** Si una frase de alarma no se detecta, es un riesgo real: en el informe se ve aparte. Ninguna mejora
  de otro tipo compensa perder una alarma.
- Con 40 frases y una persona, las diferencias pequeñas (uno o dos puntos) no significan nada. Una diferencia grande, por
  ejemplo 15 o más frases, sí es una señal.
- El navegador y Whisper no se comparan con un tercero "perfecto": la referencia es lo que se le pidió decir.

Decisiones posibles:

| Resultado | Qué sugiere |
|---|---|
| El navegador entiende casi todo | No hay problema que resolver; cerrar el estudio |
| Whisper entiende bastante más que el navegador | Vale la pena una segunda fase: voz espontánea y, quizá, Whisper en el servidor como opción |
| Ninguno entiende bien las alarmas | Prioridad alta: botones grandes como plan principal y revisar las reglas de alarma |
| Se entiende bien, pero ella se cansa o se incomoda | El problema no es el reconocedor sino la forma de interactuar |

## 9. Al terminar

1. Revisar `informe.md` y copiar a un lugar seguro solo las cifras.
2. **Borrar los audios:** `rm -rf estudio-voz/audio` (y los del teléfono).
3. Las transcripciones son texto de frases de su rutina, sin nombre: se pueden conservar o borrar.
4. Anotar aquí abajo la fecha y un resumen de dos líneas.

## Resultados

_Pendiente: aún no se ha hecho ninguna sesión._

## Segunda fase (si el resultado lo justifica)

- Voz espontánea: situaciones ("¿qué le dirías a la tableta si ya te tomaste la pastilla?") en lugar de repetir frases; la
  referencia se transcribe a mano.
- Más personas mayores, cada una con su permiso, para ver si lo de ella se repite.
- Whisper afinado con voces de mayores, o un servidor propio con GPU (ver PENDIENTES). Con una persona no se puede entrenar nada.
