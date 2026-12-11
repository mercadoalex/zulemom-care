# Guion del video (menos de 3 minutos)

Hackathon **Amplify Your Ideas** · categoría #social-good · entrega: 15 de enero de 2027.

Dos versiones con la misma estructura y los mismos tiempos: **español** (la del demo) y **English** (para subtítulos o
para una segunda toma). Cada escena tiene **PANTALLA** (qué grabar) y **VOZ** (qué decir). Lo que está entre corchetes
`[así]` se ajusta a la historia real antes de grabar.

Duración meta: **2:50**. Unas 280 palabras habladas (unos 2 minutos de voz a ritmo tranquilo); el resto son pausas para que se vean las pantallas.

---

## Antes de grabar

- **Cuentas:** `user-family@aroundk8s.com` (familia, administrador) y `user-caregiver@aroundk8s.com` (cuidadora).
  Contraseña: la de `SEED_PASSWORD`.
- **Fotos reales:** suba 3 o 4 fotos de la familia con su pie ("Sofi, tu nieta") en Familia › Fotos de la familia.
- **Echo:** grabe el recordatorio real de Alexa ("Mamá, tómate las medicinas") a la hora en que suena.
- **Tableta:** abra Modo Zulemom en una tableta o en una ventana vertical. Para que salga la pregunta de la pastilla,
  la medicina debe tener una hora cercana a la de la grabación (Medicinas › editar horario).
- **Celular:** ventana de 390 px de ancho para la vista de la cuidadora.
- **Correo:** tenga abierto el correo del reporte diario (o la vista previa en Configuración › Avisos de la familia ›
  Notificaciones enviadas) y un SMS de alerta, si ya tiene números verificados.
- Grabe la voz aparte, con calma. Los cortes de pantalla van al ritmo de la voz.

---

# Versión en español

### 1. El golpe · 0:00 – 0:15

**PANTALLA:** negro. Aparece una foto real de su mamá (o sus manos). Luego, el logo.

**VOZ:**
> Mi mamá tiene 86 años. Por el glaucoma, casi no ve. Tiene diabetes. Ya no se levanta de la cama.
> Y la cuidamos entre varios, [desde tres casas distintas].

### 2. El problema · 0:15 – 0:35

**PANTALLA:** primero, su Echo junto a la cama; se oye el recordatorio de Alexa: "Mamá, tómate las medicinas". Luego,
el grupo de WhatsApp de la familia con mensajes reales (o una recreación), apareciendo uno tras otro: "¿Ya se las tomó?",
"¿Saben si comió algo?", "¿Quién la cambió de postura?", "Hace rato que fui a verla le di Glucerna, pero vi que no
había desayunado".

**VOZ:**
> Alexa le recuerda sus medicinas todos los días. Pero un recordatorio no sabe si se las tomó.
> Durante años, todo pasó por WhatsApp… y las respuestas llegaban tarde.
> Cuando cuidas a alguien que amas, lo que más duele es no saber.

### 3. Su tableta · 0:35 – 1:05

**PANTALLA:** Modo Zulemom en la tableta. Sale la pregunta en letra gigante: "¿Ya se tomó su pastilla del azúcar?".
Se toca **"Sí, ya me la tomé"**. Luego se toca **URGENCIA**, se ve la cuenta regresiva de 5 segundos y se cancela.

**VOZ:**
> Esta es su tableta. Letras enormes. Botones gigantes. Nada más.
> A la hora de cada medicina, le pregunta en voz alta… y ella contesta.
> Y si algo pasa, un solo botón: URGENCIA. Cinco segundos para arrepentirse, y la familia recibe un SMS.

### 4. Las fotos · 1:05 – 1:25 (el momento del video)

**PANTALLA:** se deja la tableta quieta. Aparecen las fotos de la familia a pantalla completa, con la hora, el día y el
pie: "Sofi, tu nieta". Pasan dos fotos. Un toque las quita.

**VOZ:**
> Cuando nadie la usa, la tableta se llena de familia.
> Sus nietas, sus hijos, la hora y el día, para que nunca se sienta perdida.
> Cada quien sube sus fotos desde su celular. Y nunca tapan una pastilla, una llamada ni el botón de urgencia.

### 5. La cuidadora · 1:25 – 1:45

**PANTALLA:** celular con la cuenta de la cuidadora. En "Hoy", registra con dos toques: cambio de postura, comida y
presión. Se ve el aviso en rojo de "sin cambio de postura hace 3 h".

**VOZ:**
> La cuidadora anota en segundos: tomas, presión, comidas, cambios de postura.
> Y si se pasan tres horas sin moverla, la app lo marca en rojo. Las llagas se previenen a tiempo.

### 6. La familia · 1:45 – 2:10

**PANTALLA:** escritorio con la cuenta de familia. El tablero "Hoy" con "Ahora toca". Luego Análisis con las gráficas
de presión y sueño. Por último, el correo del reporte de las 8 de la noche.

**VOZ:**
> Y la familia, esté donde esté, ve el día completo.
> Cada noche, a las ocho, llega un resumen escrito con Amazon Bedrock.
> Y el análisis muestra tendencias de presión, sueño y comidas. Orienta, no diagnostica: eso le toca al médico.

### 7. Responsable · 2:10 – 2:25

**PANTALLA:** Configuración (el tablero de secciones) y luego Equipo e invitaciones con "Invitar por correo".

**VOZ:**
> Solo el círculo de cuidado ve los datos. Un administrador invita a cada persona.
> Las fotos pierden su ubicación antes de subirse. Y funciona en español e inglés.

### 8. Cómo se hizo · 2:25 – 2:40

**PANTALLA:** el diagrama de `docs/ARCHITECTURE.md` y un vistazo a Kiro con el skill de Amplify activo.

**VOZ:**
> Está hecha con AWS Amplify Gen 2 y Kiro, con el skill de Amplify del Agent Toolkit:
> Cognito, AppSync, Lambda, S3, Bedrock, Polly y SES… y cuesta casi nada al mes.

### 9. Cierre · 2:40 – 2:50

**PANTALLA:** de nuevo la tableta con una foto de la familia. Fundido al logo y al lema.

**VOZ:**
> Zulemom Care.
> Cuidar juntos a quien nos cuidó.

**TEXTO EN PANTALLA:** Zulemom Care · Cuidar juntos a quien nos cuidó. · #social-good

---

# English version

### 1. The hook · 0:00 – 0:15

**SCREEN:** black. A real photo of your mom (or her hands) fades in. Then the logo.

**VOICE:**
> My mom is 86. Glaucoma has taken most of her sight. She has diabetes. She no longer gets out of bed.
> And several of us take care of her, [from three different homes].

### 2. The problem · 0:15 – 0:35

**SCREEN:** first, her Echo by the bed; Alexa's reminder plays: "Mamá, tómate las medicinas" (subtitle: "Mom, take your
medicine"). Then the family WhatsApp group with real messages (or a recreation), appearing one by one: "Did she take
them?", "Does anyone know if she ate anything?", "Who turned her?", "I stopped by a while ago and gave her a Glucerna,
but I saw she hadn't had breakfast".

**VOICE:**
> Alexa reminds her to take her medicine every day. But a reminder doesn't know whether she took it.
> For years, it all went through WhatsApp… and the answers came late.
> When you care for someone you love, not knowing is what hurts most.

### 3. Her tablet · 0:35 – 1:05

**SCREEN:** Zulemom mode on the tablet. The question appears in giant letters: "Did you take your sugar pill?".
Tap **"Yes, I took it"**. Then tap **URGENCY**: the 5-second countdown shows, and it is cancelled.

**VOICE:**
> This is her tablet. Huge letters. Giant buttons. Nothing else.
> At each medication time, it asks her out loud… and she answers.
> And if something happens, one button: URGENCY. Five seconds to cancel, then the family gets a text.

### 4. The photos · 1:05 – 1:25 (the moment of the video)

**SCREEN:** leave the tablet alone. Family photos fill the screen, with the time, the day and the caption:
"Sofi, your granddaughter". Two photos go by. One tap dismisses them.

**VOICE:**
> When nobody is using it, the tablet fills with family.
> Her granddaughters, her children, the time and the day, so she never feels lost.
> Everyone uploads photos from their phone. And they never cover a pill, a call or the urgency button.

### 5. The caregiver · 1:25 – 1:45

**SCREEN:** phone with the caregiver account. In "Today", two taps to log repositioning, a meal and blood pressure.
The red warning "not repositioned for 3 h" shows.

**VOICE:**
> The caregiver logs in seconds: doses, blood pressure, meals, repositioning.
> And if three hours go by without turning her, the app flags it in red. Bedsores are prevented in time.

### 6. The family · 1:45 – 2:10

**SCREEN:** desktop with the family account. The "Today" dashboard with "Up next". Then Insights with the blood
pressure and sleep charts. Last, the 8 p.m. report email.

**VOICE:**
> And the family, wherever they are, sees the whole day.
> Every night at eight, a written summary arrives, drafted with Amazon Bedrock.
> Insights show trends in blood pressure, sleep and meals. It guides; it does not diagnose. That's the doctor's job.

### 7. Responsible · 2:10 – 2:25

**SCREEN:** Settings (the section dashboard), then Team and invitations with "Invite by email".

**VOICE:**
> Only the care circle sees the data. One admin invites each person.
> Photos lose their location before upload. And it works in Spanish and English.

### 8. How it was built · 2:25 – 2:40

**SCREEN:** the diagram in `docs/ARCHITECTURE.md` and a glimpse of Kiro with the Amplify skill active.

**VOICE:**
> It's built with AWS Amplify Gen 2 and Kiro, using the Amplify skill from the Agent Toolkit:
> Cognito, AppSync, Lambda, S3, Bedrock, Polly and SES… and it costs almost nothing a month.

### 9. Close · 2:40 – 2:50

**SCREEN:** back to the tablet with a family photo. Fade to the logo and the tagline.

**VOICE:**
> Zulemom Care.
> Caring together for those who cared for us.

**ON-SCREEN TEXT:** Zulemom Care · Caring together for those who cared for us. · #social-good
