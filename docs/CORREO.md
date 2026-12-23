# Correo de zulemom.care

La app envía y recibe correo con el dominio propio, todo dentro de AWS (SES, Route 53, S3, Lambda). Región: us-east-1.

| Para | Dirección | Cómo |
|---|---|---|
| Enviar (invitaciones, correo diario, Cognito) | `avisos@zulemom.care` | Identidad de dominio `zulemom.care` en SES, variable `SES_SENDER_EMAIL` de Amplify |
| Recibir ayuda | `ayuda@zulemom.care` | MX a SES, regla de recepción y Lambda que reenvía (`infra/email/`) |

## 1. Enviar: identidad de dominio
```bash
export AWS_PROFILE=experiment AWS_REGION=us-east-1
ZONE=$(aws route53 list-hosted-zones-by-name --dns-name zulemom.care --query 'HostedZones[0].Id' --output text | sed 's#/hostedzone/##')
aws sesv2 create-email-identity --email-identity zulemom.care --dkim-signing-attributes NextSigningKeyLength=RSA_2048_BIT
aws sesv2 put-email-identity-mail-from-attributes --email-identity zulemom.care --mail-from-domain mail.zulemom.care --behavior-on-mx-failure USE_DEFAULT_VALUE
```
Después, en Route 53: 3 CNAME `<token>._domainkey` → `<token>.dkim.amazonses.com`, MX y TXT SPF de `mail.zulemom.care`,
TXT SPF de `zulemom.care` y TXT `_dmarc` (`v=DMARC1; p=none; rua=mailto:ayuda@zulemom.care`).
Comprobar: `aws sesv2 get-email-identity --email-identity zulemom.care --query '{v:VerifiedForSendingStatus,dkim:DkimAttributes.Status,mf:MailFromAttributes.MailFromDomainStatus}'`.

## 2. Cambiar el remitente
En Amplify (Hosting › Variables de entorno) poner `SES_SENDER_EMAIL=avisos@zulemom.care` y redesplegar. Cognito toma el dominio
de esa variable (`amplify/backend.ts`). Probar: invitar a una persona y re-ejecutar `daily-report` con `{ "date": "AAAA-MM-DD" }`.

## 3. Recibir: ver `infra/email/README.md`
La cuenta tiene un conjunto de reglas de recepción activo de otro proyecto (`blazebpf-incoming`); solo se le agrega una regla.

## 4. Subir de DMARC
Con unas semanas sin fallos, pasar `p=none` a `p=quarantine`.

## Notas para zsh (macOS)
- zsh no separa en palabras una variable sin comillas: pasar los tokens de DKIM como `$TOKENS` los junta en un solo valor y
  Route 53 responde `DomainLabelTooLong`. Obtener los tokens dentro del propio script (como en el paso 1) o usar `${=TOKENS}`.
- zsh interpreta los corchetes: `--query Parameters[].ParameterKey` falla con `no matches found`. Poner el valor entre comillas:
  `--query 'Parameters[].ParameterKey'`.
