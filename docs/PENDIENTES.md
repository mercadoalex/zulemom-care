# Pendientes

Lista viva de lo que falta, por prioridad. Al terminar algo, se borra de aquí y se menciona en el PR.

## URGENTE antes de la entrega (15 ene 2027)

- **Habilitar el correo de `zulemom.care` y dejar de usar `aroundk8s.com`.** /ayuda ya muestra `ayuda@zulemom.care`, así que
  hasta que exista el buzón, los mensajes a esa dirección rebotan. Pasos:
  1. Crear la identidad de SES para `zulemom.care` (Easy DKIM) y poner en la zona de Route 53 los CNAME de DKIM, el SPF
     (TXT) y un DMARC (TXT `_dmarc`). Esperar a que quede "Verificada".
  2. Cambiar `SES_SENDER_EMAIL` a un remitente del dominio (p. ej. `avisos@zulemom.care`) en daily-report, invite-member y
     alert-notifier, y el remitente de Cognito si aplica. Dejar de usar `zulemom@aroundk8s.com`.
  3. Recibir correo en `ayuda@zulemom.care`: registros MX hacia un servicio que reenvíe a un buzón real (o SES de entrada
     con una regla que reenvíe). Probar enviando un correo de fuera.
  4. Las cuentas de revisión `family-test@aroundk8s.com` y `caregiver-test@aroundk8s.com` son solo nombres de usuario, pero
     mantienen la dependencia: recrearlas como `@zulemom.care` y actualizar `src/lib/reviewer.ts`, `docs/EVALUACION.md`, la
     landing, el README y `scripts/aws_tag_audit.py`.
  5. El paso de conectar el dominio a Amplify (arriba) puede esperar hasta después del concurso; el correo no.

## Producto

- **Administrador: la insignia** en el equipo de cuidado. El servidor ya impone sus permisos sobre la persona, el equipo,
  las medicinas, los avisos y el círculo (ver ARCHITECTURE.md).
- **Tú o usted: la skill sin vincular** ("Primero hay que vincularme con una persona…") habla siempre de tú, porque todavía no hay persona a quien mirar. Si un día se ofrece a otras familias, podría preguntarse al vincular.
- **Formulario de contacto en /ayuda** para quien tiene sesión. Hoy /ayuda solo tiene un enlace de correo a `ayuda@zulemom.care` (constante `SUPPORT_EMAIL` en `src/pages/Ayuda.tsx`). Diseño acordado: una Lambda manda el mensaje por SES (remitente `SES_SENDER_EMAIL`, ya en producción y con el destino verificado) con el correo de quien escribe en "Responder a"; solo con sesión iniciada; límite de largo y de envíos por minuto. Para el público general se queda el enlace de correo hasta que haya dominio propio.
- **Voz en inglés (sin fecha, sin compromiso):** hoy la voz es solo en español de México (la skill está publicada solo en `es-MX`, el cerebro de voz entiende y contesta en español y la tableta usa la voz "Mia" de Polly). Si se agrega: publicar la skill también en `en-US` con su modelo de frases, traducir el reconocimiento de frases (`voice-brain/classify`) y las respuestas, elegir una voz de Polly en inglés, probar en un Echo en inglés y cuidar el costo de la caché de voz (otro idioma, otras frases). La landing y el README ya aclaran que la voz es solo en español.
- **Foto real del Echo Dot:** reemplazar `public/echo-dot.svg` (marcador) en `/ayuda` y en ambos README cuando llegue la foto.
- **Aviso de privacidad** con las solicitudes de acceso, rectificación, cancelación y oposición (ARCO) si se ofrece como servicio.
- **Historial de cambios: ampliarlo** a las fotos de medicinas, los contactos del teléfono, las agencias de respaldo, la tele, las noticias, la cobertura y las
  invitaciones (hoy cubre medicinas, datos de la persona y equipo; ver ARCHITECTURE.md).

- **Otros aparatos** (otro altavoz, otra tableta, aparato propio): ver [DESACOPLAMIENTO.md](DESACOPLAMIENTO.md). Incluye una pantalla "Probar la tableta" y el modo quiosco.

## Para el hackathon (fecha límite: 15 de enero de 2027)

- **Probar en AWS real** lo que se mergeó sin verificar allí desde el PR #54: guardar un miembro, una medicina, una noticia, un contacto del teléfono y una agencia; subir una foto de la persona y de la familia; grabar un mensaje con el micrófono (el servidor revisa que sea MP3); dar de baja y crear un memorial; ver que la invitación pasa de «NO verificado» a «Verificado» al primer ingreso; y que `speak` registre "cache hit". Para el inglés: elegir English en Configuración › Avisos, correr el reporte de las 8 p. m. (o repetir un día con `{ "date": "AAAA-MM-DD" }`) y revisar que el correo llegue en inglés y que Bedrock conteste el resumen en inglés. Si falla un despliegue de Amplify, empezar por las mutaciones nuevas y las reglas de `FamilyPhoto` y `FamilyVoice`.

- **Al terminar el concurso:** cambiar la contraseña de `family-test@` y `caregiver-test@` en Cognito y en `REVIEWER_PASSWORD` (`src/lib/reviewer.ts`), o borrar las dos cuentas. Ver [EVALUACION.md](EVALUACION.md).
- **Cuentas de evaluación:** crearlas en la app real (invitarlas desde Equipo y fijar la contraseña; pasos en EVALUACION.md), y reiniciar los datos de ejemplo antes del 16 de enero.
- **Medir la caché de voz:** contar `speak cache hit` y `speak cache miss` en CloudWatch tras unos días de uso real de la tableta, y poner el porcentaje real en el artículo y el README (hoy el 80 % es una suposición).
- **Límite de concurrencia** en las funciones públicas o de costo (`speak`, `voice-brain`, `memorial-public`) y una alerta en AWS Budgets (por ejemplo USD 10 al mes). Reservar concurrencia falla si la cuenta tiene poco límite (hay que mirar la cuota de Lambda antes).
- **Regla de formularios** (`.kiro/steering/formularios.md`): ya la cumplen Equipo, Medicinas, Datos de la persona, Registrar a una persona, Mi cuenta, Noticias, Contactos del teléfono, Respaldo, Estante de libros, Tele y Fotos y voces (modal, validación previa con módulo compartido y pruebas, el servidor repite las reglas, progreso y resultado). Presión y peso, Cobertura, el buscador de libros libres y el código de la tableta validan antes de enviar y avisan progreso y resultado sin modal (captura rápida o buscador). **Falta, con decisión explícita de hacerlo después de probar en AWS real:** llevar al servidor el registro rápido de Hoy (comida, líquidos, ánimo, sueño, baño, señales), postura, pañal, aseo, compañía y las tomas, y las reglas de Presión y peso. Hoy la pantalla guarda directo y crea la alerta; moverlo implica una mutación por cada uno (`saveCareLog`, `saveBedCare`, `saveVitalReading`) que valide, guarde y cree la alerta en el servidor, y quitar el permiso de crear a la cuidadora en `CareLog`, `BedCareEvent` y `VitalReading`. Sin probar en AWS no conviene tocar el flujo diario de la cuidadora antes del concurso.
- **Landing:** ya sigue el idioma del navegador y tiene el botón ES/EN; completar `VIDEO_URL` y `ARTICLE_URL` en `src/pages/Landing.tsx` al publicar.

- Costo real en el README y el artículo (comando de Cost Explorer en el README).
- Grabar el video (guion en docs/VIDEO_GUION.md) y publicar el artículo (docs/ARTICULO.md) con `#social-good`.
- Capturas para `docs/AGENT_TOOLKIT_PROOF.md`.
- **Voz y SMS en inglés:** las páginas impresas, el reporte médico y el correo diario ya salen en español e inglés. Quedan solo en español la voz (Alexa y la tableta) y los SMS de alerta; ver "Voz en inglés" arriba.

## Operación

- **Agente autónomo: a discutir, para después del concurso.** Hoy la app no tiene agentes de IA: usa dos llamadas sueltas a Bedrock (el resumen del correo diario y la lectura de una receta) y la voz funciona por reglas. Un agente que *actúa* (cambiar una dosis, mandar un SMS, resolver una alerta) **no se recomienda** en una app de salud: la decisión sigue siendo de una persona.
  **Dónde sí tendría sentido, con poco riesgo:** un **asistente de solo lectura para la familia**: "¿cómo durmió mamá esta semana?", "¿se tomó todas las pastillas ayer?". Lee los datos, **no escribe nada** y cita de dónde sacó cada respuesta. Es un agente útil y seguro.
  - **Cómo sería:** un modelo de Bedrock con herramientas de solo lectura (dosis, registros, presión, alertas) sobre las consultas y Lambdas que ya existen, con permisos limitados al círculo de quien pregunta. Caminos en AWS: la capa de IA de Amplify (conversaciones con herramientas), Agents de Bedrock, o el SDK Strands con AgentCore.
  - **Trabajo estimado:** unos días, con pruebas y revisión de privacidad.
  - **A decidir antes de empezar:** qué datos pueden llegar al modelo (hay datos de salud), cuánto puede gastar por pregunta, si cada respuesta cita sus fuentes, y cómo se registra cada llamada.
  - **No antes del 15 de enero:** primero la prueba en AWS real, el video y el artículo. En el artículo se puede mencionar como el siguiente paso, sin prometerlo.

- **Limpiar Bronto al terminar la prueba (recordatorio):** si Bronto no se sigue usando, quitar el filtro de `check-doses` (y de las demás funciones que se hayan conectado), borrar el secreto `bronto/ingestion-api-key`, **programar el borrado de la llave KMS** (cuesta alrededor de 1 dólar al mes mientras exista) y revocar la API key. Pasos y orden en [OBSERVABILIDAD.md](OBSERVABILIDAD.md#limpieza-al-terminar-la-prueba-de-bronto). **La prueba de Bronto empezó el 21 de diciembre de 2026 (14 de 14 días) y termina hacia el 4 o 5 de enero de 2027** (confirmar la fecha exacta en Bronto). Hacer la limpieza **a más tardar el 3 de enero**, antes de la fecha límite del concurso (15 de enero). Si no se limpia, el filtro sigue intentando enviar a Bronto y la llave KMS sigue costando alrededor de 1 dólar al mes.
- **Registros en Bronto (opcional):** conectar con un filtro OTLP de CloudWatch solo los grupos de logs de Zulemom, con una API key nueva guardada en Secrets Manager. Pasos, orden y avisos de privacidad en [OBSERVABILIDAD.md](OBSERVABILIDAD.md). Se probó el envío manual (HTTP 200); falta la conexión continua. No es necesaria para el concurso.

- **Seguridad, después del hackathon** (de la revisión con el skill de Amplify, ver docs/AGENT_TOOLKIT_PROOF.md): valorar
  MFA opcional, una política de contraseñas más larga y cifrado KMS propio en los logs.

- **Dominio `zulemom.care` (registrado el 20 de diciembre de 2026, en Route 53). Conectarlo DESPUÉS del hackathon** (cambia
  lo que hoy funciona: invitaciones, enlaces "Ya voy" y del memorial, correos).
  **Regla: este proyecto no debe depender de `aroundk8s.com`** (es de otro proyecto). Hoy depende solo de forma temporal:
  los correos salen de `zulemom@aroundk8s.com` y las cuentas de prueba usan correos `@aroundk8s.com`. Pasos, en este orden:
  1. Route 53: confirmar renovación automática y privacidad del WHOIS. Registrar el dominio crea su zona hospedada
     ($0.50 al mes): esa debe ser la única que se pague.
  2. Amplify › Hosting › Custom domains: agregar `zulemom.care` (y `www`); Amplify crea el certificado y los registros DNS.
  3. SES: verificar `zulemom.care` (DKIM), poner `SES_SENDER_EMAIL` en `avisos@zulemom.care` y agregar SPF y DMARC. Comprobar
     que Cognito (invitaciones y verificación) y el reporte diario mandan desde la dirección nueva.
  4. Variables de Amplify: `APP_URL=https://zulemom.care` y `SES_SENDER_EMAIL`; volver a desplegar (CORS de las Function URL
     sale de `APP_URL`, ver backend.ts).
  5. **Solo después**, quitar `aroundk8s.com` de este proyecto: cambiar `SEED_DOMAIN` y las cuentas de prueba de
     `src/lib/reviewer.ts` y `docs/EVALUACION.md` a `@zulemom.care`, el `--ses-identity` de `scripts/aws_tag_audit.py`, y el
     comentario TEMPORAL de `amplify/backend.ts`. Si ninguna otra cosa usa `aroundk8s.com`, borrar su zona hospedada de
     Route 53 para no pagar dos (antes revisar que no tenga registros que algo todavía necesite, y que la identidad de SES
     de `aroundk8s.com` ya no se use: sus registros DKIM viven en esa zona).
  6. Dejar un redireccionamiento desde `https://main.d146fhslf32hq0.amplifyapp.com` y actualizar enlaces: README, artículo,
     landing (`/AmplifyYourIdeas`) y la página de ayuda.
  7. (Hecho en /ayuda: `SUPPORT_EMAIL` ya es `ayuda@zulemom.care`; falta que el buzón exista, ver URGENTE.)
  Decidir después: si también se registra `zulemom.com`.
- **Costos para el artículo, separados:** *únicos* (el logo con Stability AI, $0.16, y el trabajo de desarrollo no se cuenta) y
  *recurrentes*: **fijos** (dominio al año, una zona hospedada de $0.50 al mes) y **por uso** (Polly, SMS, Bedrock, SES,
  DynamoDB, AppSync, Lambda, S3). Sacar del costo de esta app lo que no es suyo (EC2, RDS, Glue, etc. son de otros proyectos).

- `APP_URL` en las variables de entorno de Amplify y volver a desplegar.
- Auditoría de etiquetas: `python3 scripts/aws_tag_audit.py --app-id d146fhslf32hq0 --apply --ses-identity aroundk8s.com`.
- SMS reales: Sender ID `ZULEMOM` (creado), `SMS_ORIGINATION_IDENTITY` puesto, números de Alejandro y Rosa verificados; faltan el de Gaby y salir del sandbox de SMS (caso de soporte 179762653600144).
