#!/usr/bin/env bash
# SOLO LECTURA. Después de borrar el proyecto, lista lo que haya quedado de Zulemom Care en la región.
# Uso: AWS_PROFILE=experiment scripts/aws-leftovers.sh   (REGION=us-east-1 por defecto)
set -uo pipefail
R="${REGION:-us-east-1}"
q() { aws --region "$R" "$@" --output text 2>&1 | sed 's/^/    /' | head -50; }
echo "== Recursos con la etiqueta project=zulemom-care"
q resourcegroupstaggingapi get-resources --tag-filters Key=project,Values=zulemom-care --query 'ResourceTagMappingList[].ResourceARN'
echo "== Pilas de CloudFormation del proyecto (no borradas)"
q cloudformation list-stacks --stack-status-filter CREATE_COMPLETE UPDATE_COMPLETE UPDATE_ROLLBACK_COMPLETE ROLLBACK_COMPLETE DELETE_FAILED --query "StackSummaries[?contains(StackName,'zulemom')].[StackName,StackStatus]"
echo "== Log groups de Lambdas del proyecto"
q logs describe-log-groups --query "logGroups[?contains(logGroupName,'zulemom') || contains(logGroupName,'checkdoses') || contains(logGroupName,'voicebrain') || contains(logGroupName,'dailyreport') || contains(logGroupName,'alertnotifier')].[logGroupName,storedBytes]"
echo "== Buckets de S3 del proyecto (cualquier región)"
aws s3api list-buckets --query "Buckets[?contains(Name,'zulemom')].Name" --output text 2>&1 | tr '\t' '\n' | sed 's/^/    /'
echo "Si todo sale vacío, no quedó nada del proyecto en $R."
