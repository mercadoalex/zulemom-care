# Pendientes

Lista viva de lo que falta, por prioridad. Al terminar algo, se borra de aquí y se menciona en el PR.

## Producto

- **Reporte en PDF.** Poder bajar el reporte del día (y el de un periodo, para la consulta médica) en PDF desde la app: los mismos datos del correo diario (`shared/report.ts`, `shared/report-email.ts`) y del análisis (`/analisis`), con gráficas.
- **Fotos como salvapantallas en el modo Zulemom.** Cuando la tableta no se usa por un rato, mostrar fotos de la familia (nietas, el abuelo...) en pantalla completa, una tras otra, con el nombre de quién es en letra grande. Un toque o clic las quita y vuelve a la pantalla normal; nunca deben tapar una pregunta de pastilla, una llamada ni el botón de URGENCIA. Todos los miembros de la familia pueden subir fotos desde la app (almacenamiento en S3, como las voces; un modelo de datos para las fotos con quién la subió y un pie de foto), y la familia puede quitarlas.
- **Administrador del círculo (decidido el 11-dic-2026).** Uno solo: quien registró a la persona. Lo distingue la app
  (insignia) y lo hacen cumplir las reglas de AppSync, no solo la UI. Solo el administrador agrega o quita miembros,
  cambia roles, borra el círculo o a una persona y exporta todos los datos. Nadie puede quitarlo; puede ceder el papel.
  El resto de la familia hace todo lo del día a día.
- **Fotos: cada quien borra las suyas; el administrador, cualquiera** (decidido el 11-dic-2026).
- **Historial de cambios** en lugar de proteger lo que edita el administrador (decidido el 11-dic-2026): "Gaby cambió la
  dosis de Losartán, 9:15". Quién, qué, cuándo; visible para la familia.
- **Invitar a la cuidadora y a la familia.** El botón "Invitar por correo" del equipo de cuidado es un stub (`inviteCareMember`): crear el usuario en Cognito, agregarlo a su grupo y a las listas de miembros del círculo y de los registros existentes.
- **Inicio de sesión con los colores de la marca.** El formulario de Amplify usa su verde azulado por defecto; cambiarlo al azul marino y crema.

## Para el hackathon (fecha límite: 15 de enero de 2027)

- README con la URL pública, cuentas de prueba, región (us-east-1), cómo se desplegó y costo real.
- Guion del video (menos de 3 minutos) y borrador del artículo (más de 500 palabras).
- Capturas para `docs/AGENT_TOOLKIT_PROOF.md` y etiqueta `#social-good` en Builder Center.

## Operación

- `APP_URL` en las variables de entorno de Amplify y volver a desplegar.
- Auditoría de etiquetas: `python3 scripts/aws_tag_audit.py --app-id d146fhslf32hq0 --apply --ses-identity aroundk8s.com`.
- SMS reales: Sender ID `ZulemomCare`, números verificados y, para el uso real, salir del sandbox de SMS.
