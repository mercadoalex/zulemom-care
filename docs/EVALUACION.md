# Cuentas de prueba para quien evalúa

Quien evalúa llega a `/AmplifyYourIdeas`, pulsa "Entrar como familiar" o "Entrar como cuidadora" y la app real le abre el
formulario con la cuenta ya escrita (`/?cuenta=family-test` o `/?cuenta=caregiver-test`). Solo pulsa **Entrar**.

| Cuenta | Rol | Permisos |
|---|---|---|
| `family-test@aroundk8s.com` | Familia, **no** administradora | Ve todo; anota; usa la tableta. No edita la persona, el equipo ni las medicinas, ni exporta ni elimina |
| `caregiver-test@aroundk8s.com` | Cuidadora | Hoy y el registro rápido; sin Configuración |

Las dos están en el círculo de ejemplo (datos inventados) con los avisos apagados: no mandan SMS ni correos. El círculo
de la persona real es otro y estas cuentas no lo ven.

**La contraseña está en el código público** (`src/lib/reviewer.ts`, constante `REVIEWER_PASSWORD`), porque el formulario
la trae puesta. Por eso las cuentas no deben tener nada que cuidar. Cuando termine el concurso, cámbiela en Cognito y en
esa constante.

## Alta (una sola vez)

1. Entre como administrador (`user-family@aroundk8s.com`) a **Configuración › Equipo e invitaciones** e invite a
   `family-test@aroundk8s.com` con el papel **Familia** y a `caregiver-test@aroundk8s.com` con el papel **Cuidadora**.
   La invitación los agrega a todos los registros del círculo. El correo de invitación puede rebotar si el buzón no
   existe; la cuenta se crea igual.
2. Ponga la contraseña definitiva (la misma de `REVIEWER_PASSWORD`), para que no pida cambiarla al entrar:

```bash
POOL=$(AWS_PROFILE=experiment aws cognito-idp list-user-pools --max-results 20 --region us-east-1 \
  --query "UserPools[?contains(Name, 'amplify')].Id | [0]" --output text)   # compruebe que es el de esta app
for U in family-test caregiver-test; do
  AWS_PROFILE=experiment aws cognito-idp admin-set-user-password --region us-east-1 \
    --user-pool-id "$POOL" --username "$U@aroundk8s.com" --password 'LA-CONTRASEÑA' --permanent
done
```

3. Entre con cada una desde `/AmplifyYourIdeas` y compruebe que ve los datos de ejemplo. Con `family-test`, Configuración
   debe decir que solo la administradora puede cambiar esos datos.

## Limpiar lo que hagan

Todo lo que anoten queda en la bitácora y en el historial con su nombre. Es una cuenta compartida: lo que deje una
persona lo ve la siguiente. Para dejar el círculo como nuevo, vuelva a sembrar los datos de ejemplo
(`scripts/seed-accounts.ts`, ver su encabezado) antes del 16 de enero, cuando empieza la evaluación, y otra vez si pasa a
la fase de finalistas.

## Contra el gasto

- Cree una alerta en AWS Budgets (por ejemplo USD 10 al mes) con aviso a su correo.
- Las funciones que llaman a Polly y a Bedrock deben tener un límite de concurrencia (pendiente).
