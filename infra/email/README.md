# Correo de zulemom.care (recibir `ayuda@`)

Plantilla de CloudFormation que recibe `ayuda@zulemom.care` con SES y lo reenvía a un buzón real. **No forma parte del despliegue de
Amplify**: las reglas de recepción son de toda la cuenta y región, y la cuenta ya tiene un conjunto activo de otro proyecto
(`blazebpf-incoming`). Esta plantilla solo le agrega una regla, limitada a un destinatario, y no lo crea ni lo reemplaza.

Lo que crea: un bucket S3 (30 días, cifrado, privado), un Lambda que reenvía (el remitente original queda en "Responder a"),
la regla `zulemom-care-ayuda` y el registro MX de `zulemom.care`.

## Requisitos
La identidad `zulemom.care` de SES debe estar verificada (DKIM en `SUCCESS`), ver `docs/CORREO.md`.

## Desplegar
```bash
export AWS_PROFILE=experiment AWS_REGION=us-east-1
aws cloudformation deploy --stack-name zulemom-care-correo --template-file infra/email/ayuda-forward.yaml \
  --capabilities CAPABILITY_IAM --parameter-overrides HostedZoneId=Z07640382DTY0MU5HXVFO ForwardTo=mercadoalex@gmail.com \
  --tags app=zulemom-care
```

## Probar
Desde otra cuenta (no la de destino) envíe un correo a `ayuda@zulemom.care`. Debe llegar a `ForwardTo` en menos de un minuto.
Si no llega: `aws logs tail /aws/lambda/<función> --since 15m` (nombre en las salidas del stack) y revise el bucket.

## Quitar
```bash
aws cloudformation delete-stack --stack-name zulemom-care-correo
```
Se quita la regla, el MX, el Lambda y el rol. El bucket se conserva (`DeletionPolicy: Retain`); vacíelo y bórrelo a mano.
