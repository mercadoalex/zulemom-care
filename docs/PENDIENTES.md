# Pendientes

Lista viva de lo que falta, por prioridad. Al terminar algo, se borra de aquí y se menciona en el PR.

## Producto

- **Reporte en PDF.** Poder bajar el reporte del día (y el de un periodo, para la consulta médica) en PDF desde la app: los mismos datos del correo diario (`shared/report.ts`, `shared/report-email.ts`) y del análisis (`/analisis`), con gráficas.
- **Administrador: llevar al servidor el resto de sus permisos.** Ya hay uno solo (`CareCircle.adminIdentity`), Configuración
  solo es para él, solo él invita, borra cualquier foto y puede ceder el papel. Falta que AppSync impida a la demás
  familia editar los datos de la persona, el equipo y los avisos de otros (hoy solo lo esconde la interfaz), y la
  insignia en el equipo de cuidado.
- **Historial de cambios** en lugar de proteger lo que edita el administrador (decidido el 11-dic-2026): "Gaby cambió la
  dosis de Losartán, 9:15". Quién, qué, cuándo; visible para la familia.
- **Quitar el acceso al desactivar a alguien.** Hoy "Desactivar" solo marca al miembro; su cuenta sigue en las listas
  del círculo. Va con el administrador: una mutación que quite su identidad con `syncCircleMembership` (ya existe en
  `amplify/functions/shared/membership.ts`).

## Para el hackathon (fecha límite: 15 de enero de 2027)

- README con la URL pública, cuentas de prueba, región (us-east-1), cómo se desplegó y costo real.
- Guion del video (menos de 3 minutos) y borrador del artículo (más de 500 palabras).
- Capturas para `docs/AGENT_TOOLKIT_PROOF.md` y etiqueta `#social-good` en Builder Center.

## Operación

- **Seguridad, después del hackathon** (de la revisión con el skill de Amplify, ver docs/AGENT_TOOLKIT_PROOF.md): valorar
  MFA opcional, una política de contraseñas más larga y cifrado KMS propio en los logs.

- **Dominio propio (después del hackathon).** Los correos (Cognito, invitaciones y reporte diario) salen de
  `zulemom@aroundk8s.com`, un dominio de otro proyecto que se usa temporalmente. Con un dominio propio: verificarlo en SES
  (DKIM), cambiar `SES_SENDER_EMAIL` en Amplify y volver a desplegar; no hay que tocar código.

- `APP_URL` en las variables de entorno de Amplify y volver a desplegar.
- Auditoría de etiquetas: `python3 scripts/aws_tag_audit.py --app-id d146fhslf32hq0 --apply --ses-identity aroundk8s.com`.
- SMS reales: Sender ID `ZulemomCare`, números verificados y, para el uso real, salir del sandbox de SMS.
