/**
 * Cuenta de la tableta (shared/tablet.ts y tablet-link): el código, canjearlo una sola vez, que la tableta quede en el
 * círculo como lectora y desvincularla. Cognito va en memoria. Se llama desde logic-test.ts.
 */
import { makeTabletCode, makeTabletPassword, normalizeTabletCode, tabletEmail, TABLET_CODE_ALPHABET } from '../amplify/functions/shared/tablet';
import { linkTablet, unlinkTablet, type TabletCognitoPort } from '../amplify/functions/tablet-link/logic';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;

export async function tabletTests(check: Check) {
  let seed = 7;
  const rand = (n: number) => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % n;
  const code = makeTabletCode(rand);
  check('código: 4+4 del alfabeto sin letras que se confunden', /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code) && [...code.replace('-', '')].every((c) => TABLET_CODE_ALPHABET.includes(c)) && !/[01OIL]/.test(TABLET_CODE_ALPHABET), code);
  check('código: se acepta en minúsculas, sin guion o con espacios', normalizeTabletCode(code.toLowerCase()) === code && normalizeTabletCode(code.replace('-', ' ')) === code && normalizeTabletCode('abc') === null && normalizeTabletCode('AAAA-AAA1') === null);
  const pw = makeTabletPassword(rand);
  check('contraseña: 32 caracteres con mayúscula, minúscula, número y símbolo', pw.length === 32 && /[A-Z]/.test(pw) && /[a-z]/.test(pw) && /[0-9]/.test(pw) && /[-_.!]/.test(pw));
  check('correo de la tableta: dominio .invalid (nunca recibe correos)', tabletEmail('3f2a-9C') === 'tableta-3f2a9c@dispositivos.zulemom.invalid');

  const ADMIN = 'ale::ale', GABY = 'gaby::gaby', ROSA = 'rosa::rosa';
  const as = (id: string) => ({ sub: id.split('::')[0], username: id.split('::')[1] });
  const db = createFakeClient();
  const F = [ADMIN, GABY], C = [ROSA];
  const circle = db.seed('CareCircle', { name: 'Casa', adminIdentity: ADMIN, familyMembers: F, caregiverMembers: C });
  const base = { careCircleId: circle.id, familyMembers: F, caregiverMembers: C };
  const elder = db.seed('Elder', { ...base, name: 'Zulemom' });
  db.seed('Medication', { ...base, elderId: elder.id, name: 'Losartán' });
  const now = new Date('2026-12-14T16:00:00Z');
  const link = db.seed('TabletLink', { careCircleId: circle.id, elderId: elder.id, code, status: 'PENDING', expiresAt: new Date(now.getTime() + 10 * 60_000).toISOString(), name: 'Tableta de Zulemom', familyMembers: F });
  db.seed('TabletLink', { careCircleId: circle.id, elderId: elder.id, code: 'ZZZZ-ZZZZ', status: 'PENDING', expiresAt: new Date(now.getTime() - 60_000).toISOString(), familyMembers: F });

  const users = new Map<string, { sub: string; groups: string[] }>();
  const cognito: TabletCognitoPort = {
    async createDevice(email) {
      users.set(email, { sub: 'tab-sub', groups: [] });
      return { username: email, sub: 'tab-sub' };
    },
    async addToTabletGroup(u) {
      users.get(u)?.groups.push('TABLET');
    },
    async deleteUser(u) {
      users.delete(u);
    },
  };
  const deps = { cognito, password: () => 'Pw-1aaaaaaaaaaaaaaaaaaaaaaaaaaaa', now: () => now };
  const tryLink = (c: string) => linkTablet(db.client, deps, c).then((r) => r, (e: Error) => e.message);

  check('vincular: un código vencido o inventado no sirve (mensaje genérico)', /no sirve o ya venció/.test(String(await tryLink('ZZZZ-ZZZZ'))) && /no sirve o ya venció/.test(String(await tryLink('AAAA-BBBB'))) && users.size === 0);
  const r = await tryLink(code.toLowerCase());
  const tabId = `tab-sub::${tabletEmail(String(link.id))}`;
  const elderRow = db.rows('Elder').find((e) => e.id === elder.id);
  check('vincular: crea la cuenta en el grupo TABLET y devuelve su contraseña', typeof r === 'object' && r.elderName === 'Zulemom' && r.password === deps.password() && users.get(tabletEmail(String(link.id)))?.groups.join() === 'TABLET', JSON.stringify(r));
  check('vincular: la tableta queda como lectora en el círculo (caregiverMembers), no como familia', ((elderRow?.caregiverMembers ?? []) as string[]).includes(tabId) && !((elderRow?.familyMembers ?? []) as string[]).includes(tabId) && db.rows('Medication').every((m) => (m.caregiverMembers as string[]).includes(tabId)));
  const after = db.rows('TabletLink').find((l) => l.id === link.id);
  check('vincular: el código se gasta (LINKED) y no se puede volver a usar', after?.status === 'LINKED' && after.code !== code && /no sirve/.test(String(await tryLink(code))));

  const un = (who: string) => unlinkTablet(db.client, deps, { arguments: { linkId: link.id }, identity: as(who), fieldName: 'unlinkTablet' } as never).then((x) => x, (e: Error) => e.message);
  check('desvincular: la familia que no administra y la cuidadora no pueden', /Solo el administrador/.test(String(await un(GABY))) && (await un(ROSA)) === 'No autorizado' && users.size === 1);
  await un(ADMIN);
  const e2 = db.rows('Elder').find((e) => e.id === elder.id);
  check('desvincular: el administrador la quita del círculo y borra la cuenta', !((e2?.caregiverMembers ?? []) as string[]).includes(tabId) && ((e2?.caregiverMembers ?? []) as string[]).includes(ROSA) && users.size === 0 && db.rows('TabletLink').find((l) => l.id === link.id)?.status === 'REVOKED');
}
