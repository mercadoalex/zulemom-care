# Validación local con LocalStack

> **Update, Dec 9 2026 (Ultimate license, token …cec8).** The backend now deploys in LocalStack. A LocalStack divergence in AppSync still blocks the Data layer. Results are in "Ultimate: results" at the end. The sections below are the history of the Base-license investigation.

Objetivo: probar el backend antes de usar una región real de AWS. **Resultado: con la licencia que tiene este equipo (LocalStack for AWS, plan Base) el backend de Amplify Gen 2 no se puede desplegar en LocalStack**, porque el plan no incluye AppSync ni Cognito. Lo que sí se puede validar sin AWS son las funciones Lambda, con pruebas de lógica.

Nunca se usan credenciales reales: `scripts/localstack-env.sh` fuerza `test/test`, región `us-east-1`, cuenta `000000000000`, y anula `~/.aws` (`AWS_SHARED_CREDENTIALS_FILE=/dev/null`). No toca la cuenta real ni `AdminRole`.

## Diagnóstico (9 de diciembre de 2026)

| Pieza | Estado |
|---|---|
| CLI `localstack` | 2026.4.0 instalado. También `awslocal` |
| `cdklocal` / `aws-cdk-local` | **No instalado.** Además está deprecado a favor de `lstk` (`lstk cdk`). No hizo falta: el CDK CLI respeta `AWS_ENDPOINT_URL`, así que se usó `npx aws-cdk` |
| `lstk` | No instalado |
| Docker | 28.0.4, corriendo (con otros contenedores de Kubernetes, no relacionados) |
| Imagen | `localstack/localstack-pro:latest`, runtime 2026.10.7. Estaba parado; se arrancó con `localstack start -d` |
| Token | Existe `~/.localstack/auth.json` con `LOCALSTACK_AUTH_TOKEN` (no se imprime) |
| Edición | `pro` (imagen única; desde el 23-mar-2026 LocalStack exige cuenta y token) |
| Licencia | Tipo **`base`**, emitida el 9-dic-2026, **vence el 14-dic-2026** |
| Endpoint de salud | Lista 120 servicios como "available", pero **no refleja la licencia** |

## La licencia dice "base" y usted tiene Ultimate

Diagnóstico del 9-dic-2026 (los tokens nunca se imprimen; solo los últimos 4 caracteres):

| Fuente del token | Resultado |
|---|---|
| Variable `LOCALSTACK_AUTH_TOKEN` en el shell | No definida |
| `~/.zshrc`, `~/.zprofile`, `~/.zshenv`, `~/.profile` | Sin referencias a LocalStack. `~/.bash_profile` y `~/.bashrc` no existen |
| `.env` y docker-compose del proyecto | No hay token (solo `.env.example`, sin LocalStack) |
| `~/.localstack/auth.json` | **Única fuente.** Token `ls-…4d0c`, 39 caracteres, **modificado el 19-may-2026** |

Prueba de caché: LocalStack había reutilizado una licencia guardada ("activated cached license"). Se movió `~/Library/Caches/localstack-cli/license.json` y se reinició: pidió una licencia nueva al servidor y recibió otra vez tipo **`base`**, con las mismas fechas (vence el 14-dic-2026), 47 proveedores y ninguno de AppSync, Cognito ni Bedrock. **No es una caché vieja:** el servidor de LocalStack asocia ese token a un plan Base.

Lo más probable es que `ls-…4d0c` sea un token de otra cuenta, o de una cuenta personal creada en mayo, distinto del de la cuenta con plan Ultimate. (No se puede saber desde aquí; el plan lo decide el servidor según el token.)

Cómo corregirlo, en este orden:
1. Entre a https://app.localstack.cloud con la cuenta que tiene el plan Ultimate. Confirme en la sección de suscripción o licencias que el plan sea Ultimate. En planes de equipo, la licencia se asigna a cada usuario: compruebe que su usuario tenga una asignada.
2. En **Auth Tokens** copie el token de esa cuenta.
3. Guárdelo en su terminal: `localstack auth set-token <TOKEN>` (reescribe `~/.localstack/auth.json`).
4. Fuentes que podrían anularlo. **Una variable de entorno `LOCALSTACK_AUTH_TOKEN` tiene prioridad sobre `auth.json`** (se comprobó con un valor ficticio). En este equipo no hay ninguna definida: se revisaron `~/.zshrc`, `~/.zprofile`, `~/.zshenv`, `~/.profile`, `/etc/zprofile`, `/etc/zshrc`, `/etc/profile`, `launchctl`, direnv y los `.env` del proyecto. Si en su terminal `echo ${LOCALSTACK_AUTH_TOKEN:+definida}` imprime `definida`, ejecute `unset LOCALSTACK_AUTH_TOKEN` y quite la línea de donde se exporta (el archivo de shell, su CI o un administrador de secretos). No hay perfiles de `localstack -p` en `~/.localstack` ni docker-compose con token.
5. Descarte la licencia guardada y reinicie: `scripts/localstack-up.sh --fresh-license`.
6. `scripts/localstack-up.sh` imprime la fuente del token (últimos 4 caracteres), el plan y el sondeo por servicio. Debe mostrar AppSync, Cognito y Bedrock como `OK`. También sirve `localstack license info`.

Hasta entonces no se puede continuar con `scripts/localstack-up.sh --deploy`.

## Servicios que usa el proyecto

Se sondeó cada uno con una llamada real a su API (`scripts/localstack-up.sh`). El endpoint de salud no basta: `appsync` aparece "available" y la llamada responde que no está incluido en la licencia.

| Servicio | Uso en el proyecto | Resultado con licencia Base |
|---|---|---|
| AppSync | API de Data (GraphQL), todos los modelos y operaciones | **No incluido en la licencia** |
| Cognito User Pools | Login, grupos FAMILY y CAREGIVER | **No incluido en la licencia** |
| Cognito Identity | Credenciales de la identity pool | **No incluido en la licencia** |
| Bedrock y Bedrock Runtime | `dailySummary`, `parse-prescription` | **No incluido en la licencia.** La documentación de LocalStack solo describe un modo simulado o un proxy a un servidor de inferencia compatible con OpenAI, no modelos Nova ni Claude reales |
| Polly | `speak` (voz es-MX) | **No soportado por LocalStack** (ni siquiera con licencia): "not currently supported" |
| DynamoDB | Tablas de Data | Funciona (pero solo se crean a través de AppSync) |
| S3 | Voces y recetas | Funciona. La pila `storage` se desplegó |
| Lambda | 11 funciones | Funciona (no se pudo probar: viven en la pila de Data) |
| EventBridge y Scheduler | `check-doses` cada 15 min | Funciona (no se pudo probar) |
| SSM | Parámetro de bootstrap, token del puente telefónico | Funciona |
| IAM, STS, CloudFormation, Logs | Despliegue | Funcionan. IAM es el proveedor básico: no se sabe cómo imita las políticas de las Lambdas |
| SES (v1) | No lo usa el código; Cognito manda correos con su remitente por defecto | Funciona. SES v2 **no incluido** |
| SNS | No lo usa el código | Funciona |
| Amplify | Solo la API del servicio de consola, no se usa con Gen 2 | Listado |

Qué plan sí los incluye: la documentación de LocalStack sobre Amplify Gen 2 dice que Cognito y AppSync requieren una prueba activa o un plan con licencia, y no lo detalla por plan. LocalStack describe el plan Ultimate como el que "desbloquea más de 100 servicios". Mi inferencia, **sin confirmar**, es que AppSync, Cognito y Bedrock están en Ultimate o en una prueba de ese plan. Confírmelo en https://www.localstack.cloud/pricing-comparison antes de comprar.

Fuentes: [Running Amplify Gen 2 apps locally with LocalStack](https://blog.localstack.cloud/running-amplify-gen2-apps-locally-with-localstack/), [servicio Bedrock](https://docs.localstack.cloud/aws/services/bedrock/), [wrappers deprecados](https://docs.localstack.cloud/aws/connecting/infrastructure-as-code/deprecated-wrapper-scripts/), [precios y planes](https://www.localstack.cloud/pricing-comparison).

## Ruta de despliegue y resultado

LocalStack documenta que `ampx sandbox` funciona contra LocalStack si los endpoints apuntan allí. Se usó esa ruta, sin escribir perfiles en `~/.aws`:

```bash
scripts/localstack-up.sh            # arranca LocalStack, informa la licencia y hace el bootstrap de CDK
scripts/localstack-up.sh --deploy   # npx ampx sandbox --once --identifier local
```

Pasos reales de la ejecución:
1. `npx aws-cdk bootstrap aws://000000000000/us-east-1`: correcto (versión 34).
2. `npx ampx sandbox --once --identifier local`: la síntesis, el chequeo de tipos y la publicación de assets pasaron. Las pilas `auth` y `storage` se crearon. **La pila `data` falló** en `GraphqlAccessPolicy`: LocalStack no pudo crear la API de AppSync (licencia), así que el ARN de la API quedó como `unknown` y la política IAM resultó inválida (`Resource unknown/types/Mutation/* must be in ARN format`). Todo revirtió.
3. `ampx sandbox delete` contra LocalStack falló con `Fn::Select requires a list argument` (comportamiento de LocalStack al borrar). Como LocalStack no conserva estado al detenerse, bastó `scripts/localstack-up.sh --down`.

No se agregó ninguna variable `ZULEMOM_TARGET` en `amplify/backend.ts`: el fallo es de licencia, no de configuración, y ningún cambio de código lo arregla. Cuando haya licencia, es probable que aparezcan diferencias que hoy no se pueden ver (por ejemplo, la arquitectura de la Lambda auxiliar de Amplify: `scripts/localstack-up.sh` ya arranca con `LAMBDA_IGNORE_ARCHITECTURE=1`).

## Pruebas

### 1. Pruebas de lógica (sin AWS ni LocalStack): `npm run test:logic`

Corren el código real de `check-doses` y `voice-brain` con un cliente de Data **en memoria** (`scripts/fake-data-client.ts`). Para eso se separó la lógica del arranque (`logic.ts` recibe el cliente por parámetro; `handler.ts` solo lo crea). El comportamiento en AWS no cambia.

Estado actual: **31 PASS, 0 FAIL.** Cubren:
- Conversión de CDMX a UTC (19:00 CDMX es 01:00 UTC del día siguiente; sin horario de verano) y límites del día.
- `check-doses`: genera dosis desde `Medication.schedule`, las guarda en UTC, marca MISSED a los 30 minutos con la hora hablada en CDMX, es idempotente y no inventa dosis anteriores a la creación de la medicina.
- `voiceBrain`: "ya me tomé la pastilla" deja la dosis TAKEN; "me duele mucho el pecho" crea una Alert URGENT; un síntoma común crea una DECISION; las alertas heredan las listas de miembros; un usuario ajeno al círculo es rechazado.
- Tele, aburrimiento (rotación de sugerencias), voz de la familia con URL firmada, y que ninguna respuesta use tuteo.
- Reglas de contestar y colgar llamadas.

**Lo que NO validan:** AppSync, Cognito, autorización por campo, IAM, Bedrock ni Polly. El cliente en memoria no aplica reglas de autorización.

### 2. Prueba de humo local: `TARGET=localstack scripts/smoke-sandbox.sh`

Con esta licencia: **0 PASS, 8 SKIP, código de salida 2 ("NO VALIDADO")**. Los SKIP no cuentan como aprobados. El motivo se imprime en cada línea. Cuando haya licencia con Cognito y AppSync, el mismo script correrá los usuarios, el círculo, `check-doses`, `voiceBrain`, la prueba del hueco del `CAREGIVER` y `resolveCaller`. Polly será siempre SKIP en LocalStack y Bedrock lo será si no está licenciado.

Códigos de salida: 0 = todo lo que corrió pasó, 1 = hubo fallos, 2 = no se pudo validar nada.

## Qué no queda validado hasta usar AWS real

- **Autorización por campo de AppSync.** Que un `CAREGIVER` no pueda cambiar `familyMembers`, `scheduledAt` ni el resto de campos protegidos. En LocalStack habría sido una emulación del motor de resolvers, no el AppSync real.
- **Permiso de las Lambdas por IAM.** Que `voice-brain`, `check-doses` y las demás puedan leer y copiar los campos con regla propia. Es el primer riesgo al desplegar.
- **Autorizador Lambda del puente telefónico** (`phone-authorizer`) y su lectura de SSM.
- **Bedrock** (`dailySummary`, `parse-prescription`): acceso a modelos, nombres de perfiles de inferencia y cuotas.
- **Polly** `Mia` es-MX neural y el formato del MP3.
- Cognito real: correos, correo verificado, grupos en el token, SES.
- Cuotas, límites de tamaño de respuesta de AppSync (1 MB) y tiempos reales de Lambda.

## Qué falta para pasar a la región real

1. Que `AdminRole` (o el rol que se use) tenga permisos efectivos. Hoy `AdminRole` se puede asumir, pero no puede leer CloudFormation ni SSM. Para el sandbox hace falta la política administrada `service-role/AmplifyBackendDeployFullAccess` más `ssm:GetParameter` sobre `/cdk-bootstrap/*`, `cloudformation:DescribeStacks` y `sts:AssumeRole` sobre `cdk-hnb659fds-*`; para la prueba de humo, además `cognito-idp:Admin*` y `lambda:ListFunctions` e `InvokeFunction`. Es una estimación sin probar; la opción rápida es `AdministratorAccess` temporal.
2. Confirmar el bootstrap de CDK en la cuenta y región.
3. `scripts/synth-check.sh` y `npm run test:logic` en verde (ya lo están).
4. `npx ampx sandbox --once` en us-east-1, luego `ASSUME_ROLE_ARN=... scripts/smoke-sandbox.sh`.
5. Acceso a modelos de Bedrock y revisión de cuotas.

Alternativa si se quiere validar Data y Auth localmente: obtener una licencia o prueba de LocalStack que incluya AppSync y Cognito, y repetir `scripts/localstack-up.sh --deploy`.

## Comandos

```bash
scripts/localstack-up.sh            # arranca, informa servicios y licencia, bootstrap
scripts/localstack-up.sh --deploy   # además, despliega el sandbox (se niega si faltan servicios; FORCE=1 lo intenta)
scripts/localstack-up.sh --down     # detiene LocalStack
TARGET=localstack scripts/smoke-sandbox.sh
npm run test:logic                  # lógica de las Lambdas, sin AWS
source scripts/localstack-env.sh    # para usar `aws` contra LocalStack en su terminal
```


## Ultimate: results (Dec 9 2026)

License: plan `ultimate`, expires 2027-11-14, token ending in `…cec8` (from `~/.localstack/auth.json`). LocalStack 2026.10.7.

### Deploy: works without code changes

`scripts/localstack-up.sh --deploy` (= `npx ampx sandbox --once --identifier local`, `test/test` credentials, `~/.aws` overridden):
- 5 stacks `CREATE_COMPLETE` (root, auth, storage, data and nested ones) in about 250 s. Redeploys are applied as a hotswap in about 6 s.
- 1 AppSync API, 15 DynamoDB tables, Cognito user pool and identity pool, 3 S3 buckets, the app Lambdas, and the `check-doses` schedule in **EventBridge Scheduler**: `cron(*/15 * * * ? *)`, enabled. LocalStack creates it in Scheduler, not as an EventBridge rule.
- `amplify_outputs.json` generated. `.amplify/generated/env` now has the real types. `npx tsc -p amplify --noEmit` and `npm run build` pass with them.
- No `ZULEMOM_TARGET` change in `amplify/backend.ts` was needed.

### Divergence: AppSync with several auth directives per field

Amplify generates every model field and operation with several directives, for example `listCareCircles: ... @aws_iam @aws_cognito_user_pools`. `@aws_iam` is there because the Lambdas reach Data with IAM. Measured on throwaway APIs with the same user pool:

| Field | Cognito JWT | Valid SigV4 |
|---|---|---|
| `@aws_cognito_user_pools` only | 200 | not tried |
| `@aws_iam` only | 403 `IncompleteSignatureException` | 200 |
| `@aws_iam @aws_cognito_user_pools` (either order) | **403** `IncompleteSignatureException` | **401** `Unable to parse JWT token` |

On real AppSync a field with several directives accepts **any** of them. LocalStack seems to require **all**. The extra Lambda authorizer (phone bridge) is not the cause: the result is the same with or without it. LocalStack's docs only describe multi-mode selection for **Events** APIs, not GraphQL. I found no setting to change it.

Effect: in LocalStack, **neither users (Cognito) nor Lambdas (IAM) can use Data**. The phone bridge token (Lambda authorizer) is rejected with `Unable to parse JWT token`, for the same reason. Changing the schema to work around it would mean removing IAM from the Lambdas or Cognito from the users, so I did not do it.

Minimal reproduction (with LocalStack running):
```bash
source scripts/localstack-env.sh
printf 'type Query @aws_iam @aws_cognito_user_pools { both: String @aws_iam @aws_cognito_user_pools }\nschema { query: Query }\n' > /tmp/s.graphql
POOL=$(aws cognito-idp list-user-pools --max-results 1 --query 'UserPools[0].Id' --output text)
ID=$(aws appsync create-graphql-api --name repro --authentication-type AMAZON_COGNITO_USER_POOLS \
  --user-pool-config userPoolId=$POOL,awsRegion=us-east-1,defaultAction=ALLOW \
  --additional-authentication-providers '[{"authenticationType":"AWS_IAM"}]' --query graphqlApi.apiId --output text)
aws appsync start-schema-creation --api-id $ID --definition fileb:///tmp/s.graphql
aws appsync create-data-source --api-id $ID --name none --type NONE
aws appsync create-resolver --api-id $ID --type-name Query --field-name both --data-source-name none \
  --runtime name=APPSYNC_JS,runtimeVersion=1.0.0 --code 'export function request(){return {payload:"ok"}} export function response(ctx){return ctx.result}'
# Then call http://localhost.localstack.cloud:4566/graphql/$ID with a Cognito ID token, and again with SigV4: both fail.
aws appsync delete-graphql-api --api-id $ID
```
Worth reporting to LocalStack (GitHub issues or support) with this reproduction.

### Fix made thanks to LocalStack

The Lambdas ignored the `errors` field of the Amplify data client, which does not throw. An authorization error therefore looked like "nothing found": `check-doses` logged "0 doses created" and `voiceBrain` replied "Persona no encontrada". This affects real AWS too. `amplify/functions/shared/data.ts` adds `must()`, now used on the critical reads of `check-doses`, `voice-brain` and `phone-bridge`. Two new logic tests cover it (33 PASS), and the smoke test confirms in LocalStack that `check-doses` now fails with `Data error (Medication.list): Unauthorized`.

### Bedrock

LocalStack's Bedrock catalog (77 models) has **no Amazon Nova**. It rejects both `us.amazon.nova-lite-v1:0` (the inference profile the app uses, valid on AWS) and `amazon.nova-lite-v1:0` with "The provided model identifier is invalid". The models it does list would need a local inference backend (Ollama or an OpenAI-compatible proxy) to answer, and none is configured. A `converse` call to Llama did not answer within 120 s. `dailySummary` (Claude, through AppSync) is also blocked by the AppSync divergence. Result: SKIP. LocalStack Bedrock cannot validate the real model in any case.

### Smoke test result (`TARGET=localstack scripts/smoke-sandbox.sh`)

**6 PASS, 0 FAIL, 22 SKIP, 0 WARN.** Exit code 0 means "everything that ran passed". The 22 SKIP are not validated.

| Test | Result |
|---|---|
| FAMILY and CAREGIVER users created; Cognito sign-in with tokens from LocalStack | PASS |
| One DynamoDB table per model (15 then; 20 now), app Lambdas deployed, `check-doses` schedule every 15 min | PASS (3) |
| Seed CareCircle, Elder "Zulemom" and Medication in DynamoDB | PASS |
| `check-doses` reports the Data error instead of "0 doses" (fix) | PASS |
| FAMILY creates the circle, Elder and Medication through AppSync | SKIP (divergence) |
| `check-doses` creates the dose with the CDMX to UTC conversion | SKIP (divergence; covered by `npm run test:logic`) |
| voiceBrain "ya me tomé la pastilla" gives TAKEN; "me duele mucho el pecho" gives URGENT | SKIP (divergence; covered by `npm run test:logic`) |
| **CAREGIVER cannot change familyMembers, caregiverMembers or scheduledAt, or create a CareCircle** | **SKIP (divergence)** |
| Positive controls: CAREGIVER edits note and playCount; FAMILY changes members | SKIP (divergence) |
| resolveCaller and logCall (tablet and Lambda authorizer); phone-bridge rejects outsiders | SKIP (divergence) |
| Bedrock (both model IDs) and `dailySummary` | SKIP |
| speak (Polly) | SKIP (not supported by LocalStack) |

**The CAREGIVER permission test (field-level auth) is not validated in LocalStack.** Even without the divergence it would only be validated against LocalStack's emulation, not AppSync. It can only be confirmed on real AWS with `scripts/smoke-sandbox.sh`.

### What LocalStack Ultimate did validate
- The full backend synthesizes and deploys with CloudFormation and CDK (including nested stacks, roles, storage, the Lambdas and the schedule).
- Cognito: create users, assign groups, sign in, and tokens with `cognito:groups`.
- The Lambdas run and resolve their configuration (endpoint and Data settings from SSM).

### Still unvalidated, against real AWS
- AppSync field-level auth (the CAREGIVER test and its controls).
- Lambdas through IAM: reading, creating and copying the field-protected lists.
- Phone bridge Lambda authorizer, Bedrock (Nova and Claude), Polly, SES and real email.
- Quotas, AppSync's response size limit (1 MB), real Lambda times.

### Cleanup
- The sandbox stays deployed in LocalStack (state is lost when it stops; no persistence).
- Web console: https://app.localstack.cloud, under Resource Browser.
- Stop it with `scripts/localstack-up.sh --down`. `npx ampx sandbox delete --identifier local` fails in LocalStack (`Fn::Select`); stopping it is enough.
