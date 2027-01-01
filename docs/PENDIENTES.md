# Pendientes

Lista viva de lo que falta, por prioridad. Al terminar algo, se borra de aquí y se menciona en el PR.

## Correo propio (hecho el 23 de dic de 2026)

- Envío desde `avisos@zulemom.care` (SES, SPF/DKIM/DMARC en PASS) y recepción de `ayuda@zulemom.care` con reenvío a Gmail
  (`infra/email/`, stack `zulemom-care-correo`). Ver `docs/CORREO.md`. Las cuentas de revisión ya son `@zulemom.care`.
- **Queda:** la cuenta administradora semilla `user-family@aroundk8s.com` (y `user-caregiver@…`, `SEED_DOMAIN` en
  `scripts/seed-accounts.ts`) sigue con ese dominio. Cambiarla exige re-sembrar el círculo o cambiar el correo en Cognito y en
  `CareMember`. Después, borrar la zona y la identidad de SES de `aroundk8s.com` solo si ningún otro proyecto las usa.
- Subir DMARC de `p=none` a `p=quarantine` tras unas semanas sin fallos.

## Operación y administración (para después del concurso)
- **Segundo administrador por círculo.** Hoy hay uno solo (`adminIdentity`). Nombrar a otra persona de la familia para que el círculo no dependa de una cuenta. La regla "un círculo no puede quedar sin administrador" ya se cumple (hay que ceder el papel antes de salir).
- **Script de operador** para círculos huérfanos y borrados pedidos por una familia cuyo administrador no puede entrar: hoy es un procedimiento manual (`docs/OPERACION.md`). Debería traer `--dry-run` por defecto (resumen de lo que borraría), exigir el id y una frase de confirmación, descargar un respaldo antes y reusar `deleteCircleAndData`, no otro camino de borrado.
- **Sin superadministrador dentro de la app, a propósito:** una cuenta que vea los datos de salud de todas las familias rompe la promesa de privacidad y es el punto más riesgoso si se la roban.

## IA abierta en GPU (después del concurso; no antes del 15 de enero)
Borrador completo en [PLAN_GPU_ZULEMOM.md](PLAN_GPU_ZULEMOM.md). Primero el hackathon; esto es un camino por explorar para el programa de AMD y para un futuro SaaS.

**Recorte recomendado de 3 a 4 días** (no las 3 semanas del plan):
1. Rama `feature/gpu-brain` y variable `BRAIN_PROVIDER` (`rules` por defecto; `bedrock`; `openai-compatible` para vLLM). El modelo se consulta solo cuando las reglas devuelven `SMALL_TALK`, como ya indican los `TODO(Bedrock)` de `voice-brain/classify.ts` y `logic.ts`.
2. **Seguridad:** tiempo límite de 2 s y regreso automático a las reglas si el servidor no responde; la salida del modelo debe ser JSON validado contra `INTENTS` (si no, se descarta); `ALARM` sigue antes de todo y el modelo nunca crea, apaga ni cambia alertas.
3. **Conjunto de 100 frases** con su intención esperada, sacado de las pruebas actuales. Medir reglas, Nova y el modelo abierto sobre las mismas frases.
4. Una corrida en AMD (AMD Developer Cloud, MI300X) y otra en NVIDIA (L4), solo con **datos sintéticos**, para la tabla de comparación.
5. Si queda tiempo: resumen de turno.

**Verificado contra el código (23 dic 2026):**
- La tableta usa el reconocimiento de voz del navegador (`src/lib/voice.ts`, es-MX): el audio lo procesa Google o Apple. Solo el *texto* del cerebro se quedaría en infraestructura propia, y aun así viajaría del Lambda a la nube de la GPU: usar datos sintéticos.
- `alexa-handler` corta a 8 s y Alexa ya resuelve la intención (`intentHint`); las frases libres solo llegan al cerebro por el camino de respaldo.
- Ya existen: reporte a la familia con Nova Lite (`daily-report`), receta a datos (`parse-prescription`) y avisos de cambios por reglas (Análisis). Lo nuevo sería el cerebro con frases libres, el resumen y la entrega de turno.
- El modelo de datos es un círculo por familia: un panel de institución con turnos y varios residentes es un trabajo de producto aparte.
- **AMD en AWS:** solo hay G4ad (Radeon Pro V520, pensada para gráficos); la guía de ROCm para servir modelos cubre solo GPU Instinct. Para la mitad AMD hace falta AMD Developer Cloud; en AWS se puede comparar con Bedrock (modelos abiertos) y GPU NVIDIA (G5/G6).
- **Voz de salida:** no cambiar Polly en esta fase (riesgo de calidad para una persona con poca vista).

**Whisper con voces mayores (investigación):** no hay datos para español de México con una persona de 86 años. Prueba sencilla: con su consentimiento, grabar 30 a 50 frases reales de su rutina desde la tableta, transcribirlas a mano, medir error de palabras e intención correcta contra la voz del navegador, y borrar el audio al terminar. Cuidar que las pausas largas no corten la frase.

## Audiolibro de Audible por la tableta
Ver [AUDIOLIBRO_ECHO.md](AUDIOLIBRO_ECHO.md). Construido en el PR "audiolibro-tableta" (libro actual, botones en la tableta, orden hablada, escucha de 10 s y pantalla encendida). **Falta, en AWS real y con la tableta de ella:** probar el volumen y la distancia, calibrar el umbral de `roomSound.ts`, desactivar las compras por voz del Echo, y decidir qué hacer con las frases "Alexa, …" que la tableta ya dice en otras respuestas. **Después:** la retroalimentación estilo "si a los 10 segundos te sales" (diseño en el mismo documento).

## Pulido pendiente (detectado el 31 de dic de 2026)
- **Memorial y baja de la última persona (resuelto el 31 de dic de 2026).** Antes la baja exigía que el círculo tuviera más de una persona, así que una familia con una sola no podía crear el memorial. Ahora se puede dar de baja a la última persona: el círculo conserva el equipo, el historial y los memoriales, Familia muestra los memoriales aunque no haya personas, y Configuración permite registrar a otra persona en el *mismo* círculo (o eliminar la cuenta). Falta probarlo en AWS real.
- **Portadas reales de los libros.** Hoy cada libro tiene una portada de iniciales (`BookCover`). La portada real no se puede tomar de Audible (sin API; copiar o enlazar sus imágenes no está permitido). Camino: que la familia suba su propia imagen (como las fotos: `media-url`, S3 y URL firmada) y se muestre en lugar de las iniciales.
- **Logotipos de Audible y Fire TV.** No se agregaron: son marcas de terceros con guías de uso. Si se quieren, hay que tomarlos de los recursos de marca oficiales y agregar el aviso de que pertenecen a sus dueños. Mientras tanto se usan íconos propios (audífonos, tele).
- **Foto real del Echo Dot (hecho el 1 de ene de 2027).** `public/echo-dot.png` (480 px, 176 KB) en Ayuda y en ambos README; el `.svg` se queda como respaldo de Ayuda.

## Exportar en formato abierto FHIR R4 (después del 15 de enero)
Primer paso hacia integraciones con médicos, residencias y hospitales (conversación del 1 de enero de 2027). **No se ha construido nada.**
- **Qué:** un botón "Descargar para el médico (FHIR)" que genera un solo archivo JSON (`Bundle` de FHIR R4) que la familia entrega al médico o a la residencia. No se conecta a ningún sistema: no hace falta contrato.
- **Recursos:** la persona → `Patient`; medicinas y horarios → `MedicationStatement`; cada toma (tomó / no quiso) → `MedicationAdministration`; presión, glucosa, peso → `Observation` con códigos LOINC (presión 85354-9, sistólica 8480-6, diastólica 8462-4; confirmar el de glucosa y peso en loinc.org); alertas importantes → `Flag`.
- **Por qué R4:** es la versión más usada (R5 existe desde 2023). En México la adopción es desigual: investigarlo con un cliente real.
- **Antes de empezar:** revisión legal (datos de salud; LFPDPPP y NOM-024-SSA3 citadas de memoria, sin verificar) y validar el archivo con un validador FHIR oficial.
- **Después, en orden y solo si alguien lo pide:** reporte médico también en FHIR; acceso de solo lectura para un profesional invitado (enlace con vencimiento y consentimiento); API y webhooks para una residencia piloto con acuerdo firmado; conexión directa a expedientes hospitalarios (al final). Para residencias (B2B) primero preguntar a 2 o 3 qué les falta.
- **Esfuerzo estimado:** unos días para la exportación, con pruebas.

## Modo oscuro (después del 15 de enero)
Conversación del 1 de enero de 2027. **No se ha construido nada.**
- **Para la familia y la cuidadora**, no como botón en la tableta de la persona: ahí importa más el contraste alto y la letra grande; de noche conviene atenuar la pantalla en su horario de sueño (confirmar primero con ella si le molesta).
- **Pasos:** 1) seguir el ajuste del sistema (`prefers-color-scheme`); 2) pasar los colores fijos a variables (hoy 42 variables y unos 220 colores directos en `design.css` e `index.css`, más ~19 en componentes) y definir una paleta oscura con contraste WCAG AA (las alertas rojo/ámbar/verde deben seguir llevando texto, no solo color); 3) selector Automático / Claro / Oscuro en Mi cuenta.
- **Riesgo:** regresiones visuales en muchas pantallas; por eso no antes del video.

## Jardín de recuerdos (idea nueva; después del 15 de enero)
Un lugar para las historias de la vida de la persona que se cuida (su boda, un viaje, el pueblo donde creció), con texto, fotos, audio y video, para contárselas y ayudarla a recordar. No es el memorial ni las noticias. Diseño y límites honestos (la evidencia de la terapia de reminiscencia es modesta) en [JARDIN_DE_RECUERDOS.md](JARDIN_DE_RECUERDOS.md).

## Producto

- **Administrador: la insignia** en el equipo de cuidado. El servidor ya impone sus permisos sobre la persona, el equipo,
  las medicinas, los avisos y el círculo (ver ARCHITECTURE.md).
- **Tú o usted: la skill sin vincular** ("Primero hay que vincularme con una persona…") habla siempre de tú, porque todavía no hay persona a quien mirar. Si un día se ofrece a otras familias, podría preguntarse al vincular.
- **Formulario de contacto en /ayuda** para quien tiene sesión. Hoy /ayuda solo tiene un enlace de correo a `ayuda@zulemom.care` (constante `SUPPORT_EMAIL` en `src/pages/Ayuda.tsx`). Diseño acordado: una Lambda manda el mensaje por SES (remitente `SES_SENDER_EMAIL`, ya en producción y con el destino verificado) con el correo de quien escribe en "Responder a"; solo con sesión iniciada; límite de largo y de envíos por minuto. Para el público general se queda el enlace de correo hasta que haya dominio propio.
- **Voz en inglés (sin fecha, sin compromiso):** hoy la voz es solo en español de México (la skill está publicada solo en `es-MX`, el cerebro de voz entiende y contesta en español y la tableta usa la voz "Mia" de Polly). Si se agrega: publicar la skill también en `en-US` con su modelo de frases, traducir el reconocimiento de frases (`voice-brain/classify`) y las respuestas, elegir una voz de Polly en inglés, probar en un Echo en inglés y cuidar el costo de la caché de voz (otro idioma, otras frases). La landing y el README ya aclaran que la voz es solo en español.
- **Aviso de privacidad:** hay una versión preliminar en `/privacidad` (ver [AVISO_DE_PRIVACIDAD.md](AVISO_DE_PRIVACIDAD.md)). Faltan la revisión legal, el nombre legal y el domicilio del responsable, y una casilla de consentimiento al registrar a una persona.
- **Historial de cambios: ampliarlo** a las fotos de medicinas, los contactos del teléfono, las agencias de respaldo, la tele, las noticias, la cobertura y las
  invitaciones (hoy cubre medicinas, datos de la persona y equipo; ver ARCHITECTURE.md).

- **Otros aparatos** (otro altavoz, otra tableta, aparato propio): ver [DESACOPLAMIENTO.md](DESACOPLAMIENTO.md). Incluye una pantalla "Probar la tableta" y el modo quiosco.

## Para el hackathon (fecha límite: 15 de enero de 2027)

- **Probar en AWS real** lo que se mergeó sin verificar allí desde el PR #54: guardar un miembro, una medicina, una noticia, un contacto del teléfono y una agencia; subir una foto de la persona y de la familia; grabar un mensaje con el micrófono (el servidor revisa que sea MP3); dar de baja y crear un memorial; ver que la invitación pasa de «NO verificado» a «Verificado» al primer ingreso; y que `speak` registre "cache hit". Para el inglés: elegir English en Configuración › Avisos, correr el reporte de las 8 p. m. (o repetir un día con `{ "date": "AAAA-MM-DD" }`) y revisar que el correo llegue en inglés y que Bedrock conteste el resumen en inglés. Si falla un despliegue de Amplify, empezar por las mutaciones nuevas y las reglas de `FamilyPhoto` y `FamilyVoice`.

- **Al terminar el concurso:** cambiar la contraseña de `family-test@` y `caregiver-test@` en Cognito y en `REVIEWER_PASSWORD` (`src/lib/reviewer.ts`), o borrar las dos cuentas. Ver [EVALUACION.md](EVALUACION.md).
- **Cuentas de evaluación:** crearlas en la app real (invitarlas desde Equipo y fijar la contraseña; pasos en EVALUACION.md), y reiniciar los datos de ejemplo antes del 16 de enero.
- **Medir la caché de voz:** contar `speak cache hit` y `speak cache miss` en CloudWatch tras unos días de uso real de la tableta, y poner el porcentaje real en el artículo y el README (hoy el 80 % es una suposición).
- **Límite de concurrencia** en las funciones públicas o de costo (`speak`, `voice-brain`, `memorial-public`) y una alerta en AWS Budgets (por ejemplo USD 10 al mes). Reservar concurrencia falla si la cuenta tiene poco límite (hay que mirar la cuota de Lambda antes).
- **Regla de formularios** (`.kiro/steering/formularios.md`): ya la cumplen Equipo, Medicinas, Datos de la persona, Registrar a una persona, Mi cuenta, Noticias, Contactos del teléfono, Respaldo, Librero de libros, Tele y Fotos y voces (modal, validación previa con módulo compartido y pruebas, el servidor repite las reglas, progreso y resultado). Presión y peso, Cobertura, el buscador de libros libres y el código de la tableta validan antes de enviar y avisan progreso y resultado sin modal (captura rápida o buscador). **Falta, con decisión explícita de hacerlo después de probar en AWS real:** llevar al servidor el registro rápido de Hoy (comida, líquidos, ánimo, sueño, baño, señales), postura, pañal, aseo, compañía y las tomas, y las reglas de Presión y peso. Hoy la pantalla guarda directo y crea la alerta; moverlo implica una mutación por cada uno (`saveCareLog`, `saveBedCare`, `saveVitalReading`) que valide, guarde y cree la alerta en el servidor, y quitar el permiso de crear a la cuidadora en `CareLog`, `BedCareEvent` y `VitalReading`. Sin probar en AWS no conviene tocar el flujo diario de la cuidadora antes del concurso.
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

- **Limpiar Bronto (después del hackathon, sin fecha):** Bronto es solo una herramienta de monitoreo; no aporta a la entrega y no debe quitar tiempo. Se decidió dejarlo como está hasta pasado el concurso, y si termina la prueba (empezó el 21 de dic de 2026, 14 días) simplemente se queda sin enviar. **Qué cuesta dejarlo:** la llave KMS (~1 dólar al mes) y el secreto (centavos); el filtro seguirá intentando enviar y, sin cuenta activa, es de esperar que falle sin afectar a la app (no comprobado). **Cuando se limpie:** primero el filtro de `check-doses`, luego el secreto, al final la llave KMS (pasos en [OBSERVABILIDAD.md](OBSERVABILIDAD.md#limpieza-al-terminar-la-prueba-de-bronto)), y revocar la API key en Bronto. La clave anterior se pegó una vez en un chat: conviene revocarla aunque lo demás se quede.
- **Registros en Bronto (opcional):** conectar con un filtro OTLP de CloudWatch solo los grupos de logs de Zulemom, con una API key nueva guardada en Secrets Manager. Pasos, orden y avisos de privacidad en [OBSERVABILIDAD.md](OBSERVABILIDAD.md). Se probó el envío manual (HTTP 200); falta la conexión continua. No es necesaria para el concurso.

- **Seguridad, después del hackathon** (de la revisión con el skill de Amplify, ver docs/AGENT_TOOLKIT_PROOF.md): valorar
  MFA opcional, una política de contraseñas más larga y cifrado KMS propio en los logs.

- **Dominio `zulemom.care` (registrado el 20 de diciembre de 2026, en Route 53). Se decidió conectarlo ANTES del video** (1 de enero de 2027):
  el CORS de las Function URL ya acepta el dominio propio y la URL de Amplify a la vez (`corsOrigins` en `amplify/app-url.ts`), así que los
  enlaces ya compartidos siguen funcionando.
  **Regla: este proyecto no depende de `aroundk8s.com`.** El correo ya sale y entra por `zulemom.care` (ver arriba). Pasos que quedan:
  1. Route 53: confirmar renovación automática y privacidad del WHOIS. Registrar el dominio crea su zona hospedada
     ($0.50 al mes): esa debe ser la única que se pague.
  2. Amplify › Hosting › Custom domains: agregar `zulemom.care` (y `www`); Amplify crea el certificado y los registros DNS.
  3. (Hecho: SES y remitente, ver `docs/CORREO.md`.)
  4. Variables de Amplify: `APP_URL=https://zulemom.care`; volver a desplegar (CORS de las Function URL
     sale de `APP_URL`, ver backend.ts).
  5. (Hecho en parte: cuentas de revisión, auditoría y comentario de `backend.ts`. Queda la cuenta semilla, arriba.)
  6. (Hecho el 1 de ene de 2027: dominio conectado con certificado administrado de Amplify, `www` redirige a la raíz; README, artículo y guion
     apuntan a `https://zulemom.care`. La URL de Amplify sigue funcionando para los enlaces ya compartidos.) Antes decía: actualizar enlaces: README, artículo,
     landing (`/AmplifyYourIdeas`) y la página de ayuda.
  7. (Hecho: `SUPPORT_EMAIL` es `ayuda@zulemom.care` y el buzón recibe.)
  Decidir después: si también se registra `zulemom.com`.
- **Costos para el artículo, separados** (datos de Cost Explorer, 1 al 23 de dic de 2026; confirmar con el mes cerrado en enero): *únicos*: el logo con Stability AI, $0.16. *Fijos*: el dominio `zulemom.care`, $65.00 más $10.40 de IVA (16 %), un pago anual; la zona hospedada de Route 53, unos $0.50 al mes (aún no aparece). *Por uso*: menos de un dólar en diciembre; Amplify, Lambda, DynamoDB, AppSync, S3, SES, Polly, Cognito y Nova no llegan a medio centavo cada una (capa gratuita o uso mínimo). Hay $0.23 de Claude Sonnet 4.6 en Bedrock de origen no confirmado (la app no lo usa) y $0.03 de EC2 que no son de esta app. Frase del video: "En diciembre, *usarla* costó menos de un dólar" (el dominio se cuenta aparte). Para ver costos por etiqueta hay que activar `project` en Billing › Cost allocation tags (hoy da 0). Antes sigue valiendo: sacar del costo de esta app lo que no es suyo (EC2, RDS, Glue, etc. son de otros proyectos).
  *recurrentes*: **fijos** (dominio al año, una zona hospedada de $0.50 al mes) y **por uso** (Polly, SMS, Bedrock, SES,
  DynamoDB, AppSync, Lambda, S3). Sacar del costo de esta app lo que no es suyo (EC2, RDS, Glue, etc. son de otros proyectos).

- `APP_URL` en las variables de entorno de Amplify y volver a desplegar.
- Auditoría de etiquetas: `python3 scripts/aws_tag_audit.py --app-id d146fhslf32hq0 --apply --ses-identity zulemom.care`.
- SMS reales: Sender ID `ZULEMOM` (creado), `SMS_ORIGINATION_IDENTITY` puesto, números de Alejandro y Rosa verificados; faltan el de Gaby y salir del sandbox de SMS (caso de soporte 179762653600144).

## Memorial: subir una foto nueva al editar (después del 15 de enero)
`editMemorial` ya corrige texto y deja quitar fotos o cambiar la principal. Falta subir una foto nueva: las originales se borran al dar de baja, así que hace falta un flujo de subida a `memorials/<círculo>/` con validación de clave en `media-url`.
