/**
 * LocalStack-only smoke section: the IAM path.
 *
 * Why it exists: LocalStack's AppSync (GraphQL) rejects a Cognito JWT on any field that also carries
 * `@aws_iam` (IncompleteSignatureException), instead of falling back to the user-pool mode as real
 * AppSync does. Amplify puts `@aws_iam` on every model and operation because our Lambdas reach Data
 * with IAM, so in LocalStack NO user (Cognito) operation can run. Reproduction in docs/LOCALSTACK.md.
 *
 * Measured on LocalStack 2026.10.7: the same applies to SigV4. A field with several auth directives
 * accepts NEITHER a Cognito JWT NOR a valid SigV4 request; single-directive fields work. LocalStack
 * appears to require ALL listed modes instead of ANY. So the Lambdas' IAM path is blocked too.
 *
 * What this section does: infrastructure checks that can run, a SigV4 probe that detects the
 * divergence, and (only if the probe passes, i.e. a fixed LocalStack) the full IAM-path tests:
 * seed DynamoDB, invoke the real Lambdas, check DoseEvent/Alert/CallLog. Field-level auth for users
 * is never validated here; that needs real AWS.
 */
import { randomUUID } from 'node:crypto';
import { DynamoDBClient, ListTablesCommand } from '@aws-sdk/client-dynamodb';
import { GetScheduleCommand, ListSchedulesCommand, SchedulerClient } from '@aws-sdk/client-scheduler';
import { SignatureV4 } from '@smithy/signature-v4';
import { Sha256 } from '@aws-crypto/sha256-js';
import { DynamoDBDocumentClient, PutCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';
import { InvokeCommand, LambdaClient, ListFunctionsCommand } from '@aws-sdk/client-lambda';
import { PutParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { hhmmMx, mxLocalToUtc, mxNow } from '../amplify/functions/shared/time';

type Status = 'PASS' | 'FAIL' | 'WARN' | 'SKIP';
type Recorder = (name: string, status: Status, detail?: string) => void;

const errText = (e: unknown) => (e instanceof Error ? e.message : JSON.stringify(e));

/** Does LocalStack reject a Cognito JWT on an @aws_iam field? (the divergence described above) */
export async function cognitoBlockedByIamDirective(url: string, idToken: string): Promise<{ blocked: boolean; detail: string }> {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: idToken },
    body: JSON.stringify({ query: 'query { listCareCircles(limit: 1) { items { id } } }' }),
  });
  const text = await r.text();
  return { blocked: /IncompleteSignatureException/.test(text), detail: `${r.status} ${text.slice(0, 120)}` };
}

export async function runIamPath(outputs: { data: { url: string } }, record: Recorder) {
  const check = (name: string, ok: boolean, detail = '') => record(name, ok ? 'PASS' : 'FAIL', detail);
  const apiId = outputs.data.url.split('/').pop()!;
  const table = (model: string) => `${model}-${apiId}-NONE`;
  const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const lambda = new LambdaClient({});
  const now = new Date();
  const iso = now.toISOString();

  const fns = (await lambda.send(new ListFunctionsCommand({ MaxItems: 200 }))).Functions ?? [];
  const fn = (part: string) => fns.find((f) => f.FunctionName?.toLowerCase().includes(part))?.FunctionName;
  const invoke = async (name: string | undefined, payload: unknown) => {
    if (!name) throw new Error('Lambda not found');
    const r = await lambda.send(new InvokeCommand({ FunctionName: name, Payload: Buffer.from(JSON.stringify(payload)) }));
    const body = r.Payload ? JSON.parse(Buffer.from(r.Payload).toString() || 'null') : null;
    if (r.FunctionError) throw new Error(`${r.FunctionError}: ${JSON.stringify(body).slice(0, 300)}`);
    return body;
  };
  const put = (model: string, item: { [k: string]: unknown }) => {
    const full = { id: randomUUID(), __typename: model, createdAt: iso, updatedAt: iso, ...item };
    return ddb.send(new PutCommand({ TableName: table(model), Item: full })).then(() => full);
  };
  const scan = async (model: string, elderId: string) =>
    ((await ddb.send(new ScanCommand({ TableName: table(model) }))).Items ?? []).filter((i) => i.elderId === elderId);

  // --- Infrastructure that LocalStack can show --------------------------------------------
  const tables = (await new DynamoDBClient({}).send(new ListTablesCommand({}))).TableNames ?? [];
  const appTables = tables.filter((t) => t.endsWith(`-${apiId}-NONE`));
  // One table per model in amplify/data/resource.ts (23 as of the BackupContact and CareCoverage models). Update with new models.
  const EXPECTED_TABLES = 23;
  check(`[infra] One DynamoDB table per model (${EXPECTED_TABLES})`, appTables.length === EXPECTED_TABLES, `${appTables.length} tables`);
  const appFns = ['checkdoses', 'parseprescription', 'voicebrain', 'speak', 'alexahandler', 'mediaurl', 'freebooks', 'phonebridge', 'phoneauthorizer'];
  const missing = appFns.filter((p) => !fn(p));
  check('[infra] The app Lambdas are deployed', missing.length === 0, missing.length ? `missing: ${missing.join(', ')}` : `${appFns.length} found`);
  const sch = new SchedulerClient({});
  const schName = (await sch.send(new ListSchedulesCommand({}))).Schedules?.find((x) => /checkdoses/i.test(x.Name ?? ''))?.Name;
  const schedule0 = schName ? await sch.send(new GetScheduleCommand({ Name: schName })) : undefined;
  check('[infra] check-doses runs every 15 minutes (EventBridge Scheduler)', schedule0?.ScheduleExpression === 'cron(*/15 * * * ? *)' && schedule0.State === 'ENABLED' && /checkdoses/i.test(schedule0.Target?.Arn ?? ''), `${schedule0?.ScheduleExpression} ${schedule0?.State}`);

  // --- Seed (as if FAMILY had created it) ---------------------------------------------------
  const F = ['fam-sub::fam-user'];
  const C = ['care-sub::care-user'];
  const circle = await put('CareCircle', { name: 'Smoke circle', familyMembers: F, caregiverMembers: C });
  const elder = await put('Elder', { careCircleId: circle.id, name: 'Zulemom', birthYear: 1940, familyMembers: F, caregiverMembers: C });
  const ymd = mxNow(now).ymd;
  const target = new Date(now.getTime() + 10 * 60_000);
  if (mxNow(target).ymd !== ymd) throw new Error('Too close to midnight in CDMX; retry in 15 minutes.');
  const schedule = hhmmMx(target);
  const med = await put('Medication', {
    careCircleId: circle.id, elderId: elder.id, name: 'Losartán', dose: '50 mg', schedule: [schedule], active: true,
    familyMembers: F, caregiverMembers: C, createdAt: new Date(now.getTime() - 60 * 60_000).toISOString(),
  });
  record('[IAM path] Seed CareCircle, Elder "Zulemom", Medication in DynamoDB', 'PASS', `schedule ${schedule} CDMX`);

  // --- Is the IAM path itself usable in this LocalStack? -------------------------------------
  const url = new URL(outputs.data.url);
  const signer = new SignatureV4({ service: 'appsync', region: process.env.AWS_REGION ?? 'us-east-1', sha256: Sha256, credentials: { accessKeyId: 'test', secretAccessKey: 'test' } });
  const body = JSON.stringify({ query: `query { getElder(id: "${elder.id}") { id name } }` });
  const signed = await signer.sign({ method: 'POST', protocol: url.protocol, hostname: url.hostname, port: Number(url.port), path: url.pathname, headers: { host: url.host, 'content-type': 'application/json' }, body });
  const probeText = await (await fetch(outputs.data.url, { method: 'POST', headers: signed.headers as { [k: string]: string }, body })).text();
  if (!/"name":\s*"Zulemom"/.test(probeText)) {
    const why = `LocalStack AppSync also rejects a valid SigV4 request on fields with several auth directives (${probeText.slice(0, 70)}…). Real AppSync accepts it. See docs/LOCALSTACK.md.`;
    for (const name of [
      '[IAM path] check-doses creates the PENDING dose, CDMX hour stored in UTC',
      '[IAM path] check-doses copies the field-protected member lists',
      '[IAM path] voiceBrain "ya me tomé la pastilla" -> DoseEvent TAKEN',
      '[IAM path] voiceBrain "me duele mucho el pecho" -> Alert URGENT with inherited members',
      '[IAM path] resolveCaller (known and unknown numbers) and logCall with INFO alert',
      '[IAM path] phone-bridge rejects a Cognito user outside the circle',
      '[AppSync] Phone bridge token through the Lambda authorizer',
    ]) record(name, 'SKIP', why);
    // The fix made in this session can still be observed: the Data error now surfaces.
    try {
      await invoke(fn('checkdoses'), {});
      record('[fix] check-doses reports the Data error instead of "0 doses"', 'FAIL', 'it returned normally');
    } catch (e) {
      check('[fix] check-doses reports the Data error instead of "0 doses"', /Data error \(Medication\.list\)/.test(errText(e)), errText(e).slice(0, 160));
    }
    await bedrockSection(record);
    return;
  }

  // --- check-doses: reads Medication and creates DoseEvent through AppSync with IAM -----------
  try {
    const out = await invoke(fn('checkdoses'), {});
    void out;
    const doses = (await scan('DoseEvent', elder.id)).filter((d) => d.medicationId === med.id);
    const expected = mxLocalToUtc(ymd, schedule).toISOString();
    const d = doses[0];
    check('[IAM path] check-doses creates the PENDING dose, CDMX hour stored in UTC', doses.length === 1 && d.status === 'PENDING' && new Date(d.scheduledAt).toISOString() === expected, `expected ${expected}, got ${d?.scheduledAt} (${doses.length} doses)`);
    check('[IAM path] check-doses copies the field-protected member lists to the DoseEvent', JSON.stringify(d?.familyMembers) === JSON.stringify(F) && JSON.stringify(d?.caregiverMembers) === JSON.stringify(C), JSON.stringify(d?.familyMembers));
  } catch (e) {
    record('[IAM path] check-doses', 'FAIL', errText(e));
  }

  // --- voiceBrain invoked directly (Alexa path: no Cognito identity) --------------------------
  const brain = fn('voicebrain');
  try {
    const take = await invoke(brain, { elderId: elder.id, utterance: 'ya me tomé la pastilla', channel: 'alexa', locale: 'es-MX' });
    const dose = (await scan('DoseEvent', elder.id)).find((d) => d.medicationId === med.id);
    check('[IAM path] voiceBrain "ya me tomé la pastilla" -> DoseEvent TAKEN', take?.intent === 'CONFIRM_DOSE' && dose?.status === 'TAKEN', `${take?.intent} / ${dose?.status} / ${take?.replyText}`);
    const pain = await invoke(brain, { elderId: elder.id, utterance: 'me duele mucho el pecho', channel: 'alexa', locale: 'es-MX' });
    const urgent = (await scan('Alert', elder.id)).find((a) => a.severity === 'URGENT');
    check('[IAM path] voiceBrain "me duele mucho el pecho" -> Alert URGENT', pain?.intent === 'REPORT_SYMPTOM' && !!urgent, `${pain?.intent} / ${urgent?.reason ?? 'no URGENT alert'}`);
    check('[IAM path] The URGENT alert inherits the member lists', JSON.stringify(urgent?.familyMembers) === JSON.stringify(F) && JSON.stringify(urgent?.caregiverMembers) === JSON.stringify(C));
  } catch (e) {
    record('[IAM path] voiceBrain', 'FAIL', errText(e));
  }

  // --- phone-bridge invoked as AppSync would with the Lambda authorizer -----------------------
  const bridge = fn('phonebridge');
  try {
    await put('PhoneContact', { careCircleId: circle.id, elderId: elder.id, name: 'Alejandro', relationship: 'hijo', phoneE164: '+525512345678', allowlisted: true, familyMembers: F, caregiverMembers: C });
    const asBridge = (fieldName: string, args: { [k: string]: unknown }) => ({ arguments: { elderId: elder.id, ...args }, identity: { resolverContext: { bridge: 'true' } }, info: { fieldName } });
    const known = await invoke(bridge, asBridge('resolveCaller', { phone: '5512345678' }));
    check('[IAM path] resolveCaller recognizes Alejandro from a 10-digit national number', known?.known === true && known?.name === 'Alejandro', JSON.stringify(known));
    const unknown = await invoke(bridge, asBridge('resolveCaller', { phone: '5599999999' }));
    check('[IAM path] resolveCaller returns RING_TABLET_UNKNOWN for an unknown number', unknown?.policy === 'RING_TABLET_UNKNOWN', JSON.stringify(unknown));
    await invoke(bridge, asBridge('logCall', { direction: 'IN', fromNumber: '5599999999', status: 'MISSED', durationSec: 0 }));
    const calls = await scan('CallLog', elder.id);
    const info = (await scan('Alert', elder.id)).find((a) => a.severity === 'INFO' && /desconocido/i.test(String(a.reason)));
    check('[IAM path] logCall records the call and raises an INFO alert for an unknown number', calls.length === 1 && calls[0].status === 'MISSED' && !!info, `${calls.length} calls, alert: ${info?.reason ?? 'none'}`);
    let denied = false;
    try {
      await invoke(bridge, { arguments: { elderId: elder.id, phone: '5512345678' }, identity: { sub: 'x', username: 'intruder' }, info: { fieldName: 'resolveCaller' } });
    } catch (e) {
      denied = /No autorizado/.test(errText(e));
    }
    check('[IAM path] phone-bridge rejects a Cognito user who is not in the circle', denied);
  } catch (e) {
    record('[IAM path] phone-bridge', 'FAIL', errText(e));
  }

  // --- Lambda authorizer end to end through AppSync -------------------------------------------
  try {
    const token = `smoke-${randomUUID()}-${randomUUID()}`; // LocalStack only; never a real secret
    await new SSMClient({}).send(new PutParameterCommand({ Name: '/zulemom-care/phone-bridge-token', Type: 'SecureString', Value: token, Overwrite: true }));
    const call = async (auth: string) => {
      const r = await fetch(outputs.data.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: auth },
        body: JSON.stringify({ query: 'query($e: ID!, $p: String) { resolveCaller(elderId: $e, phone: $p) { known name policy } }', variables: { e: elder.id, p: '5512345678' } }),
      });
      return `${r.status} ${(await r.text()).slice(0, 160)}`;
    };
    const good = await call(token);
    const bad = await call('wrong-token-wrong-token-wrong-token');
    if (/IncompleteSignatureException/.test(good)) {
      record('[AppSync] Phone bridge token through the Lambda authorizer', 'SKIP', 'Same LocalStack divergence: the field also carries @aws_iam, so the non-JWT token is treated as a SigV4 header.');
    } else {
      check('[AppSync] Phone bridge with the correct token resolves the caller', /"name":\s*"Alejandro"/.test(good), good);
      check('[AppSync] Phone bridge with a wrong token is rejected', !/"name":\s*"Alejandro"/.test(bad), bad);
    }
  } catch (e) {
    record('[AppSync] Phone bridge token through the Lambda authorizer', 'FAIL', errText(e));
  }

  await bedrockSection(record);
}

/**
 * Bedrock in LocalStack. Measured on 2026.10.7: its model catalog (77 models) has no Amazon Nova, so
 * both the inference profile our code uses (`us.amazon.nova-lite-v1:0`) and the base ID are rejected
 * as invalid, although both are valid on real AWS. Models it does list would still need a local
 * inference backend (Ollama or an OpenAI-compatible proxy, see LocalStack docs) to answer.
 * Never reported as PASS: an emulated answer is not the real model.
 */
async function bedrockSection(record: Recorder) {
  const br = new BedrockRuntimeClient({});
  for (const [label, modelId] of [['inference profile used by the app', 'us.amazon.nova-lite-v1:0'], ['base model ID', 'amazon.nova-lite-v1:0']] as const) {
    try {
      const r = await br.send(
        new ConverseCommand({ modelId, messages: [{ role: 'user', content: [{ text: 'Resume en una frase: Zulemom comió.' }] }], inferenceConfig: { maxTokens: 40 } }),
        { abortSignal: AbortSignal.timeout(25_000) },
      );
      record(`[Bedrock] Converse ${modelId} (${label})`, 'WARN', `emulated answer, not the real model: "${(r.output?.message?.content?.[0]?.text ?? '').slice(0, 80)}"`);
    } catch (e) {
      const m = errText(e);
      const why = /model identifier is invalid/i.test(m)
        ? 'not in LocalStack\'s Bedrock model catalog (77 models, no Nova; it is a valid ID on real AWS)'
        : /aborted|timeout|session closed/i.test(m)
          ? 'no answer within 25 s: LocalStack Bedrock needs a local inference backend (Ollama or an OpenAI-compatible proxy), not configured here'
          : m.slice(0, 120);
      record(`[Bedrock] Converse ${modelId} (${label})`, 'SKIP', why);
    }
  }
}
