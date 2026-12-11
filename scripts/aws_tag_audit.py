#!/usr/bin/env python3
"""
Auditoría de etiquetas de Zulemom Care DESPUÉS del despliegue: revisa cada recurso de las pilas de la app
(incluidas las anidadas) y los recursos que viven fuera de ellas, y dice cuáles no llevan project=zulemom-care.

Por defecto es de SOLO LECTURA. Con --apply etiqueta lo que falte (solo agrega la etiqueta; nunca borra ni cambia nada más).

Uso:
  AWS_PROFILE=experiment python3 scripts/aws_tag_audit.py --app-id <id de la app de Amplify>
  AWS_PROFILE=experiment python3 scripts/aws_tag_audit.py --app-id <id> --apply \\
      --ses-identity aroundk8s.com --sms-sender-id ZulemomCare

Los tipos que AWS no permite etiquetar (resolvers de AppSync, políticas de IAM, permisos de Lambda, grupos de Cognito,
programaciones de Scheduler...) se cuentan aparte: no es un fallo, no existe la etiqueta para ellos.
"""
import argparse
import json
import subprocess
import sys

KEY, VALUE = 'project', 'zulemom-care'
# Tipos de CloudFormation que AWS no permite etiquetar.
UNTAGGABLE = {
    'AWS::AppSync::DataSource', 'AWS::AppSync::FunctionConfiguration', 'AWS::AppSync::GraphQLSchema', 'AWS::AppSync::Resolver',
    'AWS::AppSync::ApiKey', 'AWS::IAM::Policy', 'AWS::IAM::ManagedPolicy', 'AWS::Lambda::Permission', 'AWS::Lambda::LayerVersion',
    'AWS::Lambda::EventSourceMapping', 'AWS::S3::BucketPolicy', 'AWS::Scheduler::Schedule', 'AWS::Cognito::UserPoolClient',
    'AWS::Cognito::UserPoolGroup', 'AWS::Cognito::IdentityPoolRoleAttachment', 'AWS::Cognito::UserPoolDomain',
    'AWS::CDK::Metadata', 'AWS::CloudFormation::Stack', 'AWS::CloudFormation::WaitConditionHandle',
}


def aws(*args, region):
    r = subprocess.run(['aws', *args, '--region', region, '--output', 'json'], capture_output=True, text=True)
    if r.returncode != 0:
        return None, r.stderr.strip().splitlines()[-1] if r.stderr.strip() else 'error'
    return json.loads(r.stdout or 'null'), None


def stack_resources(stack, region, out):
    data, err = aws('cloudformation', 'list-stack-resources', '--stack-name', stack, region=region)
    if err:
        print(f'  no pude leer {stack}: {err}')
        return
    for r in data.get('StackResourceSummaries', []):
        if r['ResourceType'] == 'AWS::CloudFormation::Stack' and r.get('PhysicalResourceId'):
            stack_resources(r['PhysicalResourceId'], region, out)
        out.append(r)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--app-id', required=True, help='id de la app de Amplify (consola de Amplify o `aws amplify list-apps`)')
    ap.add_argument('--region', default='us-east-1')
    ap.add_argument('--apply', action='store_true', help='agregar la etiqueta a lo que falte')
    ap.add_argument('--ses-identity', help='remitente o dominio de SES que usa la app')
    ap.add_argument('--sms-sender-id', help='Sender ID de End User Messaging SMS que usa la app')
    a = ap.parse_args()
    R = a.region

    ident, err = aws('sts', 'get-caller-identity', region=R)
    if err:
        sys.exit(f'Sin sesión de AWS: {err}')
    account = ident['Account']

    # Todo lo etiquetado con project=zulemom-care, en un solo listado.
    tagged, token = set(), None
    while True:
        data, err = aws('resourcegroupstaggingapi', 'get-resources', '--tag-filters', f'Key={KEY},Values={VALUE}',
                        *(['--pagination-token', token] if token else []), region=R)
        if err:
            sys.exit(f'No pude listar etiquetas: {err}')
        tagged |= {m['ResourceARN'] for m in data.get('ResourceTagMappingList', [])}
        token = data.get('PaginationToken')
        if not token:
            break

    stacks, _ = aws('cloudformation', 'describe-stacks', region=R)
    roots = [s['StackName'] for s in (stacks or {}).get('Stacks', [])
             if not s.get('ParentId') and any(t['Key'] == 'amplify:app-id' and t['Value'] == a.app_id for t in s.get('Tags', []))]
    if not roots:
        sys.exit(f'No encontré pilas con amplify:app-id={a.app_id} en {R}. ¿Ya desplegó la rama?')
    resources = []
    for s in roots:
        stack_resources(s, R, resources)

    # ARN de cada recurso, para los tipos más comunes. El resto se busca por su id dentro de los ARN etiquetados.
    arn_for = {
        'AWS::Lambda::Function': lambda p: f'arn:aws:lambda:{R}:{account}:function:{p}',
        'AWS::IAM::Role': lambda p: f'arn:aws:iam::{account}:role/{p}',
        'AWS::Logs::LogGroup': lambda p: f'arn:aws:logs:{R}:{account}:log-group:{p}',
        'AWS::S3::Bucket': lambda p: f'arn:aws:s3:::{p}',
        'AWS::Cognito::UserPool': lambda p: f'arn:aws:cognito-idp:{R}:{account}:userpool/{p}',
        'AWS::Cognito::IdentityPool': lambda p: f'arn:aws:cognito-identity:{R}:{account}:identitypool/{p}',
        'AWS::StepFunctions::StateMachine': lambda p: p,
        'AWS::SQS::Queue': lambda p: p,
        'AWS::SNS::Topic': lambda p: p,
    }
    ok, missing, untaggable, unknown = 0, [], 0, []
    tables = set()
    for r in resources:
        t, p = r['ResourceType'], r.get('PhysicalResourceId') or ''
        if r.get('ResourceStatus', '').startswith('DELETE'):
            continue
        if t in UNTAGGABLE:
            untaggable += 1
            continue
        if t == 'Custom::AmplifyDynamoDBTable':
            tables.add(p)
            arn = f'arn:aws:dynamodb:{R}:{account}:table/{p}'
        elif t.startswith('Custom::'):
            untaggable += 1  # recurso lógico de un custom resource: no existe como recurso de AWS
            continue
        else:
            arn = arn_for[t](p) if t in arn_for else next((x for x in tagged if p and p in x), None)
        if arn and (arn in tagged or any(arn in x for x in tagged)):
            ok += 1
        elif arn:
            missing.append((t, arn))
        else:
            unknown.append((t, p))

    # Recursos fuera de las pilas.
    outside = [('AWS::Amplify::App', f'arn:aws:amplify:{R}:{account}:apps/{a.app_id}')]
    if a.ses_identity:
        outside.append(('SES identity', f'arn:aws:ses:{R}:{account}:identity/{a.ses_identity}'))
    if a.sms_sender_id:
        sid, _ = aws('pinpoint-sms-voice-v2', 'describe-sender-ids', '--sender-ids', f'SenderId={a.sms_sender_id},IsoCountryCode=MX', region=R)
        for s in (sid or {}).get('SenderIds', []):
            outside.append(('SMS sender ID', s['SenderIdArn']))
    for t, arn in outside:
        if arn in tagged:
            ok += 1
        else:
            missing.append((t, arn))

    print(f'Pilas: {", ".join(roots)} ({len(resources)} recursos)')
    print(f'  Con {KEY}={VALUE}: {ok}')
    print(f'  Tipos que AWS no permite etiquetar: {untaggable}')
    print(f'  Tablas de DynamoDB: {len(tables)}')
    print(f'  SIN la etiqueta: {len(missing)}')
    for t, arn in missing:
        print(f'    {t:36} {arn}')
    if unknown:
        print(f'  Sin poder comprobar (tipo sin ARN conocido): {len(unknown)}')
        for t, p in unknown:
            print(f'    {t:36} {p}')

    if missing and a.apply:
        print('\nEtiquetando...')
        for t, arn in missing:
            if arn.startswith('arn:aws:amplify:'):
                _, err = aws('amplify', 'tag-resource', '--resource-arn', arn, '--tags', f'{KEY}={VALUE}', region=R)
            elif arn.startswith('arn:aws:ses:'):
                _, err = aws('sesv2', 'tag-resource', '--resource-arn', arn, '--tags', f'Key={KEY},Value={VALUE}', region=R)
            elif ':sms-voice:' in arn:
                _, err = aws('pinpoint-sms-voice-v2', 'tag-resource', '--resource-arn', arn, '--tags', f'Key={KEY},Value={VALUE}', region=R)
            else:
                _, err = aws('resourcegroupstaggingapi', 'tag-resources', '--resource-arn-list', arn, '--tags', f'{KEY}={VALUE}', region=R)
            print(f"  {'OK   ' if not err else 'ERROR'} {arn}{'' if not err else '  ' + err}")
    elif missing:
        print('\nPara etiquetarlos, repita con --apply (solo agrega la etiqueta).')
    else:
        print('\nTodo lo que se puede etiquetar ya tiene la etiqueta.')


if __name__ == '__main__':
    main()
