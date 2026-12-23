/**
 * Pruebas de la invitación al equipo (inviteCareMember) y del cambio de membresía en todo el círculo
 * (shared/membership.ts). Cognito y el correo van en memoria. Se llama desde logic-test.ts.
 */
import { markVerified } from '../amplify/functions/circle-write/logic';
import { deactivateCareMember, deleteCareMember, inviteCareMember, inviteEmail, makeTempPassword, type CognitoPort } from '../amplify/functions/invite-member/logic';
import { applyMembership, syncCircleMembership } from '../amplify/functions/shared/membership';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;

function fakeCognito(existing: Record<string, { username: string; sub: string; status: string }> = {}) {
  const users = new Map(Object.entries(existing));
  const groups: string[] = [];
  const passwords: string[] = [];
  let n = 0;
  const port: CognitoPort = {
    findByEmail: async (email) => users.get(email) ?? null,
    create: async (email, pw) => {
      n++;
      const u = { username: `user-${n}`, sub: `new-sub-${n}`, status: 'FORCE_CHANGE_PASSWORD' };
      users.set(email, u);
      passwords.push(pw);
      return u;
    },
    setTempPassword: async (_u, pw) => void passwords.push(pw),
    addToGroup: async (u, g) => void groups.push(`${u}:${g}`),
  };
  return { port, groups, passwords, users };
}

export async function inviteTests(check: Check) {
  // --- applyMembership (puro) ---
  const row = { familyMembers: ['a::a', 'b::b'], caregiverMembers: ['c::c'] };
  check('membresía: agregar a la familia', JSON.stringify(applyMembership(row, { removeSubs: [], add: { identity: 'd::d', role: 'FAMILY' } })) === JSON.stringify({ familyMembers: ['a::a', 'b::b', 'd::d'], caregiverMembers: ['c::c'] }));
  check('membresía: si ya está, no hay nada que escribir', applyMembership(row, { removeSubs: [], add: { identity: 'b::b', role: 'FAMILY' } }) === null);
  check('membresía: cambio de rol (cuidadora -> familia) la quita de la otra lista', JSON.stringify(applyMembership(row, { removeSubs: [], add: { identity: 'c::c', role: 'FAMILY' } })) === JSON.stringify({ familyMembers: ['a::a', 'b::b', 'c::c'], caregiverMembers: [] }));
  check('membresía: quitar por sub (cuenta vieja)', JSON.stringify(applyMembership(row, { removeSubs: ['a'] })) === JSON.stringify({ familyMembers: ['b::b'], caregiverMembers: ['c::c'] }));
  check('membresía: modelo solo de familia (NotificationLog) no recibe a la cuidadora', applyMembership({ familyMembers: ['a::a'] }, { removeSubs: [], add: { identity: 'z::z', role: 'CAREGIVER' } }, true) === null);

  // --- inviteCareMember ---
  const F = ['fam-sub::fam'], C = ['care-sub::care'];
  const asFam = { sub: 'fam-sub', username: 'fam' }, asCare = { sub: 'care-sub', username: 'care' };
  const setup = () => {
    const db = createFakeClient();
    const circle = db.seed('CareCircle', { name: 'Familia de Zulemom', familyMembers: F, caregiverMembers: C });
    const base = { careCircleId: circle.id, familyMembers: F, caregiverMembers: C };
    const elder = db.seed('Elder', { ...base, name: 'Zulemom' });
    const other = db.seed('Elder', { ...base, name: 'Papá' });
    db.seed('Medication', { ...base, elderId: elder.id, name: 'Losartán' });
    db.seed('DoseEvent', { ...base, elderId: elder.id, medicationId: 'm', scheduledAt: '2026-12-08T15:00:00Z', status: 'TAKEN' });
    db.seed('CareLog', { ...base, elderId: other.id, type: 'NOTE', text: 'hola' });
    db.seed('NotificationLog', { careCircleId: circle.id, elderId: elder.id, memberName: 'Gaby', kind: 'DAILY_REPORT', text: 'x', sentAt: '2026-12-08T02:00:00Z', familyMembers: F });
    // Un círculo ajeno: no se debe tocar.
    const alien = db.seed('Elder', { careCircleId: 'otro-circulo', name: 'Ajena', familyMembers: ['x::x'], caregiverMembers: [] });
    const rosa = db.seed('CareMember', { ...base, displayName: 'Rosa', role: 'CAREGIVER', email: 'Rosa@Casa.mx ', active: true });
    const paco = db.seed('CareMember', { ...base, displayName: 'Paco', role: 'FAMILY', email: 'paco@casa.mx', active: true });
    return { db, circle, elder, other, alien, rosa, paco };
  };
  const mails: { to: string; subject: string; text: string }[] = [];
  const deps = (cognito: CognitoPort, sendEmail = async (m: { to: string; subject: string; text: string }) => void mails.push(m)) => ({
    cognito, sendEmail, tempPassword: () => 'Abcd-Efgh-2345', appUrl: 'https://app.test', now: () => new Date('2026-12-11T18:00:00Z'),
  });
  const run = (db: ReturnType<typeof createFakeClient>, cognito: CognitoPort, memberId: string, identity: unknown, d = deps(cognito)) =>
    inviteCareMember(db.client, d, { arguments: { memberId }, identity, info: { fieldName: 'inviteCareMember' } } as never).then((r) => r, (e: Error) => e.message);

  {
    const w = setup();
    const cg = fakeCognito();
    check('invitar: la cuidadora no puede invitar', (await run(w.db, cg.port, w.rosa.id, asCare)) === 'No autorizado' && cg.users.size === 0);
    check('invitar: un extraño no puede invitar', (await run(w.db, cg.port, w.rosa.id, { sub: 'x', username: 'x' })) === 'No autorizado');

    mails.length = 0;
    const r = await run(w.db, cg.port, w.rosa.id, asFam);
    const id = 'new-sub-1::user-1';
    const has = (m: string, list: 'familyMembers' | 'caregiverMembers') => w.db.rows(m).filter((x) => x.careCircleId === w.circle.id).every((x) => ((x[list] as string[]) ?? []).includes(id));
    check('invitar a Rosa (nueva): INVITED, correo normalizado, grupo CAREGIVER', typeof r === 'object' && r.status === 'INVITED' && r.email === 'rosa@casa.mx' && cg.groups.join() === 'user-1:CAREGIVER', JSON.stringify(r));
    check('invitar a Rosa: queda en caregiverMembers del círculo, las 2 personas y sus registros', ['CareCircle', 'Elder', 'CareMember', 'Medication', 'DoseEvent', 'CareLog'].every((m) => has(m, 'caregiverMembers')));
    check('invitar a Rosa: no entra a la familia ni al registro de avisos (solo familia)', !w.db.rows('Elder').some((x) => ((x.familyMembers as string[]) ?? []).includes(id)) && !((w.db.rows('NotificationLog')[0].familyMembers as string[]).includes(id)));
    check('invitar: el círculo ajeno no se toca', JSON.stringify(w.db.rows('Elder').find((x) => x.id === w.alien.id)?.caregiverMembers) === '[]');
    const rosaRow = w.db.rows('CareMember').find((x) => x.id === w.rosa.id)!;
    check('invitar: guarda cognitoSub e invitedAt', rosaRow.cognitoSub === 'new-sub-1' && rosaRow.invitedAt === '2026-12-11T18:00:00.000Z');
    check('invitar (cuenta nueva): queda NO verificada (sin verifiedAt)', rosaRow.verifiedAt == null);
    // Rosa entra por primera vez: solo se verifica a quien llama, y solo su propia fila.
    const asRosa = { sub: 'new-sub-1', username: 'user-1' };
    const mv = (who: unknown) => markVerified(w.db.client, { arguments: {}, identity: who, fieldName: 'markVerified' } as never, () => new Date('2026-12-12T09:00:00Z')).then((x) => x, (e: Error) => e.message);
    check('markVerified: Rosa se verifica a sí misma, no a Paco', (await mv(asRosa) as { marked: number }).marked === 1 && w.db.rows('CareMember').find((x) => x.id === w.rosa.id)?.verifiedAt === '2026-12-12T09:00:00.000Z' && w.db.rows('CareMember').find((x) => x.id === w.paco.id)?.verifiedAt == null);
    check('markVerified: repetirlo no cambia la fecha ni vuelve a escribir', (await mv(asRosa) as { marked: number }).marked === 0 && w.db.rows('CareMember').find((x) => x.id === w.rosa.id)?.verifiedAt === '2026-12-12T09:00:00.000Z');
    check('markVerified: sin sesión no se puede', (await mv(null)) === 'No autorizado');
    check('invitar: el correo lleva el enlace, el correo de entrada, la contraseña temporal y el círculo', mails.length === 1 && mails[0].to === 'rosa@casa.mx' && /https:\/\/app\.test/.test(mails[0].text) && /Abcd-Efgh-2345/.test(mails[0].text) && /Familia de Zulemom/.test(mails[0].text) && /cuidador\/a/.test(mails[0].text));

    // Repetir: la cuenta nunca se usó -> contraseña temporal nueva, sin duplicar identidades.
    const again = await run(w.db, cg.port, w.rosa.id, asFam);
    const circleRow = w.db.rows('CareCircle')[0];
    check('volver a invitar (sin usar): RESENT, nada que cambiar, sin duplicados', typeof again === 'object' && again.status === 'RESENT' && again.updated === 0 && (circleRow.caregiverMembers as string[]).filter((x) => x === id).length === 1 && cg.passwords.length === 2);
    check('volver a invitar (sin usar): vuelve a quedar NO verificada', w.db.rows('CareMember').find((x) => x.id === w.rosa.id)?.verifiedAt == null);

    // Cambio de rol: Rosa pasa a familia y vuelve a invitarse.
    await (w.db.client as { models: { CareMember: { update: (x: object) => Promise<unknown> } } }).models.CareMember.update({ id: w.rosa.id, role: 'FAMILY' });
    await run(w.db, cg.port, w.rosa.id, asFam);
    check('cambio de rol a familia: sale de caregiverMembers y entra a familyMembers (también en avisos)', has('Elder', 'familyMembers') && !w.db.rows('Elder').some((x) => ((x.caregiverMembers as string[]) ?? []).includes(id)) && (w.db.rows('NotificationLog')[0].familyMembers as string[]).includes(id));
  }

  {
    // Datos viejos: otro miembro del círculo con el mismo correo -> no se invita (compartirían cuenta).
    const w = setup();
    const cg = fakeCognito();
    w.db.seed('CareMember', { careCircleId: w.circle.id, familyMembers: F, caregiverMembers: C, displayName: 'Rosa 2', role: 'CAREGIVER', email: 'ROSA@casa.mx ', active: true });
    const r = await run(w.db, cg.port, w.rosa.id, asFam);
    check('invitar: si otro miembro del círculo usa el mismo correo, no se invita ni se crea la cuenta', /ya lo usa Rosa 2/.test(String(r)) && cg.users.size === 0, String(r));
  }

  {
    // Ya tenía cuenta (otro círculo, ya entró): se le da acceso sin tocar su contraseña.
    const w = setup();
    const cg = fakeCognito({ 'paco@casa.mx': { username: 'paco-u', sub: 'paco-sub', status: 'CONFIRMED' } });
    mails.length = 0;
    const r = await run(w.db, cg.port, w.paco.id, asFam);
    check('cuenta existente: GRANTED, sin contraseña, con aviso por correo', typeof r === 'object' && r.status === 'GRANTED' && cg.passwords.length === 0 && mails.length === 1 && !/Contraseña temporal/.test(mails[0].text) && /salga y vuelva a entrar/.test(mails[0].text));
    check('cuenta existente (ya entró alguna vez): queda verificada de una vez', w.db.rows('CareMember').find((x) => x.id === w.paco.id)?.verifiedAt === '2026-12-11T18:00:00.000Z');
    // Se corrigió el correo: la cuenta anterior pierde el acceso.
    await (w.db.client as { models: { CareMember: { update: (x: object) => Promise<unknown> } } }).models.CareMember.update({ id: w.paco.id, email: 'paco.bien@casa.mx' });
    await run(w.db, cg.port, w.paco.id, asFam);
    const fam = w.db.rows('CareCircle')[0].familyMembers as string[];
    check('correo corregido: la cuenta vieja sale del círculo y entra la nueva', !fam.some((x) => x.startsWith('paco-sub::')) && fam.includes('new-sub-1::user-1') && fam.includes('fam-sub::fam'));
  }

  {
    const w = setup();
    const cg = fakeCognito({ 'yo@casa.mx': { username: 'fam', sub: 'fam-sub', status: 'CONFIRMED' } });
    const me = w.db.seed('CareMember', { careCircleId: w.circle.id, familyMembers: F, caregiverMembers: C, displayName: 'Yo', role: 'CAREGIVER', email: 'yo@casa.mx', active: true });
    check('no puede quitarse a sí mismo el acceso de familia', /sí mismo/.test(String(await run(w.db, cg.port, me.id, asFam))) && (w.db.rows('CareCircle')[0].familyMembers as string[]).includes('fam-sub::fam'));
    const off = w.db.seed('CareMember', { careCircleId: w.circle.id, familyMembers: F, caregiverMembers: C, displayName: 'Ex', role: 'CAREGIVER', email: 'ex@casa.mx', active: false });
    const bad = w.db.seed('CareMember', { careCircleId: w.circle.id, familyMembers: F, caregiverMembers: C, displayName: 'Sin', role: 'CAREGIVER', email: 'no-es-correo', active: true });
    check('no se invita a un miembro desactivado ni sin correo válido', /desactivado/.test(String(await run(w.db, cg.port, off.id, asFam))) && /correo válido/.test(String(await run(w.db, cg.port, bad.id, asFam))) && cg.users.size === 1);
    // El correo falla: el acceso queda listo y se avisa para reintentar.
    const r = await run(w.db, cg.port, w.rosa.id, asFam, deps(cg.port, async () => { throw new Error('SES caído'); }));
    check('si el correo falla: EMAIL_FAILED pero con acceso', typeof r === 'object' && r.status === 'EMAIL_FAILED' && (w.db.rows('CareCircle')[0].caregiverMembers as string[]).includes('new-sub-1::user-1'));
  }

  {
    // Solo el administrador invita: familia que no administra recibe un error.
    const db = createFakeClient();
    const Fam = ['ale-sub::ale', 'gaby-sub::gaby'];
    const circle = db.seed('CareCircle', { name: 'Casa', adminIdentity: 'gaby-sub::gaby', familyMembers: Fam, caregiverMembers: [] });
    const m = db.seed('CareMember', { careCircleId: circle.id, familyMembers: Fam, caregiverMembers: [], displayName: 'Rosa', role: 'CAREGIVER', email: 'rosa@casa.mx', active: true });
    const cg = fakeCognito();
    check('invitar: familia que no administra no puede (aunque sea familyMembers[0])', /Solo el administrador/.test(String(await run(db, cg.port, m.id, { sub: 'ale-sub', username: 'ale' }))) && cg.users.size === 0);
    const ok = await run(db, cg.port, m.id, { sub: 'gaby-sub', username: 'gaby' });
    check('invitar: el administrador (adminIdentity) sí puede', typeof ok === 'object' && ok.status === 'INVITED');
  }

  {
    // Desactivar: quita el acceso en todo el círculo; solo el administrador; el administrador no se desactiva.
    const w = setup();
    const cg = fakeCognito();
    await run(w.db, cg.port, w.rosa.id, asFam); // Rosa entra (new-sub-1::user-1)
    const id = 'new-sub-1::user-1';
    const off = (memberId: string, who: unknown) => deactivateCareMember(w.db.client, { arguments: { memberId }, identity: who, info: { fieldName: 'deactivateCareMember' } } as never).then((r) => r, (e: Error) => e.message);
    check('desactivar: la cuidadora no puede desactivar a nadie', (await off(w.rosa.id, asCare)) === 'No autorizado');
    const me = w.db.seed('CareMember', { careCircleId: w.circle.id, familyMembers: F, caregiverMembers: C, displayName: 'Yo', role: 'FAMILY', email: 'yo@casa.mx', active: true, cognitoSub: 'fam-sub' });
    check('desactivar: el administrador no se puede desactivar', /no se puede desactivar/.test(String(await off(me.id, asFam))));
    const r = await off(w.rosa.id, asFam);
    const anywhere = ['CareCircle', 'Elder', 'CareMember', 'Medication', 'DoseEvent', 'CareLog'].some((m) => w.db.rows(m).some((x) => [...((x.familyMembers as string[]) ?? []), ...((x.caregiverMembers as string[]) ?? [])].includes(id)));
    const rosaRow = w.db.rows('CareMember').find((x) => x.id === w.rosa.id)!;
    check('desactivar: sale de todas las listas del círculo, queda inactiva y sin cuenta ligada', typeof r === 'object' && r.hadAccess && r.updated > 0 && !anywhere && rosaRow.active === false && !rosaRow.cognitoSub, JSON.stringify(r));
    check('desactivar: inactiva no se puede invitar hasta reactivarla', /desactivado/.test(String(await run(w.db, cg.port, w.rosa.id, asFam))));
    await (w.db.client as { models: { CareMember: { update: (x: object) => Promise<unknown> } } }).models.CareMember.update({ id: w.rosa.id, active: true });
    const back = await run(w.db, cg.port, w.rosa.id, asFam);
    check('reactivar y volver a invitar: recupera el acceso', typeof back === 'object' && back.status === 'RESENT' && (w.db.rows('Elder')[0].caregiverMembers as string[]).includes(id));
  }

  {
    // Borrar: solo el administrador, solo si ya está desactivado; se va la ficha y sus preferencias, se queda el historial.
    const w = setup();
    const cg = fakeCognito();
    await run(w.db, cg.port, w.rosa.id, asFam);
    const del = (memberId: string, who: unknown) => deleteCareMember(w.db.client, { arguments: { memberId }, identity: who, info: { fieldName: 'removeCareMember' } } as never).then((r) => r, (e: Error) => e.message);
    const off = (memberId: string) => deactivateCareMember(w.db.client, { arguments: { memberId }, identity: asFam, info: { fieldName: 'deactivateCareMember' } } as never);
    w.db.seed('NotificationPreference', { careCircleId: w.circle.id, memberId: w.rosa.id, dailyEmail: true, smsAlerts: false, familyMembers: F });
    w.db.seed('NotificationPreference', { careCircleId: w.circle.id, memberId: w.paco.id, dailyEmail: true, smsAlerts: false, familyMembers: F });
    check('borrar: no se puede si sigue activa', /Primero hay que desactivar/.test(String(await del(w.rosa.id, asFam))));
    await off(w.rosa.id);
    check('borrar: la cuidadora no puede borrar a nadie', (await del(w.rosa.id, asCare)) === 'No autorizado');
    const me = w.db.seed('CareMember', { careCircleId: w.circle.id, familyMembers: F, caregiverMembers: C, displayName: 'Yo', role: 'FAMILY', email: 'yo@casa.mx', active: false, cognitoSub: 'fam-sub' });
    check('borrar: el administrador no se puede borrar', /no se puede borrar/.test(String(await del(me.id, asFam))));
    const r = await del(w.rosa.id, asFam);
    check('borrar: desactivada y por el administrador se borra su ficha y sus preferencias, y queda en el historial', typeof r === 'object' && r.deleted
      && !w.db.rows('CareMember').some((x) => x.id === w.rosa.id) && !w.db.rows('NotificationPreference').some((x) => x.memberId === w.rosa.id)
      && w.db.rows('NotificationPreference').some((x) => x.memberId === w.paco.id)
      && w.db.rows('ChangeLog').some((x) => x.text === 'eliminó a Rosa del equipo' && x.textEn === 'removed Rosa from the team'), JSON.stringify(r));
    check('borrar: el resto del equipo y el círculo ajeno quedan intactos', w.db.rows('CareMember').some((x) => x.id === w.paco.id) && w.db.rows('Elder').some((x) => x.id === w.alien.id));
    const again = await run(w.db, cg.port, w.rosa.id, asFam);
    check('borrar: ya no existe, no se puede volver a invitar', /no encontrado/i.test(String(again)), String(again));
  }

  // syncCircleMembership solo: quitar a alguien de todo (lo usará "Desactivar" con el administrador).
  {
    const w = setup();
    const n = await syncCircleMembership(w.db.client, w.circle.id, { removeSubs: ['care-sub'] });
    check('quitar a la cuidadora de todo el círculo', n > 0 && w.db.rows('Elder').filter((x) => x.careCircleId === w.circle.id).every((x) => (x.caregiverMembers as string[]).length === 0));
  }

  // Contraseña temporal y correo
  let i = 0;
  const pw = makeTempPassword((n) => i++ % n);
  check('contraseña temporal: 14 caracteres, mayúscula, minúscula, número, guion, sin 0/O/1/l/I', pw.length === 14 && /[A-Z]/.test(pw) && /[a-z]/.test(pw) && /[0-9]/.test(pw) && pw.includes('-') && !/[0O1lI]/.test(pw), pw);
  const html = inviteEmail({ to: 'a@b.mx', name: '<script>', circleName: 'Casa', role: 'FAMILY', password: 'Abcd-Efgh-2345', appUrl: 'https://app.test' }).html;
  check('correo: el HTML escapa los nombres', !html.includes('<script>') && html.includes('&lt;script&gt;'));
}
