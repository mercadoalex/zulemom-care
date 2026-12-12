# Borrador del artículo (Builder Center)

Para publicar en AWS Builder Center con la etiqueta **#social-good**. Primero en español y luego en inglés; publique el
que vaya a usar (o los dos). Lo que está entre `[corchetes]` se ajusta a la historia real antes de publicar.

Sugerencias para publicarlo:
- **Imagen de portada:** `docs/screenshots/tablet-photos.png` (la tableta con una foto de la familia).
- **Dentro del texto:** `docs/screenshots/tablet-pill.png` en "Su tableta y su Alexa" y `docs/screenshots/today.png` en "La familia".
- **Enlaces:** la app (https://main.d146fhslf32hq0.amplifyapp.com), el repositorio
  (https://github.com/mercadoalex/zulemom-care) y el video.
- **Etiquetas:** #social-good, #amplify, #kiro, #aws-agent-toolkit.

---

# Versión en español

## Cuidar juntos a quien nos cuidó: cómo construí una app para mi mamá con AWS Amplify, Kiro y mucho, mucho cariño

Mi mamá tiene 86 años. Por el glaucoma casi no ve, y tiene diabetes. Tiene una prótesis en una rodilla; la operación
de la otra se canceló por la pandemia de COVID-19, y hoy ya no quiere hacérsela. Ya no se levanta de la cama. La
cuidamos entre varios: [mis hermanos, yo y una cuidadora que está con ella en el día]. No vivimos en la misma casa.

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
  antes de tomarla, para no tomarla dos veces.
- **Con los ojos y un toque, en su tableta.** Letra enorme, amarillo sobre negro y botones gigantes. A la hora de cada
  medicina le pregunta en voz alta si ya se la tomó, y ella contesta con la voz o con un botón. Abajo hay un botón rojo
  de URGENCIA: cinco segundos para arrepentirse y luego la familia recibe un SMS.

La combinación es lo que cambia su día: la voz cuando no puede ver o no alcanza la tableta, y la pantalla para lo que se
entiende mejor viendo.

Con la poca vista que le queda, siempre me pide que le enseñe fotos de sus nietas. Por eso, cuando nadie usa la
tableta, se llena de fotos de la familia a pantalla completa, con la hora, el día y un pie en letra grande: "Sofi, tu
nieta". Es para recordarle que ella es la vida que dio la vida. Cada quien sube sus fotos desde su celular. Un toque las
quita, y nunca tapan una pregunta de pastilla, una llamada ni el botón de urgencia.

**La cuidadora.** Desde su celular anota tomas, presión, comidas, líquidos y cambios de postura con uno o dos toques.
Una persona en cama necesita cambiar de postura cada dos o tres horas para no hacerse llagas. Si se pasa ese tiempo,
la app lo marca en rojo.

**La familia.** Desde donde esté, ve el día completo en un tablero. Cada noche a las ocho le llega un correo con un
resumen escrito con Amazon Bedrock. Solo recibe un SMS cuando algo es urgente o pide una decisión. Y una sección de
análisis muestra tendencias de presión, sueño, comidas y baño.

**El plan B.** La cuidadora también necesita descansar, y a veces se enferma. La familia marca en la app sus días de
descanso, y si un día queda sin nadie, el tablero avisa con tiempo. Ahí mismo está la lista de suplentes y agencias de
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
  correo con una contraseña temporal.
- **Las fotos pierden su ubicación GPS** antes de subirse, y solo se ven con enlaces firmados que vencen en una hora.
- **Funciona en español e inglés**, según el navegador de cada quien.

### Cómo está hecha

El frontend es React con Vite y TypeScript. El backend es **AWS Amplify Gen 2** en `us-east-1`: Cognito para el
inicio de sesión, AppSync y DynamoDB para los datos, S3 para fotos y voces, Lambda para la lógica (revisar las tomas
cada 15 minutos, el reporte diario, las invitaciones), Bedrock Nova Lite para el resumen, Polly para la voz de la
tableta y SES para los correos. Todo se cobra por uso; para una familia, el costo es [de unos pocos dólares al mes].

La idea, el plan, los diagramas y las especificaciones los maduré primero con **Amazon Quick**, para generar la
documentación. Luego **Kiro** escribió el código conmigo, PR por PR. El proyecto incluye el **skill de Amplify del AWS
Agent Toolkit**, las guías oficiales que le dicen
al agente cómo trabajar con Amplify Gen 2. Antes de entregar, revisé el backend contra esas guías. Encontré dos cosas
que se me habían pasado: las identidades de invitado venían encendidas sin necesidad, y las tablas no tenían respaldo
continuo. Las dos quedaron corregidas, y la revisión completa está en el repositorio.

### Lo que aprendí

- **La región importa.** Quería desplegar en México, pero la región de México todavía no tiene Amplify Hosting.
- **Dar acceso no es un solo cambio.** Como cada registro lleva su lista de miembros, invitar a alguien significa
  agregarlo a todos los registros del círculo. Lo resolví con una función que lo hace de forma segura y que se puede
  repetir sin problema.
- **La accesibilidad no es un extra.** Para alguien que casi no ve, el tamaño de la letra y el contraste deciden si la
  app sirve o no.

### Lo que sigue

Encontrar quién cubra, más rápido. Hoy "Pedir reemplazo" abre WhatsApp y el mensaje se manda a una agencia a la vez.
Quiero que sea más parecido a pedir un viaje: con
[AWS End User Messaging Social](https://aws.amazon.com/end-user-messaging/whatsapp/), que conecta la API de WhatsApp
Business con AWS ([guía](https://docs.aws.amazon.com/end-user-messaging/latest/userguide/nx-whatsapp.html)), la app
podría mandar la solicitud a varias agencias al mismo tiempo y recibir sus cotizaciones y confirmaciones directo en el
tablero de la familia. La decisión y el trato seguirían siendo de la familia con la agencia.

Y conectar su casa. Con Alexa ya en su cuarto, el siguiente paso son dispositivos que le den independencia desde la cama:
apagar y prender la luz, prender el calentador, un portero automático con cámara para saber quién toca, y cualquier otro
que le mejore la calidad de vida. Si cuidas a alguien, me encantaría saber qué te haría falta.

**Pruébala:** https://main.d146fhslf32hq0.amplifyapp.com · **Código:** https://github.com/mercadoalex/zulemom-care ·
**Video:** [enlace]

*Cuidar juntos a quien nos cuidó.* #social-good

---

# English version

## Caring together for those who cared for us: how I built an app for my mom with AWS Amplify, Kiro and lots and lots of love

My mom is 86. Glaucoma has taken most of her sight, and she has diabetes. She has a replacement in one knee; surgery
on the other was cancelled during the COVID-19 pandemic, and now she doesn't want it anymore. She no longer gets out
of bed. Several of us take care of her: [my siblings, me, and a caregiver who is with her during the day]. We don't
live in the same house.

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
  doesn't take it twice.
- **By sight and a tap, on her tablet.** Huge type, yellow on black, and giant buttons. At each medication time it asks
  her out loud whether she took her pill, and she answers by voice or with one button. At the bottom there is a red
  URGENCY button: five seconds to cancel, then the family gets a text message.

The combination is what changes her day: voice when she can't see or can't reach the tablet, and the screen for what is
easier to understand by looking.

With the little sight she has left, she always asks me to show her photos of her granddaughters. So when nobody is
using the tablet, it fills with family photos, full screen, with the time, the day and a large caption: "Sofi, your
granddaughter". It's there to remind her that she is the life that gave life. Everyone uploads photos from their phone.
One tap dismisses them, and they never cover a pill question, a call or the urgency button.

**The caregiver.** From her phone she logs doses, blood pressure, meals, fluids and repositioning in one or two taps.
Someone who is bedridden needs to be turned every two or three hours to avoid bedsores. When that time passes, the app
flags it in red.

**The family.** Wherever they are, they see the whole day on a dashboard. Every night at eight they get an email with
a summary written with Amazon Bedrock. They only get a text when something is urgent or needs a decision. An insights
page shows trends in blood pressure, sleep, meals and bathroom habits.

**Plan B.** The caregiver needs rest too, and sometimes she gets sick. The family marks her days off in the app, and if
a day is left uncovered, the dashboard warns them ahead of time. Right there is the list of backup caregivers and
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
  email with a temporary password.
- **Photos lose their GPS location** before upload, and they are only shown through signed links that expire in an hour.
- **It works in Spanish and English**, following each person's browser.

### How it's built

The frontend is React with Vite and TypeScript. The backend is **AWS Amplify Gen 2** in `us-east-1`: Cognito for
sign-in, AppSync and DynamoDB for data, S3 for photos and voices, Lambda for the logic (checking doses every 15 minutes,
the daily report, invitations), Bedrock Nova Lite for the summary, Polly for the tablet's voice and SES for email.
Everything is pay-per-use; for one family the cost is [a few dollars a month].

I shaped the idea, the plan, the diagrams and the specs first with **Amazon Quick**, to produce the documentation. Then
**Kiro** wrote the code with me, one pull request at a time. The project includes the **Amplify skill from the AWS
Agent Toolkit**, the official guides that tell
the agent how to work with Amplify Gen 2. Before submitting, I reviewed the backend against those guides. It caught two
things I had missed: guest identities were on for no reason, and the tables had no continuous backup. Both are fixed,
and the full review is in the repository.

### What I learned

- **Region matters.** I wanted to deploy in Mexico, but the Mexico region doesn't have Amplify Hosting yet.
- **Granting access isn't one change.** Because every record carries its member list, inviting someone means adding
  them to every record in the circle. I solved it with a function that does it safely and can be re-run without harm.
- **Accessibility isn't an extra.** For someone who can barely see, type size and contrast decide whether the app works
  at all.

### What's next

Finding cover, faster. Today "Request a replacement" opens WhatsApp, and the message goes to one agency at a time. I
want it to feel more like booking a ride: with
[AWS End User Messaging Social](https://aws.amazon.com/end-user-messaging/whatsapp/), which connects the WhatsApp
Business API to AWS ([guide](https://docs.aws.amazon.com/end-user-messaging/latest/userguide/nx-whatsapp.html)), the
app could send the request to several agencies at once and receive their quotes and confirmations right on the family
dashboard. The decision and the agreement would still be between the family and the agency.

And connecting her home. With Alexa already in her room, the next step is devices that give her independence from her bed:
turning the light on and off, turning on the heater, a video doorbell to see who is at the door, and anything else that
improves her quality of life. If you care for someone, I'd love to hear what you would need.

**Try it:** https://main.d146fhslf32hq0.amplifyapp.com · **Code:** https://github.com/mercadoalex/zulemom-care ·
**Video:** [link]

*Caring together for those who cared for us.* #social-good
