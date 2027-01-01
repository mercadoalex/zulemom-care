/**
 * Pruebas de removeElder (quitar a una persona con todo su historial) y de que la lista de modelos por persona
 * (ELDER_MODELS) esté completa: la usan removeElder y la invitación (dar acceso a todo). Se llama desde logic-test.ts.
 */
import { readFileSync } from 'node:fs';
import { BAJA_REASON_CHOICES, isBajaReason, removeElderFromCircle } from '../amplify/functions/remove-elder/logic';
import { bajaNoteError } from '../amplify/functions/shared/baja-validation';
import { ELDER_MODELS } from '../amplify/functions/shared/membership';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;

export async function removeTests(check: Check) {
  // Todo modelo con elderId en el esquema debe estar en ELDER_MODELS (si no, quitar a alguien deja basura e invitar
  // a alguien no le da acceso a ese modelo). Elder mismo no tiene elderId.
  const schema = readFileSync(new URL('../amplify/data/resource.ts', import.meta.url), 'utf8');
  const withElder = [...schema.matchAll(/^ {4}(\w+): a\s*\n\s*\.model\(\{([\s\S]*?)\n {6}\}\)/gm)].filter((m) => /\belderId: a\.id\(\)/.test(m[2])).map((m) => m[1]);
  const listed = new Set(ELDER_MODELS.map((m) => m.model));
  const missing = withElder.filter((m) => !listed.has(m));
  check(`ELDER_MODELS tiene todos los modelos con elderId (${withElder.length})`, withElder.length >= 17 && missing.length === 0, `faltan: ${missing.join(', ')}`);

  const ADMIN = 'ale-sub::ale', GABY = 'gaby-sub::gaby';
  const as = (id: string) => ({ sub: id.split('::')[0], username: id.split('::')[1] });
  const F = [ADMIN, GABY];
  const db = createFakeClient();
  const circle = db.seed('CareCircle', { name: 'Casa', adminIdentity: ADMIN, familyMembers: F, caregiverMembers: [] });
  const base = { careCircleId: circle.id, familyMembers: F, caregiverMembers: [] };
  const mom = db.seed('Elder', { ...base, name: 'Zulemom' });
  const test = db.seed('Elder', { ...base, name: 'Fertts', photoKey: 'elder-photos/a/Fertts-1.jpg' });
  for (const el of [mom, test]) {
    const e = { ...base, elderId: el.id };
    db.seed('Medication', { ...e, name: 'Losartán', photoKey: `medication-photos/a/${el.name}.jpg` });
    db.seed('CareLog', { ...e, type: 'NOTE', text: 'x' });
    db.seed('FamilyPhoto', { ...e, s3Key: `family-photos/a/${el.name}.jpg`, uploadedByName: 'Ale', uploaderIdentity: ADMIN });
    db.seed('FamilyVoice', { ...e, title: 'Hola', recordedByName: 'Ale', s3Key: `family-voices/a/${el.name}.mp3` });
    // Una clave fuera de las carpetas permitidas: el registro se borra, el archivo no se toca.
    db.seed('FamilyPhoto', { ...e, s3Key: `otras-carpetas/a/${el.name}.jpg`, uploadedByName: 'Ale', uploaderIdentity: ADMIN });
    db.seed('FamilyPhoto', { ...e, s3Key: `family-photos/../prescriptions/a/${el.name}.jpg`, uploadedByName: 'Ale', uploaderIdentity: ADMIN });
    // La receta de la que salió una medicina también se borra (datos de salud).
    db.seed('Medication', { ...e, name: 'Metformina', sourcePrescriptionKey: `prescriptions/a/${el.name}.jpg` });
  }
  const files: string[] = [];
  const run = (elderId: string, who: string, extra: Record<string, unknown> = { reason: 'NO_LONGER_NEEDS_CARE', confirm: 'Si entiendo' }) =>
    removeElderFromCircle(db.client, { deleteObject: async (k) => void files.push(k) }, { arguments: { elderId, ...extra }, identity: as(who), info: { fieldName: 'removeElder' } } as never).then((r) => r, (e: Error) => e.message);

  check('quitar persona: la familia que no administra no puede', /Solo el administrador/.test(String(await run(test.id, GABY))) && db.rows('Elder').length === 2);
  check('baja: sin motivo o sin la frase no se borra nada', /motivo/.test(String(await run(test.id, ADMIN, { confirm: 'Si entiendo' }))) && /Si entiendo/.test(String(await run(test.id, ADMIN, { reason: 'OTHER' }))) && /Si entiendo/.test(String(await run(test.id, ADMIN, { reason: 'OTHER', confirm: 'si' }))) && /motivo/.test(String(await run(test.id, ADMIN, { reason: 'ME_CANSE', confirm: 'Si entiendo' }))) && db.rows('Elder').some((x) => x.id === test.id) && files.length === 0);
  const okNew = ['RECOVERED', 'MOVED_TO_RESIDENCE', 'ANOTHER_CAREGIVER', 'OTHER', 'DECEASED'].every((x) => isBajaReason(x)) && isBajaReason('NO_LONGER_NEEDS_CARE') && !isBajaReason('NOPE') && BAJA_REASON_CHOICES.length === 5 && BAJA_REASON_CHOICES.every((x) => isBajaReason(x));
  check('baja: motivos nuevos (se recuperó, residencia, otra persona) y el anterior se sigue aceptando', okNew);
  check('baja: el texto opcional de "Otro" tiene máximo 250 y sin < > { }', !bajaNoteError('') && !bajaNoteError('Se mudó con su hija a Monterrey') && !!bajaNoteError('x'.repeat(251)) && !bajaNoteError('x'.repeat(250)) && !!bajaNoteError('<b>hola</b>'));
  check('baja: un texto demasiado largo en "Otro" se rechaza en el servidor y no borra nada', /250/.test(String(await run(test.id, ADMIN, { reason: 'OTHER', note: 'x'.repeat(251), confirm: 'Si entiendo' }))) && db.rows('Elder').some((x) => x.id === test.id));
  const r = await run(test.id, ADMIN);
  const left = (m: string) => db.rows(m).filter((x) => x.elderId === test.id).length;
  check('quitar persona: el administrador borra a Fertts y todo lo suyo', typeof r === 'object' && r.done && !db.rows('Elder').some((x) => x.id === test.id) && ['Medication', 'CareLog', 'FamilyPhoto', 'FamilyVoice'].every((m) => left(m) === 0), JSON.stringify(r));
  check('quitar persona: borra su foto de perfil, sus fotos, voces, fotos de medicinas y recetas de S3, nada fuera de esas carpetas (ni con ..)', files.sort().join() === 'elder-photos/a/Fertts-1.jpg,family-photos/a/Fertts.jpg,family-voices/a/Fertts.mp3,medication-photos/a/Fertts.jpg,prescriptions/a/Fertts.jpg', files.join());
  const log = db.rows('ChangeLog').at(-1);
  check('baja: queda anotada en el historial con el motivo y sin más datos', log?.text === 'dio de baja a Fertts (ya no necesita cuidado en casa)' && log?.textEn === 'removed Fertts from the circle (no longer needs care at home)' && log?.kind === 'PERSONA', JSON.stringify(log));
  const otro = db.seed('Elder', { ...base, name: 'Lupita' });
  const withNote = await run(otro.id, ADMIN, { reason: 'OTHER', note: '  Se mudó con su hija a Monterrey  ', confirm: 'Si entiendo' });
  const logNote = db.rows('ChangeLog').at(-1);
  check('baja: el texto de "Otro" queda en el historial, recortado y entre comillas', typeof withNote === 'object' && logNote?.text === 'dio de baja a Lupita (otro motivo: «Se mudó con su hija a Monterrey»)' && logNote?.textEn === 'removed Lupita from the circle (another reason: “Se mudó con su hija a Monterrey”)', String(logNote?.text));
  const otra = db.seed('Elder', { ...base, name: 'Chelo' });
  await run(otra.id, ADMIN, { reason: 'MOVED_TO_RESIDENCE', note: 'esto se ignora', confirm: 'Si entiendo' });
  check('baja: con otros motivos el texto se ignora', db.rows('ChangeLog').at(-1)?.text === 'dio de baja a Chelo (se mudó a una residencia o casa hogar)', String(db.rows('ChangeLog').at(-1)?.text));
  check('quitar persona: lo de Zulemom queda intacto', db.rows('Medication').filter((x) => x.elderId === mom.id).length === 2 && db.rows('FamilyPhoto').filter((x) => x.elderId === mom.id).length === 3);
  db.seed('Memorial', { careCircleId: circle.id, name: 'Zulemom', familyMembers: F });
  db.seed('CareMember', { ...base, displayName: 'Gaby', role: 'FAMILY', active: true });
  const last = await run(mom.id, ADMIN);
  check('baja de la última persona: se borra la persona y todo lo suyo', typeof last === 'object' && last.done && !db.rows('Elder').some((x) => x.id === mom.id) && db.rows('Medication').filter((x) => x.elderId === mom.id).length === 0, JSON.stringify(last));
  check('baja de la última persona: el círculo, el equipo y el memorial se quedan', db.rows('CareCircle').some((x) => x.id === circle.id) && db.rows('CareMember').length > 0 && db.rows('Memorial').some((x) => x.careCircleId === circle.id));
}
