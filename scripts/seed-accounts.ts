/**
 * Crea (o reutiliza) dos cuentas de prueba en el backend REAL ya desplegado, una FAMILY y una CAREGIVER, y les carga los
 * mismos datos de ejemplo del modo demo (src/demo/seed.ts): círculo, persona mayor, medicinas, presión, cuidados en cama,
 * registros de 30 días para /analisis, libros, tele y contactos. Sirve para el jurado y para probar la app.
 *
 * Diferencias con el demo, a propósito:
 *   - Avisos APAGADOS (dailyEmail y smsAlerts = false): un URGENCIA del jurado no manda SMS a números de ejemplo, y SES
 *     no rebota correos a direcciones ficticias. Encienda los suyos en Familia > Avisos.
 *   - Sin FamilyVoice (sus audios no están en S3) ni NotificationLog (solo lo escriben las Lambdas).
 *   - Las listas de miembros y los cognitoSub de Alejandro (familia) y Rosa (cuidadora) apuntan a las cuentas reales.
 *
 * Uso (en la raíz del repo, con amplify_outputs.json de la rama: npx ampx generate outputs --app-id <id> --branch main):
 *   AWS_PROFILE=experiment SEED_PASSWORD='...' npx tsx scripts/seed-accounts.ts
 *   Opcional: FAMILY_EMAIL, CAREGIVER_EMAIL (por defecto jurado.familia@… y jurado.cuidadora@… de SEED_DOMAIN).
 *   --dry-run: corre todo contra un cliente en memoria, sin AWS (sirve para probar el script).
 * Si la cuenta de familia ya tiene un círculo, no carga nada otra vez (evita duplicados).
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { Amplify } from 'aws-amplify';
import { fetchAuthSession, signIn, signOut } from 'aws-amplify/auth';
import { generateClient } from 'aws-amplify/data';
import {
  AdminAddUserToGroupCommand,
  AdminCreateUserCommand,
  AdminSetUserPasswordCommand,
  CognitoIdentityProviderClient,
  UsernameExistsException,
} from '@aws-sdk/client-cognito-identity-provider';
import type { Schema } from '../amplify/data/resource';
import { runCheckDoses } from '../amplify/functions/check-doses/logic';
import { DEMO_USERS, seedDemo } from '../src/demo/seed';
import { createFakeClient } from './fake-data-client';

const DRY = process.argv.includes('--dry-run');
const DOMAIN = process.env.SEED_DOMAIN ?? 'aroundk8s.com';
const FAMILY_EMAIL = process.env.FAMILY_EMAIL ?? `jurado.familia@${DOMAIN}`;
const CAREGIVER_EMAIL = process.env.CAREGIVER_EMAIL ?? `jurado.cuidadora@${DOMAIN}`;
const PASSWORD = process.env.SEED_PASSWORD ?? (DRY ? 'Dry-run-1!' : '');

/** Modelos que no se cargan en cuentas reales (ver arriba). */
const SKIP = new Set(['FamilyVoice', 'NotificationLog']);
type Row = Record<string, unknown>;
type DataClient = ReturnType<typeof generateClient<Schema>>;

/**
 * "Store" que recibe seedDemo: asigna el id al momento (los registros siguientes lo referencian) y guarda la alta
 * en una cola; las altas se hacen después con el cliente real. Cambia identidades y avisos para cuentas reales.
 */
function queueStore(ids: { F: string; C: string; familySub: string; caregiverSub: string }) {
  const queue: { model: string; row: Row }[] = [];
  const realSub: Record<string, string | null> = {
    [DEMO_USERS.ALEJANDRO.sub]: ids.familySub,
    [DEMO_USERS.ROSA.sub]: ids.caregiverSub,
    [DEMO_USERS.GABY.sub]: null,
    [DEMO_USERS.PACO.sub]: null,
  };
  const realEmail: Record<string, string | null> = {
    [DEMO_USERS.ALEJANDRO.email]: FAMILY_EMAIL,
    [DEMO_USERS.ROSA.email]: CAREGIVER_EMAIL,
    [DEMO_USERS.GABY.email]: null,
    [DEMO_USERS.PACO.email]: null,
  };
  return {
    queue,
    seed(model: string, row: Row): Row {
      const full: Row = { id: randomUUID(), ...row };
      if (SKIP.has(model)) return full;
      const out: Row = { ...full };
      delete out.createdAt; // lo pone AppSync
      delete out.updatedAt;
      if ('familyMembers' in out) out.familyMembers = [ids.F];
      if ('caregiverMembers' in out) out.caregiverMembers = [ids.C];
      if (model === 'CareMember') {
        if (typeof out.cognitoSub === 'string') out.cognitoSub = realSub[out.cognitoSub] ?? null;
        if (typeof out.email === 'string') out.email = realEmail[out.email] ?? null;
      }
      if (model === 'NotificationPreference') Object.assign(out, { dailyEmail: false, smsAlerts: false });
      queue.push({ model, row: out });
      return full;
    },
  };
}

async function login(email: string) {
  await signOut().catch(() => undefined);
  await signIn({ username: email, password: PASSWORD });
  const p = (await fetchAuthSession()).tokens?.idToken?.payload;
  return { sub: String(p?.sub), id: `${p?.sub}::${p?.['cognito:username']}` };
}

async function ensureUser(cognito: CognitoIdentityProviderClient, poolId: string, email: string, group: string) {
  try {
    await cognito.send(new AdminCreateUserCommand({
      UserPoolId: poolId, Username: email, MessageAction: 'SUPPRESS',
      UserAttributes: [{ Name: 'email', Value: email }, { Name: 'email_verified', Value: 'true' }],
    }));
    console.log(`  cuenta creada: ${email} (${group})`);
  } catch (e) {
    if (!(e instanceof UsernameExistsException)) throw e;
    console.log(`  ya existía: ${email} (se le pone la contraseña indicada)`);
  }
  await cognito.send(new AdminSetUserPasswordCommand({ UserPoolId: poolId, Username: email, Password: PASSWORD, Permanent: true }));
  await cognito.send(new AdminAddUserToGroupCommand({ UserPoolId: poolId, Username: email, GroupName: group }));
}

async function main() {
  if (!PASSWORD) {
    console.error("Falta SEED_PASSWORD: mínimo 8 caracteres con mayúscula, minúscula, número y símbolo. Ej.: SEED_PASSWORD='Abrazo-2027!'");
    process.exit(2);
  }
  let client: DataClient;
  let ids: { F: string; C: string; familySub: string; caregiverSub: string };
  let dry: ReturnType<typeof createFakeClient> | undefined;

  if (DRY) {
    dry = createFakeClient();
    client = dry.client as unknown as DataClient;
    ids = { F: 'fam-sub::fam', C: 'care-sub::care', familySub: 'fam-sub', caregiverSub: 'care-sub' };
    console.log('Modo --dry-run: cliente en memoria, sin AWS.');
  } else {
    if (!existsSync('amplify_outputs.json')) {
      console.error('Falta amplify_outputs.json. Genérelo: npx ampx generate outputs --app-id d146fhslf32hq0 --branch main');
      process.exit(2);
    }
    const outputs = JSON.parse(readFileSync('amplify_outputs.json', 'utf8'));
    Amplify.configure(outputs);
    const poolId: string = outputs.auth.user_pool_id;
    const cognito = new CognitoIdentityProviderClient({ region: outputs.auth.aws_region });
    console.log(`User pool ${poolId}, API ${outputs.data.url}`);
    await ensureUser(cognito, poolId, FAMILY_EMAIL, 'FAMILY');
    await ensureUser(cognito, poolId, CAREGIVER_EMAIL, 'CAREGIVER');
    const care = await login(CAREGIVER_EMAIL);
    const fam = await login(FAMILY_EMAIL); // la sesión que queda: FAMILY crea todo
    ids = { F: fam.id, C: care.id, familySub: fam.sub, caregiverSub: care.sub };
    client = generateClient<Schema>({ authMode: 'userPool' });
    const { data: circles } = await client.models.CareCircle.list();
    if (circles.length) {
      console.log(`\nLa cuenta de familia ya tiene ${circles.length} círculo(s) ("${circles[0].name}"). No se carga nada otra vez.`);
      return;
    }
  }

  // 1. seedDemo arma los registros (con un cliente vacío: las tomas de hoy se crean al final con el real).
  const store = queueStore(ids);
  const now = new Date();
  await seedDemo(store as never, createFakeClient().client as never, now);
  const counts: Record<string, number> = {};
  for (const q of store.queue) counts[q.model] = (counts[q.model] ?? 0) + 1;
  console.log(`\nCargando ${store.queue.length} registros: ${Object.entries(counts).map(([m, n]) => `${m} ${n}`).join(', ')}`);

  // 2. Altas en orden, una por una (los ids ya vienen asignados). Se detiene en el primer error.
  let done = 0;
  for (const { model, row } of store.queue) {
    const res = await (client.models as unknown as Record<string, { create: (r: Row) => Promise<{ errors?: { message: string }[] }> }>)[model].create(row);
    if (res.errors?.length) {
      console.error(`\nError al crear ${model} (${done} de ${store.queue.length} listos): ${res.errors.map((e) => e.message).join(' | ')}`);
      process.exit(1);
    }
    if (++done % 100 === 0) console.log(`  ${done}/${store.queue.length}`);
  }

  // 3. Tomas de hoy desde los horarios de las medicinas (la misma lógica de check-doses).
  const doses = await runCheckDoses(client as never, now);
  console.log(`  tomas de hoy creadas: ${doses.created}`);

  if (dry) {
    const elder = dry.rows('Elder')[0];
    console.log(`\nDry-run OK: ${dry.rows('CareLog').length} registros, ${dry.rows('VitalReading').length} mediciones, ${dry.rows('BedCareEvent').length} cuidados, ${dry.rows('DoseEvent').length} tomas. Elder ${elder?.displayName}, familyMembers ${JSON.stringify(elder?.familyMembers)}. Avisos: ${JSON.stringify(dry.rows('NotificationPreference').map((p) => [p.dailyEmail, p.smsAlerts]))}. CareMember: ${JSON.stringify(dry.rows('CareMember').map((m) => [m.displayName, m.cognitoSub, m.email]))}`);
    return;
  }
  console.log(`\nListo. Cuentas de prueba:\n  Familia:   ${FAMILY_EMAIL}\n  Cuidadora: ${CAREGIVER_EMAIL}\n  Contraseña: la de SEED_PASSWORD`);
  await signOut().catch(() => undefined);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
