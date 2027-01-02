/**
 * Prueba de humo contra un sandbox YA desplegado (lee amplify_outputs.json).
 * No despliega nada. Crea usuarios de prueba, datos de prueba y los usuarios se borran al terminar
 * (KEEP_USERS=1 para conservarlos). Los datos de prueba quedan en el sandbox y desaparecen con él.
 * Credenciales de AWS: variables de entorno (ver scripts/smoke-sandbox.sh).
 *
 * TARGET=aws (por defecto) o TARGET=localstack. Con LocalStack, las secciones cuyo servicio no está
 * licenciado o no existe en LocalStack se marcan SKIP (no cuentan como aprobadas). Código de salida:
 * 0 = todo lo que corrió pasó, 1 = hubo fallos, 2 = no se pudo validar nada (todo SKIP).
 */
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Amplify } from 'aws-amplify';
import { parseAmplifyConfig } from 'aws-amplify/utils';
import { fetchAuthSession, signIn, signOut } from 'aws-amplify/auth';
import { generateClient } from 'aws-amplify/data';
import { LambdaClient, InvokeCommand, ListFunctionsCommand } from '@aws-sdk/client-lambda';
import {
  AdminAddUserToGroupCommand,
  AdminCreateUserCommand,
  AdminDeleteUserCommand,
  AdminSetUserPasswordCommand,
  ListUserPoolsCommand,
  CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';
import type { Schema } from '../amplify/data/resource';
import { hhmmMx, mxLocalToUtc, mxNow } from '../amplify/functions/shared/time';
import { cognitoBlockedByIamDirective, runIamPath } from './smoke-localstack-iam';

const TARGET = process.env.TARGET ?? process.env.ZULEMOM_TARGET ?? 'aws';
const LOCAL = TARGET === 'localstack';
if (LOCAL && !/localhost|127\.0\.0\.1|localstack/.test(process.env.AWS_ENDPOINT_URL ?? '')) {
  console.error('TARGET=localstack exige AWS_ENDPOINT_URL apuntando a LocalStack (source scripts/localstack-env.sh).');
  process.exit(2);
}
const outputs = existsSync('amplify_outputs.json') ? JSON.parse(readFileSync('amplify_outputs.json', 'utf8')) : null;
if (outputs) {
  const cfg = parseAmplifyConfig(outputs);
  // Con LocalStack, Amplify arma los endpoints de Cognito a partir de la región (AWS real): hay que redirigirlos.
  // nosemgrep: insecure-object-assign -- script local de prueba; solo copia la URL de LocalStack de una variable de entorno propia.
  if (LOCAL && cfg.Auth) Object.assign(cfg.Auth.Cognito, { userPoolEndpoint: process.env.AWS_ENDPOINT_URL, identityPoolEndpoint: process.env.AWS_ENDPOINT_URL });
  Amplify.configure(cfg);
}
const region: string = outputs?.auth?.aws_region ?? 'us-east-1';
const poolId: string = outputs?.auth?.user_pool_id ?? '';
const client = generateClient<Schema>({ authMode: 'userPool' });
const cognito = new CognitoIdentityProviderClient({ region });
const lambda = new LambdaClient({ region });

type Result = { name: string; status: 'PASS' | 'FAIL' | 'WARN' | 'SKIP'; detail?: string };
const results: Result[] = [];
const record = (name: string, status: Result['status'], detail = '') => {
  results.push({ name, status, detail });
  console.log(`${status.padEnd(4)} ${name}${detail ? `: ${detail}` : ''}`);
};
const check = (name: string, ok: boolean, detail = '') => record(name, ok ? 'PASS' : 'FAIL', detail);
const errText = (e: unknown) => (e instanceof Error ? e.message : JSON.stringify(e));
/** Ejecuta una operación del cliente; devuelve data y el texto de errores (de GraphQL o de excepción). */
async function run<T>(op: () => Promise<{ data?: T | null; errors?: readonly { message: string }[] }>) {
  try {
    const r = await op();
    return { data: r.data ?? null, error: r.errors?.length ? r.errors.map((e) => e.message).join(' | ') : '' };
  } catch (e) {
    return { data: null, error: errText(e) };
  }
}
const isDenied = (error: string) => /unauthor|not authorized|denied|forbidden/i.test(error);

const stamp = Date.now();
const password = `Zc-${randomBytes(9).toString('base64url')}-9aA!`;
const users = {
  family: { email: `smoke-family-${stamp}@example.com`, group: 'FAMILY', id: '' },
  caregiver: { email: `smoke-caregiver-${stamp}@example.com`, group: 'CAREGIVER', id: '' },
};

async function createUser(u: { email: string; group: string }) {
  await cognito.send(
    new AdminCreateUserCommand({
      UserPoolId: poolId,
      Username: u.email,
      UserAttributes: [
        { Name: 'email', Value: u.email },
        { Name: 'email_verified', Value: 'true' },
      ],
      MessageAction: 'SUPPRESS', // no envía correo: no depende de SES
    }),
  );
  await cognito.send(new AdminSetUserPasswordCommand({ UserPoolId: poolId, Username: u.email, Password: password, Permanent: true }));
  await cognito.send(new AdminAddUserToGroupCommand({ UserPoolId: poolId, Username: u.email, GroupName: u.group }));
}

/** Inicia sesión y devuelve la identidad que usan las reglas ownersDefinedIn: "sub::cognito:username". */
async function login(email: string): Promise<string> {
  await signOut().catch(() => undefined);
  await signIn({ username: email, password });
  const p = (await fetchAuthSession()).tokens?.idToken?.payload;
  return `${p?.sub}::${p?.['cognito:username']}`;
}

const LICENSE_OR_UNSUPPORTED = /not included within your LocalStack license|not currently supported by LocalStack|not supported/i;

/** Con LocalStack, decide si el backend se puede probar. Devuelve el motivo si no. */
async function localBlocker(): Promise<string | null> {
  try {
    await cognito.send(new ListUserPoolsCommand({ MaxResults: 1 }));
  } catch (e) {
    if (LICENSE_OR_UNSUPPORTED.test(errText(e))) return 'La licencia de LocalStack de este equipo no incluye Cognito (ni AppSync): el backend de Amplify Gen 2 no se puede desplegar. Ver docs/LOCALSTACK.md.';
    return `LocalStack no responde para Cognito: ${errText(e).slice(0, 160)}`;
  }
  if (!outputs) return 'No hay amplify_outputs.json: el backend aún no se desplegó en LocalStack (scripts/localstack-up.sh --deploy).';
  return null;
}

async function main() {
  console.log(`Destino: ${TARGET}. Región ${region}, user pool ${poolId || '(sin desplegar)'}\n`);
  if (LOCAL) {
    const why = await localBlocker();
    if (why) {
      for (const name of ['Usuarios FAMILY y CAREGIVER', 'CareCircle, Elder y Medication', 'check-doses y conversión CDMX a UTC', 'voiceBrain: pastilla (TAKEN) y pecho (URGENT)', 'El CAREGIVER no puede modificar familyMembers', 'resolveCaller y logCall', 'speak (Polly)', 'Bedrock dailySummary']) record(name, 'SKIP', why);
      return;
    }
  }

  // 1. Usuarios
  for (const u of Object.values(users)) await createUser(u);
  record('Usuarios FAMILY y CAREGIVER creados', 'PASS', `${users.family.email}, ${users.caregiver.email}`);
  users.caregiver.id = await login(users.caregiver.email);
  users.family.id = await login(users.family.email); // sesión actual: FAMILY
  const F = [users.family.id];
  const C = [users.caregiver.id];

  // LocalStack: its AppSync rejects Cognito JWTs on @aws_iam fields (every field here). Detect it,
  // mark every Cognito-path test SKIP with the reason, and run the IAM path instead.
  if (LOCAL) {
    const idToken = (await fetchAuthSession()).tokens!.idToken!.toString();
    const probe = await cognitoBlockedByIamDirective(outputs.data.url, idToken);
    if (probe.blocked) {
      const why = `LocalStack AppSync rejects a Cognito JWT on fields that also carry @aws_iam (${probe.detail.slice(0, 60)}…). Real AppSync accepts it. See docs/LOCALSTACK.md.`;
      for (const name of [
        'FAMILY creates CareCircle, Elder and Medication (Cognito)',
        'check-doses dose visible to FAMILY (Cognito)',
        'voiceBrain from the tablet as CAREGIVER (Cognito)',
        'CAREGIVER cannot change familyMembers (DoseEvent)',
        'CAREGIVER cannot change caregiverMembers (DoseEvent)',
        'CAREGIVER cannot change scheduledAt (DoseEvent)',
        'CAREGIVER cannot create a CareCircle',
        'CAREGIVER cannot change title or familyMembers (FamilyVoice)',
        'Positive control: CAREGIVER can edit note (DoseEvent) and playCount (FamilyVoice)',
        'Positive control: FAMILY can change familyMembers',
        'resolveCaller and logCall from the tablet (Cognito)',
        'Bedrock dailySummary (AppSync generation route)',
      ]) record(name, 'SKIP', why);
      await runIamPath(outputs, record);
      record('speak (Polly es-MX)', 'SKIP', 'LocalStack does not support Polly in any edition; validated only on real AWS.');
      return;
    }
  }

  // 2. Círculo, persona y medicina (como FAMILY)
  const circle = await run(() => client.models.CareCircle.create({ name: 'Circulo de prueba', familyMembers: F, caregiverMembers: C }));
  check('FAMILY crea CareCircle', !!circle.data, circle.error);
  const circleId = circle.data!.id;
  const members = { careCircleId: circleId, familyMembers: F, caregiverMembers: C };
  const elder = await run(() => client.models.Elder.create({ ...members, name: 'Zulemom', birthYear: 1940 }));
  check('FAMILY crea Elder "Zulemom"', !!elder.data, elder.error);
  const elderId = elder.data!.id;

  const now = new Date();
  const target = new Date(now.getTime() + 10 * 60_000);
  const ymd = mxNow(now).ymd;
  if (mxNow(target).ymd !== ymd) throw new Error('Muy cerca de la medianoche de CDMX; repite en 15 minutos.');
  const schedule = hhmmMx(target); // "HH:mm" en America/Mexico_City
  const med = await run(() => client.models.Medication.create({ ...members, elderId, name: 'Losartán', dose: '50 mg', schedule: [schedule], active: true }));
  check('FAMILY crea Medication con horario cercano', !!med.data, `schedule ${schedule} (CDMX)`);
  const medId = med.data!.id;

  // 3. check-doses genera la dosis en UTC a partir de la hora de CDMX
  const fns = await lambda.send(new ListFunctionsCommand({ MaxItems: 200 }));
  const checkFn = (fns.Functions ?? []).filter((f) => /checkdoses/i.test(f.FunctionName ?? '')).sort((a, b) => (b.LastModified ?? '').localeCompare(a.LastModified ?? ''))[0];
  if (!checkFn) record('Lambda check-doses encontrada', 'FAIL', 'no se encontró una función "checkdoses"');
  else {
    const inv = await lambda.send(new InvokeCommand({ FunctionName: checkFn.FunctionName, Payload: Buffer.from('{}') }));
    check('check-doses se ejecuta sin error', !inv.FunctionError, inv.FunctionError ?? checkFn.FunctionName);
  }
  const expectedAt = mxLocalToUtc(ymd, schedule).toISOString();
  const doses = await run(() => client.models.DoseEvent.listDoseEventByElderIdAndScheduledAt({ elderId }));
  const dose = (doses.data ?? []).find((d) => d.medicationId === medId);
  check('Dosis PENDING generada con hora CDMX guardada en UTC', !!dose && dose.status === 'PENDING' && new Date(dose.scheduledAt).toISOString() === expectedAt, `esperado ${expectedAt}, obtenido ${dose?.scheduledAt}`);

  // 4. voiceBrain como CAREGIVER (lo que usa la tableta)
  await login(users.caregiver.email);
  const take = await run(() => client.mutations.voiceBrain({ elderId, utterance: 'ya me tomé la pastilla', channel: 'web', locale: 'es-MX' }));
  check('voiceBrain "ya me tomé la pastilla" responde CONFIRM_DOSE', take.data?.intent === 'CONFIRM_DOSE', take.error || take.data?.replyText);
  const pain = await run(() => client.mutations.voiceBrain({ elderId, utterance: 'me duele mucho el pecho', channel: 'web', locale: 'es-MX' }));
  check('voiceBrain "me duele mucho el pecho" responde REPORT_SYMPTOM', pain.data?.intent === 'REPORT_SYMPTOM', pain.error || pain.data?.replyText);

  await login(users.family.email);
  const after = await run(() => client.models.DoseEvent.get({ id: dose?.id ?? 'x' }));
  check('DoseEvent quedó TAKEN', after.data?.status === 'TAKEN', after.error || `status ${after.data?.status}`);
  const alerts = await run(() => client.models.Alert.listAlertByElderId({ elderId }));
  const urgent = (alerts.data ?? []).find((a) => a.severity === 'URGENT');
  check('Alert URGENT creada', !!urgent, alerts.error || (urgent?.reason ?? 'sin alerta URGENT'));
  check('La Alert hereda las listas de miembros (la Lambda lee y copia los campos protegidos)', !!urgent && JSON.stringify(urgent.familyMembers) === JSON.stringify(F) && JSON.stringify(urgent.caregiverMembers) === JSON.stringify(C), JSON.stringify(urgent?.familyMembers));

  // 5. EL TEST DEL HUECO: el CAREGIVER no puede cambiar membresía ni campos estructurales
  await login(users.caregiver.email);
  const doseId = dose!.id;
  const evil = await run(() => client.models.DoseEvent.update({ id: doseId, familyMembers: C }));
  check('CAREGIVER NO puede modificar familyMembers (DoseEvent)', isDenied(evil.error), evil.error || 'FUE PERMITIDO');
  const evil2 = await run(() => client.models.DoseEvent.update({ id: doseId, caregiverMembers: ['intruso::intruso'] }));
  check('CAREGIVER NO puede modificar caregiverMembers (DoseEvent)', isDenied(evil2.error), evil2.error || 'FUE PERMITIDO');
  const evil3 = await run(() => client.models.DoseEvent.update({ id: doseId, scheduledAt: new Date(0).toISOString() }));
  check('CAREGIVER NO puede cambiar scheduledAt (campo estructural)', isDenied(evil3.error), evil3.error || 'FUE PERMITIDO');
  const okNote = await run(() => client.models.DoseEvent.update({ id: doseId, note: 'nota del cuidador' }));
  check('CAREGIVER SÍ puede actualizar el campo operativo note', !!okNote.data && !okNote.error, okNote.error);
  const circleCreate = await run(() => client.models.CareCircle.create({ name: 'Intruso', familyMembers: C, caregiverMembers: [] }));
  check('CAREGIVER NO puede crear un CareCircle', isDenied(circleCreate.error), circleCreate.error || 'FUE PERMITIDO');

  await login(users.family.email);
  const verify = await run(() => client.models.DoseEvent.get({ id: doseId }));
  check('Las listas de miembros quedaron intactas', JSON.stringify(verify.data?.familyMembers) === JSON.stringify(F) && JSON.stringify(verify.data?.caregiverMembers) === JSON.stringify(C));
  const famUpdate = await run(() => client.models.DoseEvent.update({ id: doseId, familyMembers: F }));
  check('FAMILY SÍ puede actualizar familyMembers (control positivo)', !!famUpdate.data && !famUpdate.error, famUpdate.error);

  // FamilyVoice: la familia ya no crea directo (addFamilyVoice revisa el archivo); el cuidador solo actualiza playCount y lastPlayedAt
  const direct = await run(() => client.models.FamilyVoice.create({ ...members, elderId, title: 'Mensaje de prueba', recordedByName: 'Sofi', relationship: 'nieta', s3Key: 'family-voices/prueba.mp3', durationSec: 5, playCount: 0 }));
  check('FAMILY NO crea FamilyVoice directo (debe pasar por addFamilyVoice)', isDenied(direct.error), direct.error || 'FUE PERMITIDO');
  const noFile = await run(() => client.mutations.addFamilyVoice({ elderId, fields: JSON.stringify({ name: 'Sofi', relationship: 'nieta', durationSec: 5, s3Key: 'family-voices/prueba/no-existe.mp3' }) }));
  check('addFamilyVoice rechaza un audio que no está en S3', !!noFile.error && !noFile.data, noFile.error || 'FUE ACEPTADO');
  const badVoice = await run(() => client.mutations.addFamilyVoice({ elderId, fields: JSON.stringify({ name: 'Ale123', s3Key: 'family-voices/prueba/x.mp3' }) }));
  check('addFamilyVoice rechaza un nombre con números', /letras|Solo/i.test(badVoice.error), badVoice.error || 'FUE ACEPTADO');
  record('playCount y campos protegidos de FamilyVoice (cuidador)', 'SKIP', 'hace falta un MP3 subido a S3 para crear el registro con addFamilyVoice; probar a mano desde la tableta');

  // 6. Telefonía: resolveCaller y logCall (tableta = CAREGIVER)
  await login(users.family.email);
  await run(() => client.mutations.savePhoneContact({ elderId, fields: JSON.stringify({ name: 'Alejandro', relationship: 'hijo', phone: '+525512345678', allowlisted: true }) }));
  await login(users.caregiver.email);
  const known = await run(() => client.queries.resolveCaller({ elderId, phone: '5512345678' }));
  check('resolveCaller reconoce a Alejandro (número nacional de 10 dígitos)', known.data?.known === true && known.data.name === 'Alejandro', known.error || JSON.stringify(known.data));
  const unknown = await run(() => client.queries.resolveCaller({ elderId, phone: '5599999999' }));
  check('resolveCaller marca RING_TABLET_UNKNOWN para un desconocido', unknown.data?.policy === 'RING_TABLET_UNKNOWN', unknown.error || JSON.stringify(unknown.data));
  const lc = await run(() => client.mutations.logCall({ elderId, direction: 'IN', fromNumber: '5599999999', status: 'MISSED', durationSec: 0 }));
  check('logCall registra la llamada', !!lc.data && !lc.error, lc.error);
  await login(users.family.email);
  const alerts2 = await run(() => client.models.Alert.listAlertByElderId({ elderId }));
  check('Número desconocido genera Alert INFO', (alerts2.data ?? []).some((a) => a.severity === 'INFO' && /desconocido/i.test(a.reason)), alerts2.error);

  // 7. Polly (es-MX)
  await login(users.caregiver.email);
  if (LOCAL) record('speak (Polly es-MX)', 'SKIP', 'LocalStack no soporta Polly en ninguna edición; solo se valida en AWS real.');
  else {
  const sp = await run(() => client.queries.speak({ text: 'Buenos días, Zulemom. Ya anoté que tomó su pastilla.' }));
  if (sp.data) {
    const mp3 = Buffer.from(sp.data, 'base64');
    mkdirSync('smoke-output', { recursive: true });
    writeFileSync('smoke-output/speak-es-MX.mp3', mp3);
    const looksMp3 = (mp3[0] === 0x49 && mp3[1] === 0x44 && mp3[2] === 0x33) || (mp3[0] === 0xff && (mp3[1] & 0xe0) === 0xe0);
    check('speak devuelve un MP3 de Polly (guardado en smoke-output/speak-es-MX.mp3)', looksMp3 && mp3.length > 1000, `${mp3.length} bytes`);
  } else record('speak (Polly es-MX)', 'FAIL', sp.error);
  }

  // 8. Bedrock (solo se reporta; no se intenta arreglar)
  const gen = await run(() => client.generations.dailySummary({ elderName: 'Zulemom', date: ymd, events: '[]' }));
  if (gen.data?.summary) record('Bedrock dailySummary responde', 'PASS', gen.data.summary.slice(0, 80));
  else if (LOCAL && LICENSE_OR_UNSUPPORTED.test(gen.error)) record('Bedrock dailySummary', 'SKIP', 'Bedrock no está incluido en la licencia de LocalStack de este equipo.');
  else if (/access ?denied|not authorized to invoke|model access|don't have access/i.test(gen.error)) record('Bedrock dailySummary', 'WARN', `ACCESS DENIED (se reporta, no se arregla): ${gen.error.slice(0, 200)}`);
  else record('Bedrock dailySummary', 'FAIL', gen.error);
}

async function cleanup() {
  await signOut().catch(() => undefined);
  if (!users.family.id) return; // no se crearon usuarios
  if (process.env.KEEP_USERS === '1') return console.log('\nKEEP_USERS=1: usuarios de prueba conservados.');
  for (const u of Object.values(users)) await cognito.send(new AdminDeleteUserCommand({ UserPoolId: poolId, Username: u.email })).catch(() => undefined);
  console.log('\nUsuarios de prueba borrados.');
}

main()
  .catch((e) => record('Error inesperado', 'FAIL', errText(e)))
  .finally(async () => {
    await cleanup();
    const count = (st: Result['status']) => results.filter((r) => r.status === st).length;
    console.log(`\n${count('PASS')} PASS, ${count('WARN')} WARN, ${count('SKIP')} SKIP, ${count('FAIL')} FAIL`);
    if (count('SKIP')) console.log(`${count('SKIP')} SKIP: not validated here. SKIP never counts as a pass.`);
    if (count('PASS') === 0 && count('FAIL') === 0) console.log('NO VALIDADO: ninguna prueba pudo correr. Los SKIP no cuentan como aprobados.');
    process.exit(count('FAIL') ? 1 : count('PASS') === 0 ? 2 : 0);
  });
