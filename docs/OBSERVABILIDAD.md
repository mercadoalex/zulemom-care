# Ver los registros de la app (CloudWatch y Bronto)

Dónde están los registros de las funciones de Zulemom Care y cómo mandarlos a [Bronto](https://docs.bronto.io) sin tener que hacer nada cada día. Es opcional: la app no depende de esto.

## Dónde están hoy

Cada función de Amplify (`speak`, `check-doses`, `circle-write`, `daily-report`…) escribe en **CloudWatch Logs**, en `us-east-1`. Amplify le pone a cada una un grupo de logs con **nombre propio**, sin el prefijo `/aws/lambda/`, por eso no aparecen si se busca por ese prefijo. Para ver el grupo real de una función:

```bash
export AWS_PROFILE=experiment
F=NOMBRE_DE_LA_FUNCION
aws lambda get-function-configuration --region us-east-1 --function-name "$F" --query "LoggingConfig.LogGroup" --output text
```

Los nombres de las funciones salen de:

```bash
aws lambda list-functions --region us-east-1 --query "Functions[].FunctionName" --output text | tr '\t' '\n' | grep -iE "speak|dailyreport|circlewrite|mediaurl|voicebrain|alertnotifier|checkdoses|invitemember" | sort
```

Para ver los últimos eventos de un grupo (se muestran solo en pantalla):

```bash
aws logs filter-log-events --region us-east-1 --log-group-name "GRUPO" --start-time $(( ($(date +%s) - 3600) * 1000 )) --limit 15 --query "events[].message" --output text
```

(En zsh, al pegar comandos no incluyas líneas de comentario con `#`: dan error de lectura.)

### Qué escribe cada función

| Función | Qué hay en sus registros | Datos personales |
|---|---|---|
| `check-doses` | cada 15 min: dosis creadas, alertas, tomas marcadas como perdidas, avisos de postura, pañal y cuidadora | No (solo cifras) |
| `speak` | caché de voz: "cache hit" y "cache miss" | Poco |
| `voice-brain`, `circle-write`, `media-url` | errores y rechazos de permisos ("acceso negado", solo la forma de la identidad, sin datos) | Revisar |
| `alert-notifier` | SMS de alerta enviados o fallidos (con el destino enmascarado) | Revisar |
| `invite-member`, `daily-report` | errores de envío de correo; el reporte puede nombrar a la persona | **Sí: revisar antes de reenviar** |

Nunca se escriben contraseñas temporales: solo el error del proveedor.

## Mandarlos a Bronto de forma continua

Bronto documenta tres caminos para Lambda ([resumen](https://docs.bronto.io/integrations/aws-overview)). Para esta app conviene el más simple: un **filtro de suscripción OTLP** de CloudWatch, que envía cada registro nuevo a Bronto. No hay nada que desplegar ni cambia el código ([guía de Bronto](https://docs.bronto.io/integrations/aws-cloudwatch-otlp)).

### Antes de empezar
- Crea en Bronto una **API key con el rol Ingestion** (Account › API Keys). Si usaste una clave para probar, **revócala** y usa una nueva; nunca la escribas en el repositorio, en una conversación ni en el código.
- El perfil de AWS necesita permiso para crear secretos y filtros de suscripción.
- Todo en la región de las funciones (`us-east-1`). Cuenta de Bronto en EE. UU.: `https://ingestion.us.bronto.io`.

### 1. Preparar el secreto (AWS exige más de lo que dice la guía de Bronto)

La [guía de AWS](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/SubscriptionFilters.html) (ejemplo 5, "OTLP endpoint") pide, además de guardar la clave:

- El grupo de logs debe ser de clase **Standard** (los de Lambda lo son; se comprueba abajo).
- El secreto debe estar cifrado con una **llave KMS propia** (no sirve la llave por defecto `aws/secretsmanager`).
- El secreto necesita una **política** que deje a CloudWatch Logs leerlo, y la llave una que le deje descifrarlo.

Sin esto, la consola falla con **"Could not deliver test message to HTTP endpoint"** aunque la clave y el endpoint estén bien. La llave KMS propia cuesta alrededor de 1 dólar al mes.

Primero se comprueba que la clave y el endpoint funcionan (debe responder `HTTP 200`):

```bash
KEY=$(aws secretsmanager get-secret-value --region us-east-1 --secret-id bronto/ingestion-api-key --query SecretString --output text)
curl -s -o /dev/null -w "HTTP %{http_code}\n" -X POST https://ingestion.us.bronto.io/v1/logs -H "x-bronto-api-key: $KEY" -H "Content-Type: application/json" -d '{"resourceLogs":[]}'
```

**a) Llave KMS propia** (reemplazar `ID_DE_LA_CUENTA` por el número de la cuenta de AWS):

```bash
cat > /tmp/kms-policy.json <<'EOF'
{"Version":"2012-10-17","Statement":[{"Sid":"EnableIAM","Effect":"Allow","Principal":{"AWS":"arn:aws:iam::ID_DE_LA_CUENTA:root"},"Action":"kms:*","Resource":"*"},{"Sid":"AllowCloudWatchLogsToDecryptOtlpSecret","Effect":"Allow","Principal":{"Service":"logs.amazonaws.com"},"Action":"kms:Decrypt","Resource":"*","Condition":{"StringEquals":{"kms:ViaService":"secretsmanager.us-east-1.amazonaws.com","aws:SourceAccount":"ID_DE_LA_CUENTA"}}}]}
EOF
aws kms create-key --region us-east-1 --description "Zulemom: secreto de Bronto" --policy file:///tmp/kms-policy.json --query KeyMetadata.Arn --output text
```

**b) Crear el secreto con esa llave.** Las comillas sencillas alrededor de la clave son de la terminal y no forman parte del secreto. Si el secreto ya existía, `update-secret --kms-key-id ARN_DE_LA_LLAVE` lo pasa a la llave nueva sin reescribir la clave.

```bash
aws secretsmanager create-secret --region us-east-1 --name bronto/ingestion-api-key --kms-key-id ARN_DE_LA_LLAVE --secret-string 'LA_CLAVE_NUEVA' --query ARN --output text
```

**c) Política del secreto**:

```bash
cat > /tmp/secret-policy.json <<'EOF'
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"logs.amazonaws.com"},"Action":"secretsmanager:GetSecretValue","Resource":"*","Condition":{"StringEquals":{"aws:SourceAccount":"ID_DE_LA_CUENTA"},"ArnLike":{"aws:SourceArn":"arn:aws:logs:us-east-1:ID_DE_LA_CUENTA:log-group:*"}}}]}
EOF
aws secretsmanager put-resource-policy --region us-east-1 --secret-id bronto/ingestion-api-key --resource-policy file:///tmp/secret-policy.json
```

**d) Clase del grupo de logs** (debe decir `STANDARD`):

```bash
aws logs describe-log-groups --region us-east-1 --log-group-name-prefix "NOMBRE_DEL_GRUPO" --query "logGroups[0].logGroupClass" --output text
```

### 2. Crear el filtro, un grupo de logs a la vez
En CloudWatch › Logs › Log groups, abrir el grupo y elegir **Create OTLP endpoint destination subscription filter**:

| Campo | Valor |
|---|---|
| OTLP endpoint URL | `https://ingestion.us.bronto.io` |
| Authentication | API key |
| Header key name | `x-bronto-api-key` |
| Secrets Manager ARN | el del paso 1 |
| Custom header `x-bronto-collection` | `zulemom-care` |
| Custom header `x-bronto-dataset` | nombre corto de la función, por ejemplo `check-doses` (si se omite, Bronto usa el nombre largo del grupo) |

**No usar el filtro a nivel de cuenta** que Bronto recomienda: la cuenta de AWS tiene otros proyectos y se enviarían sus registros. Se conecta solo cada grupo de Zulemom.

### 3. Orden sugerido
1. `check-doses` (sin datos personales).
2. `speak`, `voice-brain`, `circle-write`, después de mirar unas líneas por si traen nombres.
3. `invite-member` y `daily-report` solo si se revisan antes.

### Comprobar
0. Al guardar, la consola dice "Log events streamed to your OTEL endpoint": el filtro se creó y el mensaje de prueba llegó.
1. Esperar la siguiente ejecución (cada 15 minutos para `check-doses`).
2. En Bronto › Search: colección `zulemom-care`, dataset `check-doses`.
3. Si no llega nada: métricas de entrega del grupo en CloudWatch, espacio `AWS/Logs`.

### Qué esperar
- Los eventos llegan en formato OpenTelemetry "como están": las cifras (por ejemplo "0 dosis creadas") quedan dentro del texto del mensaje, no como campos numéricos. Para tener campos (`doses_created`, `duration_ms`) habría que hacer que las funciones escriban sus registros en JSON; está anotado como mejora, no se ha hecho.
- CloudWatch ya cobra la entrada de registros con o sin Bronto; el reenvío agrega poco. Los límites del plan de Bronto se revisan en su página.

Hecho el 21 de diciembre de 2026 para `check-doses`: el filtro quedó creado y transmitiendo.

## Limpieza al terminar la prueba de Bronto

Si Bronto se deja de usar (por ejemplo, al terminar su periodo de prueba), hay que quitar lo que se creó para que no quede un gasto ni una puerta abierta. **Orden importante:** primero el filtro, luego el secreto, al final la llave. Todo en `us-east-1`.

1. **Quitar el filtro de cada grupo de logs conectado** (empezando por `check-doses`):
   ```bash
   aws logs describe-subscription-filters --region us-east-1 --log-group-name "NOMBRE_DEL_GRUPO" --query "subscriptionFilters[].filterName" --output text
   aws logs delete-subscription-filter --region us-east-1 --log-group-name "NOMBRE_DEL_GRUPO" --filter-name "NOMBRE_DEL_FILTRO"
   ```
2. **Borrar el secreto** (se lleva su política). Con ventana de recuperación de 7 días, el mínimo:
   ```bash
   aws secretsmanager delete-secret --region us-east-1 --secret-id bronto/ingestion-api-key --recovery-window-in-days 7
   ```
3. **Programar el borrado de la llave KMS** (el mínimo es 7 días; en ese tiempo la llave queda inutilizable y se puede cancelar el borrado):
   ```bash
   aws kms schedule-key-deletion --region us-east-1 --key-id ARN_DE_LA_LLAVE --pending-window-in-days 7
   ```
   El ARN de la llave de esta cuenta se obtiene con `aws kms list-aliases --region us-east-1` o, si se guardó, de la sección "Llave KMS propia". Después, confirmar en la factura que ya no aparece el cobro de KMS.
4. **Revocar la API key en Bronto** (Account › API Keys).
5. **Borrar los archivos temporales de la Mac:** `rm -f /tmp/kms-policy.json /tmp/secret-policy.json`.
6. **Dejar anotado aquí** la fecha de la limpieza.

Si Bronto se queda, no hay nada que limpiar.

## Envío manual de prueba (ya hecho una vez)

La API de ingestión acepta NDJSON en `https://ingestion.us.bronto.io:443` con `Content-Type: text/plain;charset=UTF-8` y los encabezados en minúsculas `x-bronto-api-key`, `x-bronto-dataset`, `x-bronto-collection` y `content-encoding: none`. Sirve para probar que la conexión y la clave funcionan; no es la forma de uso diario. Se probó con 6 eventos de `check-doses` y respondió `HTTP 200`.
