# Pendientes

Lista viva de lo que falta, por prioridad. Al terminar algo, se borra de aquí y se menciona en el PR.

## Producto

- **Administrador: la insignia** en el equipo de cuidado. El servidor ya impone sus permisos sobre la persona, el equipo,
  las medicinas, los avisos y el círculo (ver ARCHITECTURE.md).
- **Tú o usted: la skill sin vincular** ("Primero hay que vincularme con una persona…") habla siempre de tú, porque todavía no hay persona a quien mirar. Si un día se ofrece a otras familias, podría preguntarse al vincular.
- **Formulario de contacto en /ayuda** para quien tiene sesión. Hoy /ayuda solo tiene un enlace de correo a `mercadoalex@gmail.com` (constante `SUPPORT_EMAIL` en `src/pages/Ayuda.tsx`). Diseño acordado: una Lambda manda el mensaje por SES (remitente `SES_SENDER_EMAIL`, ya en producción y con el destino verificado) con el correo de quien escribe en "Responder a"; solo con sesión iniciada; límite de largo y de envíos por minuto. Para el público general se queda el enlace de correo hasta que haya dominio propio.
- **Foto real del Echo Dot:** reemplazar `public/echo-dot.svg` (marcador) en `/ayuda` y en ambos README cuando llegue la foto.
- **Aviso de privacidad** con las solicitudes de acceso, rectificación, cancelación y oposición (ARCO) si se ofrece como servicio.
- **Historial de cambios: ampliarlo** a las fotos de medicinas, los contactos del teléfono, la tele, las noticias y las
  invitaciones (hoy cubre medicinas, datos de la persona y equipo; ver ARCHITECTURE.md).

- **Otros aparatos** (otro altavoz, otra tableta, aparato propio): ver [DESACOPLAMIENTO.md](DESACOPLAMIENTO.md). Incluye una pantalla "Probar la tableta" y el modo quiosco.

## Para el hackathon (fecha límite: 15 de enero de 2027)

- **Al terminar el concurso:** cambiar la contraseña de `family-test@` y `caregiver-test@` en Cognito y en `REVIEWER_PASSWORD` (`src/lib/reviewer.ts`), o borrar las dos cuentas. Ver [EVALUACION.md](EVALUACION.md).
- **Cuentas de evaluación:** crearlas en la app real (invitarlas desde Equipo y fijar la contraseña; pasos en EVALUACION.md), y reiniciar los datos de ejemplo antes del 16 de enero.
- **Mensaje claro de permisos:** que un familiar sin permisos de administrador vea Configuración con "Solo la administradora puede cambiar esto", y que los rechazos del servidor salgan como un mensaje amable.
- **Límite de concurrencia** en las funciones públicas o de costo (`speak`, `voice-brain`, `memorial-public`) y una alerta en AWS Budgets (por ejemplo USD 10 al mes). Reservar concurrencia falla si la cuenta tiene poco límite (hay que mirar la cuota de Lambda antes).
- **Regla de formularios** (`.kiro/steering/formularios.md`): ya la cumplen Equipo, Medicinas, Datos de la persona, Registrar a una persona y Mi cuenta (nombre). Faltan: Noticias de la familia, Contactos del teléfono, Tele, Respaldo (agencias), Estante de libros y buscador de libros gratis, Fotos y voces, Presión y peso, registro rápido y cuidados de Hoy, y el código de la tableta. Para cada uno: validación previa con módulo compartido y pruebas, modal, y progreso y resultado al guardar.
- **Landing:** ya sigue el idioma del navegador y tiene el botón ES/EN; completar `VIDEO_URL` y `ARTICLE_URL` en `src/pages/Landing.tsx` al publicar.

- Costo real en el README y el artículo (comando de Cost Explorer en el README).
- Grabar el video (guion en docs/VIDEO_GUION.md) y publicar el artículo (docs/ARTICULO.md) con `#social-good`.
- Capturas para `docs/AGENT_TOOLKIT_PROOF.md`.
- Inglés en lo que falta: las pantallas de **Reporte**, **Ficha** y **Pastillero** (las que se imprimen) y los textos que arma
  el servidor para el reporte médico y el correo diario, que van en español porque llegan a la casa.

## Operación

- **Seguridad, después del hackathon** (de la revisión con el skill de Amplify, ver docs/AGENT_TOOLKIT_PROOF.md): valorar
  MFA opcional, una política de contraseñas más larga y cifrado KMS propio en los logs.

- **Dominio `zulemom.care` (registrado el 20 de diciembre de 2026, en Route 53). Conectarlo DESPUÉS del hackathon** (cambia
  lo que hoy funciona: invitaciones, enlaces "Ya voy" y del memorial, correos). Pasos:
  1. Route 53: confirmar renovación automática y privacidad del WHOIS.
  2. Amplify › Hosting › Custom domains: agregar `zulemom.care` (y `www`); Amplify crea el certificado y los registros DNS.
  3. SES: verificar el dominio (DKIM), poner `SES_SENDER_EMAIL` en una dirección como `avisos@zulemom.care` y agregar SPF y
     DMARC en Route 53. Hoy los correos salen de `zulemom@aroundk8s.com`, un dominio de otro proyecto.
  4. Variables de Amplify: `APP_URL=https://zulemom.care` y `SES_SENDER_EMAIL`; volver a desplegar. Con eso la Function URL
     de "Ya voy", la de la tableta y la del memorial permiten la nueva dirección (CORS sale de `APP_URL`, ver backend.ts).
  5. Dejar un redireccionamiento desde `https://main.d146fhslf32hq0.amplifyapp.com` y actualizar enlaces: README, artículo,
     landing (`/AmplifyYourIdeas`), la página de ayuda y el correo de soporte; también el Echo/skill si usa el dominio.
  6. Correo de soporte con el dominio (`ayuda@zulemom.care`) cuando haya formulario de contacto; cambiar `SUPPORT_EMAIL`.
  Decidir después: si también se registra `zulemom.com`.

- `APP_URL` en las variables de entorno de Amplify y volver a desplegar.
- Auditoría de etiquetas: `python3 scripts/aws_tag_audit.py --app-id d146fhslf32hq0 --apply --ses-identity aroundk8s.com`.
- SMS reales: Sender ID `ZULEMOM` (creado), `SMS_ORIGINATION_IDENTITY` puesto, números de Alejandro y Rosa verificados; faltan el de Gaby y salir del sandbox de SMS (caso de soporte 179762653600144).
