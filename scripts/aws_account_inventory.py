#!/usr/bin/env python3
"""
Inventario de SOLO LECTURA de toda la cuenta de AWS, en todas las regiones habilitadas, con señales de "sin uso"
para decidir qué limpiar. No crea, cambia ni borra nada. Solo usa la AWS CLI (sin boto3).

Uso:
  AWS_PROFILE=experiment python3 scripts/aws_account_inventory.py
  AWS_PROFILE=experiment python3 scripts/aws_account_inventory.py --regions us-east-1,us-west-2
  AWS_PROFILE=experiment python3 scripts/aws_account_inventory.py --no-cost   # sin Cost Explorer (cobra USD 0.01 por consulta)

Salida:
  - Resumen en pantalla (costo por servicio y región, y candidatos a limpiar).
  - aws-inventory-<cuenta>-<fecha>.tsv con una fila por recurso: región, servicio, tipo, id, proyecto/etiqueta, detalle,
    señal (SIN_USO, HUERFANO, COSTO, ROTO u OK). El archivo queda fuera de git (.gitignore): incluye el número de cuenta.

Las señales son heurísticas para revisar, no órdenes de borrar. Un recurso "SIN_USO" puede ser un respaldo que quieres.
"""
import argparse
import concurrent.futures as cf
import datetime as dt
import json
import os
import subprocess
import sys

NOW = dt.datetime.now(dt.timezone.utc)
DAYS = 30
START = (NOW - dt.timedelta(days=DAYS)).strftime('%Y-%m-%dT%H:%M:%SZ')
END = NOW.strftime('%Y-%m-%dT%H:%M:%SZ')


def aws(*args, region=None):
    """Corre `aws ... --output json`. Devuelve el JSON, o None si falla (servicio no disponible, sin permiso...)."""
    cmd = ['aws', *args, '--output', 'json']
    if region:
        cmd += ['--region', region]
    try:
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    except subprocess.TimeoutExpired:
        return None
    if out.returncode != 0:
        return None
    try:
        return json.loads(out.stdout or 'null')
    except json.JSONDecodeError:
        return None


def tags_of(tag_list):
    if isinstance(tag_list, dict):
        return tag_list
    return {t.get('Key', t.get('key')): t.get('Value', t.get('value')) for t in (tag_list or []) if isinstance(t, dict)}


def project(tags):
    t = tags_of(tags)
    for k in ('project', 'Project', 'amplify:app-id', 'aws:cloudformation:stack-name', 'Name', 'eks:cluster-name'):
        if t.get(k):
            return f'{k}={t[k]}'
    return '(sin etiqueta)'


def metric_sum(region, namespace, metric, dims, stat='Sum', period=86400 * DAYS):
    r = aws('cloudwatch', 'get-metric-statistics', '--namespace', namespace, '--metric-name', metric,
            '--dimensions', *[f'Name={k},Value={v}' for k, v in dims.items()],
            '--start-time', START, '--end-time', END, '--period', str(period), '--statistics', stat, region=region)
    if not r:
        return None
    pts = r.get('Datapoints') or []
    return sum(p.get(stat, 0) for p in pts) if stat == 'Sum' else max((p.get(stat, 0) for p in pts), default=None)


def age_days(ts):
    if not ts:
        return None
    try:
        if isinstance(ts, (int, float)):
            d = dt.datetime.fromtimestamp(ts / (1000 if ts > 1e11 else 1), dt.timezone.utc)
        else:
            # Lambda usa '2024-01-01T00:00:00.000+0000': Python 3.9 (macOS) no acepta '+0000' ni la Z.
            txt = str(ts).replace('Z', '+00:00')
            if len(txt) > 5 and txt[-5] in '+-' and txt[-3] != ':':
                txt = txt[:-2] + ':' + txt[-2:]
            d = dt.datetime.fromisoformat(txt)
            if d.tzinfo is None:
                d = d.replace(tzinfo=dt.timezone.utc)
        return (NOW - d).days
    except ValueError:
        return None


def mb(b):
    return f'{(b or 0) / 1_048_576:.1f} MB'


def scan_region(region):
    rows = []
    add = lambda svc, typ, rid, proj, detail, signal='OK': rows.append((region, svc, typ, rid, proj, detail, signal))

    # --- EC2: instancias, volúmenes, snapshots, IPs elásticas, NAT, endpoints
    r = aws('ec2', 'describe-instances', region=region) or {}
    for res in r.get('Reservations', []):
        for i in res.get('Instances', []):
            st = i['State']['Name']
            if st == 'terminated':
                continue
            add('ec2', 'instance', i['InstanceId'], project(i.get('Tags')), f"{i.get('InstanceType')} {st}, lanzada hace {age_days(i.get('LaunchTime'))} d",
                'SIN_USO' if st == 'stopped' else 'COSTO')
    for v in (aws('ec2', 'describe-volumes', region=region) or {}).get('Volumes', []):
        free = v['State'] == 'available'
        add('ec2', 'ebs-volume', v['VolumeId'], project(v.get('Tags')), f"{v['Size']} GiB {v['VolumeType']} {v['State']}", 'HUERFANO' if free else 'OK')
    for s in (aws('ec2', 'describe-snapshots', '--owner-ids', 'self', region=region) or {}).get('Snapshots', []):
        d = age_days(s.get('StartTime'))
        add('ec2', 'ebs-snapshot', s['SnapshotId'], project(s.get('Tags')), f"{s['VolumeSize']} GiB, hace {d} d", 'SIN_USO' if (d or 0) > 90 else 'OK')
    for a in (aws('ec2', 'describe-addresses', region=region) or {}).get('Addresses', []):
        add('ec2', 'elastic-ip', a.get('PublicIp'), project(a.get('Tags')), 'asociada' if a.get('AssociationId') else 'SIN asociar (cobra por hora)',
            'OK' if a.get('AssociationId') else 'HUERFANO')
    for n in (aws('ec2', 'describe-nat-gateways', region=region) or {}).get('NatGateways', []):
        if n['State'] in ('deleted', 'deleting'):
            continue
        out = metric_sum(region, 'AWS/NATGateway', 'BytesOutToDestination', {'NatGatewayId': n['NatGatewayId']})
        add('ec2', 'nat-gateway', n['NatGatewayId'], project(n.get('Tags')), f"{n['State']}, {mb(out)} enviados en {DAYS} d (~USD 32/mes)",
            'SIN_USO' if not out else 'COSTO')
    for e in (aws('ec2', 'describe-vpc-endpoints', region=region) or {}).get('VpcEndpoints', []):
        if e.get('VpcEndpointType') == 'Interface':
            add('ec2', 'vpc-endpoint', e['VpcEndpointId'], project(e.get('Tags')), f"{e.get('ServiceName')} (interface, ~USD 7/mes por zona)", 'COSTO')
    for v in (aws('ec2', 'describe-vpcs', region=region) or {}).get('Vpcs', []):
        if not v.get('IsDefault'):
            add('ec2', 'vpc', v['VpcId'], project(v.get('Tags')), v.get('CidrBlock', ''), 'OK')

    # --- Balanceadores, EKS, ECS, RDS, ElastiCache, OpenSearch
    for lb in (aws('elbv2', 'describe-load-balancers', region=region) or {}).get('LoadBalancers', []):
        add('elb', lb['Type'], lb['LoadBalancerName'], '', f"{lb['State']['Code']}, hace {age_days(lb.get('CreatedTime'))} d (~USD 16+/mes)", 'COSTO')
    for lb in (aws('elb', 'describe-load-balancers', region=region) or {}).get('LoadBalancerDescriptions', []):
        add('elb', 'classic', lb['LoadBalancerName'], '', f"{len(lb.get('Instances', []))} instancias", 'SIN_USO' if not lb.get('Instances') else 'COSTO')
    for c in (aws('eks', 'list-clusters', region=region) or {}).get('clusters', []):
        d = (aws('eks', 'describe-cluster', '--name', c, region=region) or {}).get('cluster', {})
        ngs = (aws('eks', 'list-nodegroups', '--cluster-name', c, region=region) or {}).get('nodegroups', [])
        add('eks', 'cluster', c, project(d.get('tags')), f"{d.get('status')}, v{d.get('version')}, {len(ngs)} nodegroups (~USD 73/mes solo el plano de control)", 'COSTO')
    for c in (aws('ecs', 'list-clusters', region=region) or {}).get('clusterArns', []):
        add('ecs', 'cluster', c.split('/')[-1], '', '', 'OK')
    for db in (aws('rds', 'describe-db-instances', region=region) or {}).get('DBInstances', []):
        add('rds', 'instance', db['DBInstanceIdentifier'], project(db.get('TagList')), f"{db['DBInstanceClass']} {db['Engine']} {db['DBInstanceStatus']}",
            'SIN_USO' if db['DBInstanceStatus'] == 'stopped' else 'COSTO')
    for db in (aws('rds', 'describe-db-clusters', region=region) or {}).get('DBClusters', []):
        add('rds', 'cluster', db['DBClusterIdentifier'], project(db.get('TagList')), f"{db['Engine']} {db['Status']}", 'COSTO')
    for c in (aws('elasticache', 'describe-cache-clusters', region=region) or {}).get('CacheClusters', []):
        add('elasticache', 'cluster', c['CacheClusterId'], '', f"{c['CacheNodeType']} {c['CacheClusterStatus']}", 'COSTO')
    for d in (aws('opensearch', 'list-domain-names', region=region) or {}).get('DomainNames', []):
        add('opensearch', 'domain', d['DomainName'], '', '', 'COSTO')

    # --- DynamoDB: tamaño, ítems y lectura/escritura de los últimos 30 días
    names, token = [], None
    while True:
        r = aws('dynamodb', 'list-tables', *(['--starting-token', token] if token else []), region=region) or {}
        names += r.get('TableNames', [])
        token = r.get('NextToken')
        if not token:
            break
    def table(name):
        t = (aws('dynamodb', 'describe-table', '--table-name', name, region=region) or {}).get('Table', {})
        mode = (t.get('BillingModeSummary') or {}).get('BillingMode', 'PROVISIONED')
        reads = metric_sum(region, 'AWS/DynamoDB', 'ConsumedReadCapacityUnits', {'TableName': name})
        writes = metric_sum(region, 'AWS/DynamoDB', 'ConsumedWriteCapacityUnits', {'TableName': name})
        tg = (aws('dynamodb', 'list-tags-of-resource', '--resource-arn', t.get('TableArn', ''), region=region) or {}).get('Tags') if t.get('TableArn') else None
        used = (reads or 0) + (writes or 0)
        return ('dynamodb', 'table', name, project(tg), f"{mode}, {t.get('ItemCount', 0)} ítems, {mb(t.get('TableSizeBytes'))}, creada hace {age_days(t.get('CreationDateTime'))} d, {int(used)} unidades usadas en {DAYS} d",
            'SIN_USO' if used == 0 else 'OK')
    if names:
        print(f'  {region}: revisando {len(names)} tablas de DynamoDB...', flush=True)
    with cf.ThreadPoolExecutor(max_workers=10) as ex:
        for row in ex.map(table, names):
            add(*row)

    # --- Lambda: invocaciones de los últimos 30 días
    fns, token = [], None
    while True:
        r = aws('lambda', 'list-functions', *(['--starting-token', token] if token else []), region=region) or {}
        fns += r.get('Functions', [])
        token = r.get('NextMarker') or r.get('NextToken')
        if not token:
            break
    def function(f):
        inv = metric_sum(region, 'AWS/Lambda', 'Invocations', {'FunctionName': f['FunctionName']})
        tg = (aws('lambda', 'list-tags', '--resource', f['FunctionArn'], region=region) or {}).get('Tags')
        return ('lambda', 'function', f['FunctionName'], project(tg), f"{f.get('Runtime', 'contenedor')}, modificada hace {age_days(f.get('LastModified'))} d, {int(inv or 0)} invocaciones en {DAYS} d",
            'SIN_USO' if not inv else 'OK')
    with cf.ThreadPoolExecutor(max_workers=10) as ex:
        for row in ex.map(function, fns):
            add(*row)

    # --- Logs: tamaño y vencimiento
    groups, token = [], None
    while True:
        r = aws('logs', 'describe-log-groups', *(['--starting-token', token] if token else []), region=region) or {}
        groups += r.get('logGroups', [])
        token = r.get('nextToken')
        if not token:
            break
    for g in groups:
        size = g.get('storedBytes', 0)
        never = 'retentionInDays' not in g
        orphan = g['logGroupName'].startswith('/aws/lambda/') and g['logGroupName'].split('/')[-1] not in {f['FunctionName'] for f in fns}
        add('logs', 'log-group', g['logGroupName'], '', f"{mb(size)}, {'sin vencimiento' if never else str(g['retentionInDays']) + ' d'}{', su Lambda ya no existe' if orphan else ''}",
            'HUERFANO' if orphan else ('COSTO' if size > 1_073_741_824 else 'OK'))

    # --- Cognito, AppSync, API Gateway, Amplify, CloudFormation, ECR, Secrets, KMS, Scheduler
    for p in (aws('cognito-idp', 'list-user-pools', '--max-results', '60', region=region) or {}).get('UserPools', []):
        d = (aws('cognito-idp', 'describe-user-pool', '--user-pool-id', p['Id'], region=region) or {}).get('UserPool', {})
        n = d.get('EstimatedNumberOfUsers', 0)
        add('cognito', 'user-pool', f"{p['Name']} ({p['Id']})", project(d.get('UserPoolTags')), f"{n} usuarios, modificado hace {age_days(d.get('LastModifiedDate'))} d", 'SIN_USO' if not n else 'OK')
    for a in (aws('appsync', 'list-graphql-apis', region=region) or {}).get('graphqlApis', []):
        add('appsync', 'api', f"{a['name']} ({a['apiId']})", project(a.get('tags')), '', 'OK')
    for a in (aws('apigateway', 'get-rest-apis', region=region) or {}).get('items', []):
        add('apigateway', 'rest', f"{a['name']} ({a['id']})", project(a.get('tags')), f"hace {age_days(a.get('createdDate'))} d", 'OK')
    for a in (aws('apigatewayv2', 'get-apis', region=region) or {}).get('Items', []):
        add('apigateway', a.get('ProtocolType', 'http').lower(), f"{a['Name']} ({a['ApiId']})", project(a.get('Tags')), '', 'OK')
    for a in (aws('amplify', 'list-apps', region=region) or {}).get('apps', []):
        add('amplify', 'app', f"{a['name']} ({a['appId']})", project(a.get('tags')), a.get('defaultDomain', ''), 'OK')
    for s in (aws('cloudformation', 'list-stacks', region=region) or {}).get('StackSummaries', []):
        st = s['StackStatus']
        if st == 'DELETE_COMPLETE' or s.get('ParentId'):
            continue
        broken = st.endswith('FAILED') or st in ('ROLLBACK_COMPLETE', 'UPDATE_ROLLBACK_COMPLETE')
        add('cloudformation', 'stack', s['StackName'], '', f"{st}, actualizada hace {age_days(s.get('LastUpdatedTime') or s.get('CreationTime'))} d", 'ROTO' if broken else 'OK')
    for repo in (aws('ecr', 'describe-repositories', region=region) or {}).get('repositories', []):
        imgs = (aws('ecr', 'describe-images', '--repository-name', repo['repositoryName'], region=region) or {}).get('imageDetails', [])
        size = sum(i.get('imageSizeInBytes', 0) for i in imgs)
        add('ecr', 'repository', repo['repositoryName'], '', f"{len(imgs)} imágenes, {mb(size)}", 'COSTO' if size > 500 * 1_048_576 else 'OK')
    for s in (aws('secretsmanager', 'list-secrets', region=region) or {}).get('SecretList', []):
        d = age_days(s.get('LastAccessedDate'))
        add('secretsmanager', 'secret', s['Name'], project(s.get('Tags')), f"último acceso hace {d} d (USD 0.40/mes)", 'SIN_USO' if d is None or d > 90 else 'OK')
    for k in (aws('kms', 'list-keys', region=region) or {}).get('Keys', []):
        m = (aws('kms', 'describe-key', '--key-id', k['KeyId'], region=region) or {}).get('KeyMetadata', {})
        if m.get('KeyManager') == 'CUSTOMER' and m.get('KeyState') == 'Enabled':
            add('kms', 'key', k['KeyId'], '', f"{m.get('Description') or 'sin descripción'} (USD 1/mes)", 'COSTO')
    for s in (aws('scheduler', 'list-schedules', region=region) or {}).get('Schedules', []):
        add('scheduler', 'schedule', s['Name'], '', s.get('State', ''), 'OK')
    return rows


def global_rows():
    rows = []
    add = lambda svc, typ, rid, proj, detail, signal='OK': rows.append(('global', svc, typ, rid, proj, detail, signal))
    for b in (aws('s3api', 'list-buckets') or {}).get('Buckets', []):
        name = b['Name']
        loc = (aws('s3api', 'get-bucket-location', '--bucket', name) or {}).get('LocationConstraint') or 'us-east-1'
        size = metric_sum(loc, 'AWS/S3', 'BucketSizeBytes', {'BucketName': name, 'StorageType': 'StandardStorage'}, stat='Maximum', period=86400 * 3)
        objs = metric_sum(loc, 'AWS/S3', 'NumberOfObjects', {'BucketName': name, 'StorageType': 'AllStorageTypes'}, stat='Maximum', period=86400 * 3)
        tg = (aws('s3api', 'get-bucket-tagging', '--bucket', name) or {}).get('TagSet')
        add('s3', f'bucket ({loc})', name, project(tg), f"{mb(size)}, {int(objs or 0)} objetos, creado hace {age_days(b.get('CreationDate'))} d",
            'SIN_USO' if not objs else ('COSTO' if (size or 0) > 5 * 1_073_741_824 else 'OK'))
    for z in (aws('route53', 'list-hosted-zones') or {}).get('HostedZones', []):
        add('route53', 'hosted-zone', z['Name'], '', f"{z.get('ResourceRecordSetCount')} registros (USD 0.50/mes)", 'COSTO')
    for r in (aws('iam', 'list-users') or {}).get('Users', []):
        keys = (aws('iam', 'list-access-keys', '--user-name', r['UserName']) or {}).get('AccessKeyMetadata', [])
        for k in keys:
            last = (aws('iam', 'get-access-key-last-used', '--access-key-id', k['AccessKeyId']) or {}).get('AccessKeyLastUsed', {}).get('LastUsedDate')
            d = age_days(last)
            add('iam', 'access-key', f"{r['UserName']} …{k['AccessKeyId'][-4:]}", '', f"{k['Status']}, creada hace {age_days(k.get('CreateDate'))} d, último uso: {f'hace {d} d' if d is not None else 'nunca'}",
                'SIN_USO' if k['Status'] == 'Active' and (d is None or d > 90) else 'OK')
    return rows


def costs():
    """Costo de los últimos 30 días por servicio y por región (Cost Explorer: USD 0.01 por consulta, 2 consultas)."""
    period = f"Start={(NOW - dt.timedelta(days=DAYS)).date()},End={NOW.date()}"
    out = {}
    for dim in ('SERVICE', 'REGION'):
        r = aws('ce', 'get-cost-and-usage', '--time-period', period, '--granularity', 'MONTHLY', '--metrics', 'UnblendedCost', '--group-by', f'Type=DIMENSION,Key={dim}', region='us-east-1')
        acc = {}
        for res in (r or {}).get('ResultsByTime', []):
            for g in res.get('Groups', []):
                acc[g['Keys'][0]] = acc.get(g['Keys'][0], 0) + float(g['Metrics']['UnblendedCost']['Amount'])
        out[dim] = sorted(((k, v) for k, v in acc.items() if v >= 0.01), key=lambda x: -x[1])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--regions', help='lista separada por comas (por defecto, todas las habilitadas)')
    ap.add_argument('--no-cost', action='store_true', help='no consultar Cost Explorer')
    args = ap.parse_args()

    ident = aws('sts', 'get-caller-identity')
    if not ident:
        sys.exit('No hay sesión de AWS. Pruebe: AWS_PROFILE=experiment aws sts get-caller-identity')
    account = ident['Account']
    print(f"Cuenta {account} ({ident['Arn']}). Solo lectura.")
    regions = args.regions.split(',') if args.regions else [r['RegionName'] for r in (aws('ec2', 'describe-regions', region='us-east-1') or {}).get('Regions', [])]
    print(f"Regiones: {', '.join(regions)}. Esto tarda unos minutos...")

    rows = []
    with cf.ThreadPoolExecutor(max_workers=6) as ex:
        futs = {ex.submit(scan_region, r): r for r in regions}
        futs[ex.submit(global_rows)] = 'global'
        for f in cf.as_completed(futs):
            try:
                got = f.result()
            except Exception as e:  # una región con error no detiene las demás
                print(f"  {futs[f]}: error {e}")
                continue
            rows += got
            print(f"  {futs[f]}: {len(got)} recursos")

    path = f"aws-inventory-{account}-{NOW.date()}.tsv"
    with open(path, 'w') as fh:
        fh.write('region\tservicio\ttipo\tid\tproyecto/etiqueta\tdetalle\tsenal\n')
        for r in sorted(rows):
            fh.write('\t'.join(str(x).replace('\t', ' ') for x in r) + '\n')

    if not args.no_cost:
        c = costs()
        print(f"\n== Costo de los últimos {DAYS} días por servicio (USD)")
        for k, v in c['SERVICE'][:20]:
            print(f"  {v:9.2f}  {k}")
        print(f"\n== Por región (USD)")
        for k, v in c['REGION'][:15]:
            print(f"  {v:9.2f}  {k}")

    by_region = {}
    for r in rows:
        by_region.setdefault(r[0], 0)
        by_region[r[0]] += 1
    print("\n== Recursos por región: " + ', '.join(f"{k} {v}" for k, v in sorted(by_region.items(), key=lambda x: -x[1])))
    for sig, title in (('HUERFANO', 'Huérfanos (no los usa nada)'), ('ROTO', 'Pilas rotas'), ('SIN_USO', f'Sin uso en {DAYS} días'), ('COSTO', 'Cobran de forma fija (revisar si se usan)')):
        sel = [r for r in rows if r[6] == sig]
        print(f"\n== {title}: {len(sel)}")
        for r in sorted(sel)[:60]:
            print(f"  {r[0]:14} {r[1]:13} {r[3][:60]:60} {r[4][:28]:28} {r[5][:90]}")
        if len(sel) > 60:
            print(f"  ... y {len(sel) - 60} más en {path}")
    print(f"\nDetalle completo: {path}  (no lo suba a git: tiene el número de cuenta)")


if __name__ == '__main__':
    main()
