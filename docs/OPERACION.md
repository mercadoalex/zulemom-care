# Operación: círculos huérfanos y limpieza

Para quien opera la cuenta de AWS. La app no tiene un "superadministrador": cada círculo lo administra una sola persona, y nadie más
(ni quien opera) puede entrar a los datos de salud de una familia desde la app. Lo que sí se puede hacer, con el perfil de AWS,
está aquí.

## Reglas que la app ya impone
- Cada círculo tiene **un administrador** (`CareCircle.adminIdentity`; en círculos viejos, `familyMembers[0]`).
- Un círculo **no puede quedar sin administrador**: el administrador no se puede desactivar ni borrar; primero cede el papel
  (Configuración › Administrador). Lo comprueba el servidor.
- Un miembro se borra en dos pasos: **Desactivar** y, ya inactivo, **Borrar** (solo el administrador).
- El administrador borra su círculo completo desde la app: Configuración › Administrador › "Eliminar la cuenta y todos los
  datos" (frase "Si entiendo").

## Círculo huérfano (nadie puede entrar para borrarlo)
Pasó el 23 de dic de 2026: un círculo del sembrado de pruebas cuyas cuentas de Cognito ya no existían.

1. **Detectarlo.** Compare los círculos con los usuarios de Cognito: si el `adminIdentity` (o `familyMembers[0]`) no está en el pool, está huérfano.
   ```bash
   export AWS_PROFILE=experiment AWS_REGION=us-east-1
   C=$(aws dynamodb list-tables --query "TableNames[?starts_with(@,'CareCircle-')]" --output text)
   aws dynamodb scan --table-name $C --output json | python3 -c "
   import json,sys
   for i in json.load(sys.stdin)['Items']:
       g=lambda k:i.get(k)
       print(i['id']['S'], '|', (g('name') or {}).get('S'), '| admin:', (g('adminIdentity') or {}).get('S'), '| familia:', [x['S'] for x in (g('familyMembers') or {}).get('L',[])])"
   aws cognito-idp list-users --user-pool-id <POOL> --query 'Users[].[Username,Attributes[?Name==`email`]|[0].Value]' --output table
   ```
2. **Confirmar que no es real.** Cuente sus registros, vea las medicinas y la fecha de creación (un sembrado crea todo el mismo día y no tiene notas escritas a mano).
3. **Respaldo local** de `Elder`, `CareMember`, `Medication`, `DoseEvent`, `CareLog` y `Alert` con `aws dynamodb scan --filter-expression "careCircleId = :c"`.
4. **Borrar** invocando la misma Lambda que usa la app, con la identidad del administrador del círculo (la comprobación de "solo el administrador" se cumple, no se salta):
   ```bash
   FN=$(aws lambda list-functions --query "Functions[?contains(FunctionName,'deletecircle')].FunctionName" --output text)
   cat > /tmp/del.json <<'JSON'
   {"arguments":{"careCircleId":"<ID DEL CÍRCULO>","confirm":"Si entiendo"},
    "identity":{"sub":"<SUB DEL ADMIN>","username":"<SUB DEL ADMIN>"}}
   JSON
   aws lambda invoke --function-name $FN --cli-read-timeout 120 --cli-binary-format raw-in-base64-out --payload file:///tmp/del.json /tmp/del-out.json && cat /tmp/del-out.json
   ```
   Cada llamada trabaja unos 20 s y responde `"done":false` hasta terminar: **repetir** hasta `"done":true`.
5. **Comprobar:** volver a ejecutar `daily-report` (`{"date":"AAAA-MM-DD"}`); `elders` debe bajar al número de personas reales.

Es irreversible. Borra las personas con su historial, el equipo, los archivos de S3 y las cuentas de Cognito de quien no esté en otro círculo.

## Cuentas sueltas de Cognito
Después de cambiar de dominio o de borrar círculos quedan usuarios sin círculo. Revisar con `list-users` y borrar con
`aws cognito-idp admin-delete-user --user-pool-id <POOL> --username <correo>`.

## Varias sesiones a la vez

- Una persona puede tener sesión abierta en varios dispositivos a la vez (Cognito da tokens propios a cada inicio de sesión). No se limita a propósito: en una app de cuidado, bloquear a alguien pesa más que el riesgo.
- Las pantallas se refrescan por sondeo (de 5 s a 60 s según la pantalla), no en vivo: otro dispositivo se ve con unos segundos de retraso.
- Registrar una toma: antes de escribir, la app (Hoy) y la voz de la tableta releen la dosis. Si ya no está PENDING, no la pisan y avisan quién la registró. Amplify Data no ofrece condiciones de escritura, así que queda una ventana de milisegundos entre leer y escribir.
- Perdió un celular o dejó la sesión abierta: Mi cuenta › "Cerrar sesión en todos los dispositivos" (`signOut({ global: true })`). Revoca los tokens de renovación; un token de acceso ya emitido sigue valiendo hasta que vence (por defecto, 1 hora).
- Tabletas: la cuenta de la tableta se guarda en el equipo y vuelve a entrar sola, por eso el botón no aparece ahí. **Por confirmar**: si cada vinculación crea una cuenta propia o se comparte una. Si es compartida, las tabletas no se distinguen en los registros y no se pueden revocar por separado. Revisar después del 15 de enero.
