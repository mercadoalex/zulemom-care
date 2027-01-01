# Borrador del artículo (Builder Center)

Para publicar en AWS Builder Center con la etiqueta **#social-good**. Primero en español y luego en inglés; publique el
que vaya a usar (o los dos). Lo que está entre `[corchetes]` se ajusta a la historia real antes de publicar.

Sugerencias para publicarlo:
- **Imagen de portada:** `docs/screenshots/tablet-photos.png` (la tableta con una foto de la familia).
- **Dentro del texto:** `docs/screenshots/tablet-pill.png` en "Su tableta y su Alexa", `tablet-ayuda.png` y `ya-voy.png`
  en "Cuando dice necesito ayuda", `guia-pastillero.png` en "El pastillero", `calendario.png` en "El plan B" y
  `docs/screenshots/today.png` en "La familia". (Las capturas nuevas salen del modo demo: recórtelas para quitar la
  barra "MODO DEMO" o tómelas otra vez en la app real.)
- **Enlaces (el artículo debe llevar los tres, y la categoría):** la app (https://main.d146fhslf32hq0.amplifyapp.com/AmplifyYourIdeas), el
  repositorio (https://github.com/mercadoalex/zulemom-care) y el video de YouTube. Antes de publicar, llene lo que está entre
  `[corchetes]` (el enlace del video) y confirme el costo medido con Cost Explorer.
- **Qué pide el concurso del artículo:** más de 500 palabras con una visión general y por qué importa, el momento "aha", un
  consejo para la comunidad, lo aprendido y lo que haría distinto, el costo de correr la app, la categoría, y los tres
  enlaces. Todo está en las secciones de abajo.
- **Etiquetas:** #social-good, #amplify, #kiro, #aws-agent-toolkit.

---

# Versión en español

## Cuidar juntos a quien nos cuidó: cómo construí una app para mi mamá con AWS Amplify, Kiro y mucho, mucho cariño

Mi mamá tiene 86 años. Por el glaucoma casi no ve, y tiene diabetes. Tiene una prótesis en una rodilla; la operación
de la otra se canceló por la pandemia de COVID-19, y hoy ya no quiere hacérsela. Ya no se levanta de la cama. La
cuidamos entre varios: mis dos hermanos, yo y Rosa, una cuidadora que viene lunes, miércoles y viernes de 9 a 4. El
resto del tiempo nos turnamos entre los tres, y a veces pasa varias horas sola.

Durante años, la manera más efectiva que hemos encontrado para procurarla y comunicarnos ha sido WhatsApp, con mensajes
como estos:

> ¿Saben si comió algo?
> ¿Quién la cambió de postura?
> Hace rato que fui a verla le di Glucerna, pero vi que no había desayunado.

Las preguntas llegaban a cualquier hora y las respuestas, tarde. Con diabetes, saber si comió no es un detalle. Lo que
más pesaba no era el trabajo: era no saber.

Por eso construí **ZuleMom Care** para el hackathon "Amplify Your Ideas". La premisa es simple: cada persona del círculo
de cuidado ve lo que necesita, y nadie tiene que preguntar.

### Una experiencia para cada persona

**Su tableta y su Alexa.** Con glaucoma y sin poder levantarse, mi mamá no puede usar una app normal. Para una persona
mayor con poca vista y poca movilidad, la voz es el medio más natural: no hay que ver la pantalla ni alcanzarla. Por eso
ZuleMom Care le llega por dos caminos que comparten el mismo "cerebro":

- **Con la voz, en su Alexa.** Mi mamá ya le habla a Alexa todos los días, y le pusimos recordatorios como "Mamá,
  tómate las medicinas". Pero un recordatorio no sabe si se las tomó, y la familia tampoco. ZuleMom Care cierra ese
  hueco con una skill propia: ella dice "Alexa, abre mi cuidadora" y luego "ya tomé mi pastilla", "ya comí", "me siento
  mal", "quiero oír a mi familia" o "necesito ayuda". La app lo anota, le pone los mensajes de voz de sus nietas o le
  avisa a la familia. Y como a veces se le olvida, también puede preguntar: "¿Ya me tomé la Diosmina de las 12?". Alexa
  le contesta con lo que está anotado, y si no hay registro de una toma que ya pasó, le pide preguntar a quien la cuida
  antes de tomarla, para no tomarla dos veces. También pregunta lo que le preocupa: "¿Mañana viene Rosa?". Si es
  sábado, Alexa le contesta: "Mañana no le toca a Rosa. Viene el lunes de las 9 de la mañana a las 4 de la tarde."
- **Con los ojos y un toque, en su tableta.** Letra enorme, amarillo sobre negro y botones gigantes. A la hora de cada
  medicina le pregunta en voz alta si ya se la tomó, y ella contesta con la voz o con un botón. Abajo hay un botón rojo
  de URGENCIA: cinco segundos para arrepentirse y luego la familia recibe un SMS.

La combinación es lo que cambia su día: la voz cuando no puede ver o no alcanza la tableta, y la pantalla para lo que se
entiende mejor viendo.

**Cuando dice "necesito ayuda".** Al principio, "necesito ayuda" avisaba a toda la familia como urgencia, y la app le
contestaba "ya avisé a tu familia". Pero muchas veces lo que quiere es su pomada para las rodillas, o un vaso de agua. Y
pasa ratos sola. Ahora la app primero le pregunta: "¿Qué necesitas? ¿Algo, como tu pomada o agua? ¿Te sientes mal? ¿O es
urgente?". Si necesita algo, el aviso le llega por SMS a Rosa, si está en su turno. Si en cinco minutos nadie contesta,
nos llega a mi hermana y a mí. Si se siente mal o es urgente, nos llega a todos al mismo tiempo, también de noche. Si
menciona el pecho, una caída o que le falta el aire, no se pregunta nada: se avisa de inmediato. Y si no contesta, se
trata como urgencia, porque ante la duda es mejor avisar de más.

Cada SMS trae un enlace con un botón: **Ya voy**. Cuando Rosa lo toca, la tableta le dice en voz alta a mi mamá: "Rosa
ya viene en camino". Para alguien que no ve, saber que alguien ya va es lo que la tranquiliza.

**Noticias de la familia.** Desde Familia escribimos cumpleaños y noticias: "Hoy es el examen profesional de Fernanda",
"Sofi no fue a la escuela porque está enferma". La primera vez que usa la tableta o le habla a Alexa después de las
11:30, así sabemos que ya despertó, le cuenta la noticia una sola vez. Si pregunta "¿qué hay de nuevo?", se la repite.
Los cumpleaños se repiten cada año solos: "Hoy, 16 de diciembre, es el cumpleaños de tu hijo Alejandro".

Con la poca vista que le queda, siempre me pide que le enseñe fotos de sus nietas. Por eso, cuando nadie usa la
tableta, se llena de fotos de la familia a pantalla completa, con la hora, el día y un pie en letra grande: "Sofi, tu
nieta". Es para recordarle que ella es la vida que dio la vida. Cada quien sube sus fotos desde su celular. Un toque las
quita, y nunca tapan una pregunta de pastilla, una llamada ni el botón de urgencia.

**La cuidadora.** Desde su celular anota tomas, presión, comidas, líquidos y cambios de postura con uno o dos toques.
Una persona en cama necesita cambiar de postura cada dos o tres horas para no hacerse llagas. Si se pasa ese tiempo,
la app lo marca en rojo.

**El pastillero.** Mi hermana le arma un pastillero cada semana: siete cajitas de colores, una por día, cada una con
mañana, tarde y noche. La app lo conoce. A la hora de la toma, en lugar de "Losartán y Metformina", la tableta le dice:
"es hora de sus pastillas de la tarde, en la cajita del jueves". En "Ahora toca", quien la cuida ve el color de la
cajita, el compartimento y la **foto de cada medicina**, la caja o la pastilla, para no confundirla. Hay una guía
imprimible para llenar el pastillero, sacada de las medicinas y horarios registrados.

**La familia.** Desde donde esté, ve el día completo en un tablero. Cada noche a las ocho le llega un correo con un
resumen escrito con Amazon Bedrock. Solo recibe un SMS cuando algo es urgente o pide una decisión. Y una sección de
análisis muestra tendencias de presión, sueño, comidas y baño.

**El plan B.** La cuidadora también necesita descansar, y a veces se enferma. La app conoce su horario, y en un
calendario la familia marca sus descansos y quién la cubre. Los días que no le tocan salen rayados, para repartírnoslos
entre los hermanos. Si un día queda sin nadie, sale en rojo y el tablero avisa con tiempo. Cuando ya sabemos que Rosa
no viene pero todavía no confirmamos quién la cubre, el día se marca "por definir". Ahí mismo está la lista de suplentes y agencias de
confianza que la propia familia guarda. Con un toque en "Pedir reemplazo" se arma el mensaje con las fechas y lo que
se necesita, y se manda por WhatsApp, llamada o correo. La app nunca contacta a nadie por su cuenta: solo deja el
mensaje listo. Para quien llega a cubrir, hay una ficha imprimible con sus medicinas, horarios y cuidados, para que
el primer día no dependa de la memoria de nadie.

### Responsable antes que llamativa

Es una app con datos de salud de una persona real, así que cada decisión pasó por la misma pregunta: ¿esto la cuida o
la expone?

- **El análisis no usa IA y no diagnostica.** Son reglas fijas y revisadas ("lleva tres días sin evacuar") que siempre
  terminan en "coméntelo con su médico". La IA solo redacta el resumen del día con datos que ya están registrados.
- **Solo el círculo de cuidado ve los datos.** Cada registro lleva las listas de quién puede verlo, y AppSync las hace
  cumplir en el servidor, no solo en la pantalla.
- **Un solo administrador**, quien registró a la persona, invita a los demás. La invitación crea la cuenta y manda un
  correo con una contraseña temporal. Sus permisos se cumplen en el servidor: el resto de la familia solo puede
  marcar el pastillero, y los datos de la persona, las medicinas y el equipo se guardan a través de funciones Lambda
  que comprueban quién es el administrador. Una pantalla modificada no se salta la regla.
- **Todo cambio queda en un historial.** Cada edición de medicinas, de los datos de la persona y del equipo se
  anota en el servidor, con quién la hizo y qué cambió ("Gaby cambió la dosis de Losartán: 50 mg → 100 mg").
- **Tus datos son tuyos.** El administrador puede descargar un ZIP con todo (tablas en CSV, el historial, fotos, voces
  y fotos de medicinas) y, si lo decide, eliminar la cuenta: escribe "Si entiendo" y la app borra los datos, los
  archivos y las cuentas de quienes no están en otro círculo. Las recetas escaneadas caducan solas a los 30 días. Lo
  que no se borra al instante está dicho con claridad: los respaldos de DynamoDB (hasta 35 días) y los registros de
  Lambda.
- **Las fotos pierden su ubicación GPS** antes de subirse, y solo se ven con enlaces firmados que vencen en una hora.
  El servidor revisa que la foto de una medicina sea de verdad un JPEG y no pese de más.
- **Un pedido de ayuda nunca se calla.** Los avisos de ayuda no tienen límite de frecuencia, y si no contesta se trata
  como urgencia. El enlace "Ya voy" no pide contraseña, pero es único para cada SMS, vence en 24 horas y solo anota quién
  va. Abrirlo no contesta por nadie: los teléfonos abren solos los enlaces para mostrar una vista previa, así que hay
  que tocar el botón.
- **Funciona en español e inglés**, según el navegador de cada quien. Lo que escribe la familia no se traduce, y la voz
  de la tableta, los SMS y el reporte médico siguen en español.
- **Tú o usted, según la persona.** Mi mamá me habla de tú, pero otras familias quizá quieran tratar de usted a la
  suya. El administrador lo decide por persona, y tanto la tableta como Alexa y los recordatorios hablan así.

### Cómo está hecha

El frontend es React con Vite y TypeScript. El backend es **AWS Amplify Gen 2** en `us-east-1`: Cognito para el inicio de
sesión, AppSync y DynamoDB para los datos, S3 para fotos y voces, Lambda para la lógica (revisar las tomas cada 15
minutos, el reporte diario, las invitaciones, los permisos del administrador), Bedrock para el resumen del día, Polly
para la voz de la tableta, SES para los correos y AWS End User Messaging SMS para los avisos. Cuando le avisa a Rosa,
EventBridge Scheduler deja programada la revisión de los cinco minutos. Los enlaces públicos ("Ya voy" y el memorial)
son Lambdas con su propia URL. En Alexa, la voz es la de Alexa: nuestra función solo responde con texto.

Tiene **844 pruebas de lógica y 36 del demo**, una verificación de que el backend se puede desplegar antes de cada cambio, y
todo en español e inglés. Las reglas de seguridad no viven en la pantalla: el servidor decide quién puede cambiar a la
persona, las medicinas y el equipo, y cada cambio queda en un historial.

La idea, el plan, los diagramas y las especificaciones los maduré primero con **Amazon Quick**. Luego **Kiro** escribió el
código conmigo, PR por PR. El proyecto incluye el **skill de Amplify del AWS Agent Toolkit**, las guías oficiales que le
dicen al agente cómo trabajar con Amplify Gen 2. Antes de entregar, revisé el backend contra esas guías. Encontré dos
cosas que se me habían pasado: las identidades de invitado venían encendidas sin necesidad, y las tablas no tenían
respaldo continuo. Las dos quedaron corregidas, y la revisión completa está en el repositorio.

### Cuando llega el momento de despedirse

Una app de cuidado también tiene que saber terminar. Cuando una persona deja de necesitar cuidado, el administrador puede
**darla de baja**: elige el motivo, la app le avisa con claridad que su información ya no estará disponible, le ofrece
descargar una copia completa (tablas que abre Excel, fotos y voces) y pide escribir "Si entiendo". Si la persona falleció,
puede crear antes un **memorial**: su foto, unas palabras de la familia, fotos elegidas, mensajes de otros familiares y
velas que cualquiera puede encender. Se comparte con un enlace que se puede apagar cuando se quiera, y se queda mientras
la cuenta exista. No lo pidió ningún concurso; lo puse porque cuidar también es acompañar hasta el final.

### Para quién es, y cómo sabré si sirve

Es para personas mayores con baja visión que se cuidan en casa, y para las familias dispersas que las acompañan: una
comunidad que casi no tiene herramientas hechas para ella. Elegí **#social-good** por la salud y el cuidado en casa.
Todavía no tengo cifras de impacto, porque la app aún no está en uso diario; lo que sí hice es que **registre lo que se
puede medir**: cuánto tarda alguien en contestar un pedido de ayuda, cuántas tomas se confirman el mismo día y cuántos
días quedaron sin cuidadora y se detectaron a tiempo.

### Mi momento "aha"

Empecé con un botón de pánico que avisaba a todos. En cuanto lo imaginé funcionando, vi el problema: avisar a todos por
todo cansa a la familia, y pronto nadie hace caso. Lo que cuida de verdad es otra cosa: preguntar primero qué necesita,
avisar a la persona correcta (la cuidadora que está de turno), esperar cinco minutos y solo entonces avisar a la familia,
y, cuando alguien toca "Ya voy", **decírselo a mi mamá en voz alta**. Para quien no ve, saber que alguien viene lo es todo.
Pedir ayuda no es un botón: es un circuito que se cierra.

### Un consejo para quien construya algo parecido

- **Prueba cómo se despliega el backend en cada cambio, no solo la lógica.** Una verificación de la plantilla de AWS me
  atrapó un nombre de mutación que Amplify ya genera solo, antes de que llegara a producción.
- **Escribe las reglas de validación una vez** y úsalas en la pantalla y en el servidor: así el formulario avisa antes de
  enviar y el servidor no confía en la pantalla.
- **Haz que las pruebas manden el mismo formato que manda la nube.** Un error mío llegó a producción porque mis pruebas
  enviaban un formato de evento distinto al de Amplify; ahora una prueba lo vigila.

### Lo que aprendí y lo que haría distinto

- **La región importa.** Quería desplegar en México, pero la región de México todavía no tiene Amplify Hosting.
- **Dar acceso no es un solo cambio.** Como cada registro lleva su lista de miembros, invitar a alguien significa
  agregarlo a todos los registros del círculo. Lo resolví con una función segura que se puede repetir sin problema.
- **La accesibilidad no es un extra.** Para alguien que casi no ve, el tamaño de la letra y el contraste deciden si la
  app sirve o no.
- **Lo haría distinto:** empezaría por la tableta real y una prueba con la familia antes de sumar funciones, y probaría
  contra AWS real más seguido, en lugar de acumular cambios. También definiría desde el primer día cómo se ven todos los
  formularios (ventana, validación antes de enviar, progreso y resultado): tuve que volver a hacerlos.

### Dónde estamos hoy

Con honestidad: todavía no es mi rutina diaria. Falta la tableta Android y contratar a otra persona que ayude, y enseñarle
a usar la app. Los SMS están en el modo de pruebas de AWS y se ha probado Alexa en su consola, no en el Echo de mi mamá. Lo
que ves en el demo es la app real con datos de ejemplo.

### Cuánto cuesta

Lo separo en tres, porque no es lo mismo.

**Único.** El logo, que generé con un modelo de imágenes de Bedrock: $0.16.

**Fijo (cada año o cada mes).** El dominio `zulemom.care`, **$49 USD al año** (es una terminación de nicho con precio de dominio premium), y una zona
hospedada en Route 53, $0.50 al mes: unos $4.60 al mes en total. Todo lo demás es por uso.

**Por uso (medido).** En diciembre de 2026, con una sola familia de pruebas, el costo de usar la app fue de **centavos**:
casi todo cae dentro del nivel gratuito. Eso no dice mucho de lo que costaría con más gente, así que calculé qué pasaría.

**Por uso (estimado).** Con precios de lista de AWS en `us-east-1` (Polly neural, $16 por millón de caracteres; AppSync,
$4 por millón de operaciones; DynamoDB bajo demanda, $0.125 por millón de lecturas y $0.625 por millón de escrituras;
Lambda y SES) y estas suposiciones por familia al mes: la tableta habla unas 60 frases al día (126 mil caracteres),
45 mil operaciones de datos, 6 mil invocaciones de funciones y 90 correos. **No incluye SMS ni el soporte.**

| Familias | Por mes, sin caché de voz | Por mes, con caché de voz (80 %) |
|---|---|---|
| 1 | $2.3 | $0.7 |
| 100 | ~$230 | ~$70 |
| 1,000 | ~$2,300 | ~$700 |
| 10,000 | orden de magnitud: ~$23,000 | ~$7,000 |

Es decir, unos **$2.3 por familia al mes** sin caché, y unos **$0.7** con ella.

Para 10,000 familias son solo cifras de orden de magnitud: habría precios por volumen, usuarios activos de Cognito más
allá del nivel gratuito, SMS y soporte que no estoy contando. Lo importante es la forma de la curva: **casi todo el costo
es la voz de la tableta**. Un dato que me gustó: en el Echo la voz es la de Alexa y no cuesta nada.

### Cómo escalaría

1. **Guardar en caché las frases habladas** (ya está hecho). "¿Ya te tomaste tu pastilla?" se repite todos los días; se
   guarda en S3 con su resumen como nombre y no vuelve a pagarse. Es el ahorro más grande: con 80 % de aciertos, cerca del
   70 % del costo. Ese 80 % es una suposición; el registro de la función cuenta los aciertos reales.
2. **La revisión de dosis cada 15 minutos recorre a todas las personas.** Con miles de familias convendría consultar solo
   lo que toca en esos minutos.
3. **Límites que ya existen:** 30 miembros por círculo y 3 personas por círculo, para que una cuenta no pueda crecer sin control.
4. **Presupuestos y alertas** en AWS Budgets, y salir del modo de pruebas de SMS para poder cobrar un servicio.

Y si algún día el uso fuera enorme y constante, o hubiera requisitos de cumplimiento, reevaluaría la arquitectura (por
ejemplo, contenedores). Hoy no hace falta: la arquitectura sin servidores crece sola y cobra por uso.

### Lo que sigue

WhatsApp de dos vías para "Ya voy". Hoy Rosa contesta con un enlace en el SMS. Con
[AWS End User Messaging Social](https://aws.amazon.com/end-user-messaging/whatsapp/), el aviso le llegaría por WhatsApp con
un botón, y su respuesta regresaría a la app para que la tableta le diga a mi mamá que ya viene.

Encontrar quién cubra, más rápido. Hoy "Pedir reemplazo" abre WhatsApp y el mensaje se manda a una agencia a la vez. Quiero
que sea más parecido a pedir un viaje: la app podría mandar la solicitud a varias agencias al mismo tiempo y recibir sus
cotizaciones directo en el tablero de la familia. La decisión y el trato seguirían siendo de la familia.

Un jardín de recuerdos. Un lugar donde la familia guarde las historias de su vida (su boda, el pueblo donde creció, la
primera comunión de una nieta) con fotos, audio y video, para volver a contárselas. La terapia de reminiscencia tiene beneficios
pequeños pero reales; no promete más que eso.

Llevar sus datos al médico. Un botón para descargar sus medicinas, tomas y mediciones en FHIR, el formato abierto que usan
muchos sistemas de salud, para entregarlo en la consulta o al llegar a una residencia. Sin conectarse a ningún hospital: la
familia decide a quién se lo da.

Y conectar su casa. Con Alexa ya en su cuarto, el siguiente paso son dispositivos que le den independencia desde la cama:
la luz, el calentador, un portero automático con cámara. Si cuidas a alguien, me encantaría saber qué te haría falta.

**Pruébala:** https://main.d146fhslf32hq0.amplifyapp.com/AmplifyYourIdeas (entra con una cuenta de prueba en un clic) ·
**Código:** https://github.com/mercadoalex/zulemom-care (Apache-2.0) · **Video:** [enlace] · **Categoría:** #social-good

*Cuidar juntos a quien nos cuidó.* Hecho para el AWS Amplify Your Ideas Competition.

---

# English version

## Caring together for those who cared for us: how I built an app for my mom with AWS Amplify, Kiro and lots and lots of love

My mom is 86. Glaucoma has taken most of her sight, and she has diabetes. She has a replacement in one knee; surgery
on the other was cancelled during the COVID-19 pandemic, and now she doesn't want it anymore. She no longer gets out
of bed. Several of us take care of her: my two siblings, me, and Rosa, a caregiver who comes Monday, Wednesday and
Friday from 9 to 4. The rest of the time the three of us take turns, and sometimes she spends hours alone.

For years, the most effective way we've found to look after her and stay in touch has been WhatsApp, with messages like
these:

> Does anyone know if she ate anything?
> Who turned her?
> I stopped by a while ago and gave her a Glucerna, but I saw she hadn't had breakfast.

The questions came at any hour, and the answers came late. With diabetes, knowing whether she ate isn't a detail. The
hardest part wasn't the work. It was not knowing.

So I built **ZuleMom Care** for the "Amplify Your Ideas" hackathon. The idea is simple: everyone in the care circle
sees what they need, and nobody has to ask.

### One experience for each person

**Her tablet and her Alexa.** With glaucoma and unable to get up, my mom can't use a regular app. For an older person
with little sight and limited mobility, voice is the most natural way in: no need to see the screen or reach it. So
ZuleMom Care reaches her two ways, sharing the same "brain":

- **By voice, on her Alexa.** My mom already talks to Alexa every day, and we set reminders like "Mom, take your
  medicine". But a reminder doesn't know whether she took it, and neither does the family. ZuleMom Care closes that gap
  with its own skill: she says, in Spanish, "Alexa, open my caregiver" and then "I took my pill", "I ate", "I feel sick",
  "I want to hear my family" or "I need help". The app logs it, plays her granddaughters' voice messages or alerts the
  family. And since she sometimes forgets, she can also ask: "Did I take my Diosmin at 12?". Alexa answers with what
  is logged, and if a dose that was due has no record, it asks her to check with her caregiver before taking it, so she
  doesn't take it twice. She also asks what worries her: "Is Rosa coming tomorrow?". On a Saturday, Alexa answers:
  "Tomorrow is not Rosa's day. She comes Monday from 9 in the morning to 4 in the afternoon."
- **By sight and a tap, on her tablet.** Huge type, yellow on black, and giant buttons. At each medication time it asks
  her out loud whether she took her pill, and she answers by voice or with one button. At the bottom there is a red
  URGENCY button: five seconds to cancel, then the family gets a text message.

The combination is what changes her day: voice when she can't see or can't reach the tablet, and the screen for what is
easier to understand by looking.

**When she says "I need help".** At first, "I need help" alerted the whole family as an emergency, and the app told her
"I let your family know". But often what she wants is her knee ointment, or a glass of water. And she spends time alone.
Now the app first asks: "What do you need? Something, like your ointment or water? Do you feel sick? Or is it urgent?".
If she needs something, the text goes to Rosa when she is on shift. If nobody answers in five minutes, it goes to my
sister and me. If she feels sick or it's urgent, it reaches all of us at once, at night too. If she mentions her chest,
a fall or shortness of breath, there is no question: we are alerted right away. And if she doesn't answer, it is treated
as urgent, because when in doubt it is better to alert too much.

Every text has a link with one button: **On my way**. When Rosa taps it, the tablet tells my mom out loud: "Rosa is on
her way". For someone who can't see, knowing that someone is already coming is what calms her down.

**Family news.** From the Family page we write birthdays and news: "Today is Fernanda's thesis defense", "Sofi stayed
home from school because she's sick". The first time she uses the tablet or talks to Alexa after 11:30, so we know she
is awake, it tells her the news once. If she asks "what's new?", it repeats it. Birthdays come back every year on their
own: "Today, December 16, is your son Alejandro's birthday".

With the little sight she has left, she always asks me to show her photos of her granddaughters. So when nobody is
using the tablet, it fills with family photos, full screen, with the time, the day and a large caption: "Sofi, your
granddaughter". It's there to remind her that she is the life that gave life. Everyone uploads photos from their phone.
One tap dismisses them, and they never cover a pill question, a call or the urgency button.

**The caregiver.** From her phone she logs doses, blood pressure, meals, fluids and repositioning in one or two taps.
Someone who is bedridden needs to be turned every two or three hours to avoid bedsores. When that time passes, the app
flags it in red.

**The pill organizer.** My sister fills a pill organizer every week: seven colored boxes, one per day, each with
morning, afternoon and night. The app knows it. At dose time, instead of "Losartan and Metformin", the tablet says:
"it's time for your afternoon pills, in Thursday's box". In "Up next", whoever is caring for her sees the box color,
the compartment and a **photo of each medication**, the box or the pill itself, so it isn't mixed up. A printable guide
for filling the organizer comes from the medications and schedules already in the app.

**The family.** Wherever they are, they see the whole day on a dashboard. Every night at eight they get an email with
a summary written with Amazon Bedrock. They only get a text when something is urgent or needs a decision. An insights
page shows trends in blood pressure, sleep, meals and bathroom habits.

**Plan B.** The caregiver needs rest too, and sometimes she gets sick. The app knows her schedule, and on a calendar
the family marks her days off and who covers. The days that aren't hers are striped, so we siblings can split them. If
a day is left with nobody, it turns red and the dashboard warns us ahead of time. When we know Rosa isn't coming but
haven't confirmed who covers, the day is marked "to be decided". Right there is the list of backup caregivers and
trusted agencies that the family keeps itself. One tap on "Request a replacement" builds a message with the dates and
what is needed, ready to send by WhatsApp, phone or email. The app never contacts anyone on its own; it only gets the
message ready. Whoever comes to cover gets a printable sheet with her medications, schedules and care routines, so the
first day doesn't depend on anyone's memory.

### Responsible before flashy

This app holds a real person's health data, so every decision went through the same question: does this protect her
or expose her?

- **Insights don't use AI and don't diagnose.** They are fixed, reviewed rules ("three days without a bowel movement")
  that always end with "talk to her doctor". AI only drafts the daily summary from data that is already logged.
- **Only the care circle sees the data.** Every record carries the lists of who can see it, and AppSync enforces them
  on the server, not just in the UI.
- **One admin**, whoever registered the person, invites everyone else. The invitation creates the account and sends an
  email with a temporary password. The admin's permissions are enforced on the server: the rest of the family can only
  mark the pill organizer, and the person's details, the medications and the team are saved through Lambda functions
  that check who the admin is. A modified screen can't skip the rule.
- **Every change goes into a history.** Each edit to medications, the person's details and the team is recorded on the
  server, with who did it and what changed ("Gaby changed the dose of Losartan: 50 mg → 100 mg").
- **Your data is yours.** The admin can download a ZIP with everything (CSV tables, the history, photos, voice messages
  and medication photos) and, if they decide to, delete the account: they type "Si entiendo" and the app deletes the
  data, the files and the accounts of people who aren't in another circle. Scanned prescriptions expire on their own
  after 30 days. What isn't erased instantly is stated plainly: DynamoDB backups (up to 35 days) and Lambda logs.
- **Photos lose their GPS location** before upload, and they are only shown through signed links that expire in an hour.
  The server checks that a medication photo really is a JPEG and isn't too large.
- **A call for help is never silenced.** Help alerts have no rate limit, and no answer is treated as urgent. The "On my
  way" link needs no password, but it is unique to each text, expires in 24 hours and only records who is coming.
  Opening it doesn't answer for anyone: phones open links on their own to show a preview, so the button has to be
  tapped.
- **It works in Spanish and English**, following each person's browser. What the family writes isn't translated, and
  the tablet's voice, the texts and the medical report stay in Spanish.
- **Informal or formal "you", per person.** My mom talks to me in the informal form (tú), but other families may want
  to address theirs formally (usted). The admin chooses it per person, and the tablet, Alexa and the reminders all
  follow it.

### How it's built

The frontend is React with Vite and TypeScript. The backend is **AWS Amplify Gen 2** in `us-east-1`: Cognito for sign-in,
AppSync and DynamoDB for data, S3 for photos and voices, Lambda for the logic (dose checks every 15 minutes, the daily
report, invitations, the admin's permissions), Bedrock for the day's summary, Polly for the tablet's voice, SES for email
and AWS End User Messaging SMS for alerts. When it alerts Rosa, EventBridge Scheduler sets up the five-minute check. The
public links ("On my way" and the memorial) are Lambdas with their own URL. On Alexa, the voice is Alexa's own: our function
only answers with text.

It has **844 logic tests and 36 demo tests**, a check that the backend can be deployed before every change, and everything
in Spanish and English. The security rules don't live on the screen: the server decides who can change the person, the
medications and the team, and every change goes into a history.

I first matured the idea, the plan, the diagrams and the specs with **Amazon Quick**. Then **Kiro** wrote the code with me,
PR by PR. The project includes the **Amplify skill from the AWS Agent Toolkit**, the official guides that tell the agent how
to work with Amplify Gen 2. Before submitting I reviewed the backend against those guides. I found two things I had missed:
guest identities were on for no reason, and the tables had no continuous backup. Both are fixed, and the full review is in
the repository.

### When it is time to say goodbye

A care app also has to know how to end. When a person no longer needs care, the admin can **remove her**: choose the reason,
the app clearly warns that her information will no longer be available, offers a complete copy to download (tables Excel
opens, photos and voices) and asks them to type "Si entiendo". If the person passed away, they can first create a
**memorial**: her photo, a few words from the family, chosen photos, messages from other relatives and candles anyone can
light. It is shared with a link that can be turned off whenever you want, and it stays as long as the account exists. No
contest asked for it; I added it because caring also means accompanying someone to the end.

### Who it is for, and how I'll know it works

It is for older adults with low vision who are cared for at home, and for the scattered families that accompany them: a
community with almost no tools made for it. I chose **#social-good** because of health and home care. I don't have impact
figures yet, because the app is not in daily use; what I did was make it **record what can be measured**: how long someone
takes to answer a help request, how many doses are confirmed the same day, and how many days were left without a caregiver
and caught in time.

### My "aha" moment

I started with a panic button that alerted everyone. As soon as I imagined it working, I saw the problem: alerting everyone
about everything wears the family out, and soon nobody pays attention. What truly cares is something else: ask first what
she needs, alert the right person (the caregiver on shift), wait five minutes and only then alert the family, and, when
someone taps "On my way", **tell my mom out loud**. For someone who can't see, knowing someone is coming means everything.
Asking for help isn't a button: it's a loop that closes.

### A tip for anyone building something similar

- **Test how the backend deploys on every change, not just the logic.** A check of the AWS template caught a mutation name
  that Amplify already generates by itself, before it reached production.
- **Write the validation rules once** and use them on the screen and on the server: the form warns before sending and the
  server doesn't trust the screen.
- **Make your tests send the same format the cloud sends.** One of my bugs reached production because my tests sent a
  different event shape than Amplify does; now a test watches for it.

### What I learned and what I'd do differently

- **The region matters.** I wanted to deploy in Mexico, but the Mexico region doesn't have Amplify Hosting yet.
- **Granting access isn't a single change.** Since each record carries its member list, inviting someone means adding them to
  every record in the circle. I solved it with a safe function that can be repeated.
- **Accessibility isn't an extra.** For someone who can barely see, type size and contrast decide whether the app works.
- **I'd do it differently:** I'd start with the real tablet and a trial with the family before adding features, and I'd test
  against real AWS more often instead of piling up changes. I'd also define from day one how every form looks (window,
  validation before sending, progress and result): I had to redo them.

### Where we are today

Honestly: it is not my daily routine yet. I still need the Android tablet, to hire another person to help, and to teach
them the app. Texts are in AWS's test mode and I have tested Alexa in its console, not on my mom's Echo. What you see in the
demo is the real app with sample data.

### What it costs

I split it in three, because they are not the same.

**One-time.** The logo, which I generated with a Bedrock image model: $0.16.

**Fixed (per year or per month).** The `zulemom.care` domain, **$49 USD a year** (a niche extension with premium-domain pricing), and a Route 53 hosted
zone, $0.50 a month: about $4.60 a month in total. Everything else is pay-per-use.

**Pay-per-use (measured).** In December 2026, with a single test family, the cost of using the app was **cents**: almost
everything falls within the free tier. That doesn't say much about what it would cost with more people, so I worked out
what would happen.

**Pay-per-use (estimated).** Using AWS list prices in `us-east-1` (Polly neural, $16 per million characters; AppSync, $4
per million operations; DynamoDB on-demand, $0.125 per million reads and $0.625 per million writes; Lambda and SES) and
these assumptions per family per month: the tablet speaks about 60 phrases a day (126 thousand characters), 45 thousand
data operations, 6 thousand function invocations and 90 emails. **It does not include SMS or support.**

| Families | Per month, no voice cache | Per month, with voice cache (80%) |
|---|---|---|
| 1 | $2.3 | $0.7 |
| 100 | ~$230 | ~$70 |
| 1,000 | ~$2,300 | ~$700 |
| 10,000 | order of magnitude: ~$23,000 | ~$7,000 |

That is about **$2.3 per family per month** without a cache, and about **$0.7** with one.

For 10,000 families these are order-of-magnitude figures only: there would be volume pricing, Cognito active users beyond
the free tier, SMS and support that I'm not counting. What matters is the shape of the curve: **almost all of the cost is the
tablet's voice**. One thing I liked: on the Echo, the voice is Alexa's and costs nothing.

### How it would scale

1. **Cache the spoken phrases** (already done). "Did you take your pill?" repeats every day; it is stored in S3 under its
   hash and never paid for again. It is the biggest saving: with an 80% hit rate, about 70% of the cost. That 80% is an
   assumption; the function's log counts the real hits.
2. **The dose check every 15 minutes scans every person.** With thousands of families it should query only what is due in
   those minutes.
3. **Limits that already exist:** 30 members per circle and 3 people per circle, so an account can't grow without bounds.
4. **Budgets and alerts** in AWS Budgets, and leaving the SMS test mode in order to charge for a service.

And if one day usage were huge and steady, or there were compliance requirements, I would re-evaluate the architecture (for
example, containers). Today it isn't needed: the serverless architecture grows by itself and charges for use.

### What's next

Two-way WhatsApp for "On my way". Today Rosa answers with a link in the text. With
[AWS End User Messaging Social](https://aws.amazon.com/end-user-messaging/whatsapp/), the alert would reach her on WhatsApp
with a button, and her answer would come back to the app so the tablet tells my mom she's on her way.

Finding cover, faster. Today "Request a replacement" opens WhatsApp and the message goes to one agency at a time. I want it
to feel more like ordering a ride: the app could send the request to several agencies at once and receive their quotes
straight on the family's board. The decision and the deal would stay with the family.

A memory garden. A place where the family keeps the stories of her life (her wedding, the town where she grew up, a
granddaughter's first communion) with photos, audio and video, to tell them to her again. Reminiscence therapy has small but real
benefits; it promises no more than that.

Taking her data to the doctor. A button to download her medications, doses and readings in FHIR, the open format many health
systems use, to hand over at an appointment or when moving into a care home. Without connecting to any hospital: the family
decides who gets it.

And connecting her home. With Alexa already in her room, the next step is devices that give her independence from bed: the
light, the heater, a video doorbell. If you care for someone, I'd love to know what you'd need.

**Try it:** https://main.d146fhslf32hq0.amplifyapp.com/AmplifyYourIdeas (sign in with a test account in one click) ·
**Code:** https://github.com/mercadoalex/zulemom-care (Apache-2.0) · **Video:** [link] · **Category:** #social-good

*Caring together for those who cared for us.* Made for the AWS Amplify Your Ideas Competition.
