#!/usr/bin/env bash
# Inventario de SOLO LECTURA de lo que este proyecto usa en una región de AWS (por defecto us-east-1).
# No crea, cambia ni borra nada. Solo imprime nombres y estados (nunca llaves ni secretos).
# Uso:  scripts/aws-inventory.sh            (perfil por defecto)
#       AWS_PROFILE=mi-perfil scripts/aws-inventory.sh
#       REGION=us-west-2 scripts/aws-inventory.sh
set -uo pipefail
R="${REGION:-us-east-1}"
a() { aws --region "$R" "$@" --output text 2>&1 | sed 's/^/    /' | head -40; }
h() { printf '\n== %s\n' "$1"; }

h "Cuenta y región"
aws sts get-caller-identity --query '[Account,Arn]' --output text 2>&1 | sed 's/^/    /'
echo "    Región revisada: $R"

h "Amplify Hosting: apps (nombre, id, dominio por defecto)"
a amplify list-apps --query 'apps[].[name,appId,defaultDomain]'
for id in $(aws --region "$R" amplify list-apps --query 'apps[].appId' --output text 2>/dev/null); do
  echo "    ramas de $id:"; a amplify list-branches --app-id "$id" --query 'branches[].[branchName,stage,displayName]'
done

h "CloudFormation: pilas de Amplify activas"
a cloudformation list-stacks --stack-status-filter CREATE_COMPLETE UPDATE_COMPLETE UPDATE_ROLLBACK_COMPLETE ROLLBACK_COMPLETE --query "StackSummaries[?starts_with(StackName,'amplify-')].[StackName,StackStatus,LastUpdatedTime]"

h "Bootstrap de CDK (necesario para ampx)"
a ssm get-parameter --name /cdk-bootstrap/hnb659fds/version --query Parameter.Value

h "Cognito: user pools"
a cognito-idp list-user-pools --max-results 20 --query 'UserPools[].[Name,Id]'

h "AppSync: APIs"
a appsync list-graphql-apis --query 'graphqlApis[].[name,apiId]'

h "DynamoDB: número de tablas"
aws --region "$R" dynamodb list-tables --query 'length(TableNames)' --output text 2>&1 | sed 's/^/    /'

h "Lambda: funciones de este proyecto"
a lambda list-functions --query "Functions[?contains(FunctionName,'checkdoses') || contains(FunctionName,'voicebrain') || contains(FunctionName,'dailyreport') || contains(FunctionName,'alertnotifier') || contains(FunctionName,'alexahandler')].[FunctionName,Runtime,LastModified]"

h "EventBridge Scheduler: programaciones"
a scheduler list-schedules --query 'Schedules[].[Name,State]'

h "Bedrock: modelos que usa la app (estado del ciclo de vida)"
for m in amazon.nova-lite-v1:0 anthropic.claude-3-5-haiku-20241022-v1:0 anthropic.claude-haiku-4-5-20251001-v1:0; do
  printf '    %-45s ' "$m"
  aws --region "$R" bedrock get-foundation-model --model-identifier "$m" --query 'modelDetails.modelLifecycle.status' --output text 2>&1 | head -1
  printf '    %-45s ' "  acceso en esta cuenta:"
  aws --region "$R" bedrock get-foundation-model-availability --model-id "$m" --query '[authorizationStatus,entitlementAvailability,agreementAvailability.status]' --output text 2>&1 | head -1
done

h "SES (correo diario): acceso a producción y remitentes"
a sesv2 get-account --query '[ProductionAccessEnabled,SendingEnabled,SendQuota.Max24HourSend]'
a sesv2 list-email-identities --query 'EmailIdentities[].[IdentityName,IdentityType,VerificationStatus]'

h "SMS (End User Messaging): Sender IDs, números y límite de gasto"
a pinpoint-sms-voice-v2 describe-sender-ids --query 'SenderIds[].[SenderId,IsoCountryCode,Registered]'
a pinpoint-sms-voice-v2 describe-phone-numbers --query 'PhoneNumbers[].[PhoneNumber,IsoCountryCode,Status]'
a pinpoint-sms-voice-v2 describe-spend-limits --query 'SpendLimits[].[Name,EnforcedLimit,MaxLimit]'
a pinpoint-sms-voice-v2 describe-account-attributes --query 'AccountAttributes[].[Name,Value]'

h "S3: buckets de Amplify (en cualquier región)"
aws s3api list-buckets --query "Buckets[?starts_with(Name,'amplify-')].Name" --output text 2>&1 | tr '\t' '\n' | sed 's/^/    /' | head -20

echo
echo "Listo. Ninguno de estos comandos modifica la cuenta."
