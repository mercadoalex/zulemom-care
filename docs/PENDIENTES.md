# Pendientes

Lista viva de lo que falta, por prioridad. Al terminar algo, se borra de aquí y se menciona en el PR.

## Producto

- **Administrador: la insignia** en el equipo de cuidado. El servidor ya impone sus permisos sobre la persona, el equipo,
  las medicinas, los avisos y el círculo (ver ARCHITECTURE.md).
- **Tú o usted: la skill sin vincular** ("Primero hay que vincularme con una persona…") habla siempre de tú, porque todavía no hay persona a quien mirar. Si un día se ofrece a otras familias, podría preguntarse al vincular.
- **Exportar los datos antes de eliminar la cuenta** (reporte médico, medicinas, historial, voces y fotos), y aviso de
  privacidad con las solicitudes de acceso, rectificación, cancelación y oposición (ARCO) si se ofrece como servicio.
- **Historial de cambios: ampliarlo** a las fotos de medicinas, los contactos del teléfono, la tele, las noticias y las
  invitaciones (hoy cubre medicinas, datos de la persona y equipo; ver ARCHITECTURE.md).

## Para el hackathon (fecha límite: 15 de enero de 2027)

- Costo real en el README y el artículo (comando de Cost Explorer en el README).
- Grabar el video (guion en docs/VIDEO_GUION.md) y publicar el artículo (docs/ARTICULO.md) con `#social-good`.
- Capturas para `docs/AGENT_TOOLKIT_PROOF.md`.
- Inglés en lo que falta: Hoy (registro rápido, postura, aseo, presión: `QuickLog`, `BedCare`, `Hygiene`, `Vitals`, `Company`),
  Configuración (datos de la persona y registro: `ElderConfig`, `RegisterElder`) y las pantallas de Reporte, Ficha y Pastillero.

## Operación

- **Seguridad, después del hackathon** (de la revisión con el skill de Amplify, ver docs/AGENT_TOOLKIT_PROOF.md): valorar
  MFA opcional, una política de contraseñas más larga y cifrado KMS propio en los logs.

- **Dominio propio (después del hackathon).** Los correos (Cognito, invitaciones y reporte diario) salen de
  `zulemom@aroundk8s.com`, un dominio de otro proyecto que se usa temporalmente. Con un dominio propio: verificarlo en SES
  (DKIM), cambiar `SES_SENDER_EMAIL` en Amplify y volver a desplegar; no hay que tocar código.

- `APP_URL` en las variables de entorno de Amplify y volver a desplegar.
- Auditoría de etiquetas: `python3 scripts/aws_tag_audit.py --app-id d146fhslf32hq0 --apply --ses-identity aroundk8s.com`.
- SMS reales: Sender ID `ZULEMOM` (creado), `SMS_ORIGINATION_IDENTITY` puesto, números de Alejandro y Rosa verificados; faltan el de Gaby y salir del sandbox de SMS (caso de soporte 179762653600144).
