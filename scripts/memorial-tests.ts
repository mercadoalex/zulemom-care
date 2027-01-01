/** Memorial (media-url: memorialOp): quién lo crea y lo cambia, qué se copia, mensajes y borrado. S3 en memoria. Se llama desde logic-test.ts. */
import { buildMemorialView, type MemorialView } from '../amplify/functions/media-url/memorial';
import { mediaUrl } from '../amplify/functions/media-url/logic';
import { isMemorialKey, validateMemorial, validateTribute } from '../amplify/functions/shared/memorial-validation';
import { lightCandle, viewByToken } from '../amplify/functions/memorial-public/logic';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;

export async function memorialTests(check: Check) {
  const ADMIN = 'ale-sub::ale', GABY = 'gaby-sub::gaby', ROSA = 'rosa-sub::rosa';
  const as = (id: string) => ({ sub: id.split('::')[0], username: id.split('::')[1] });
  const db = createFakeClient();
  const circle = db.seed('CareCircle', { name: 'Casa', adminIdentity: ADMIN, familyMembers: [ADMIN, GABY], caregiverMembers: [ROSA] });
  const base = { careCircleId: circle.id, familyMembers: [ADMIN, GABY], caregiverMembers: [ROSA] };
  const elder = db.seed('Elder', { ...base, name: 'Cleotilde', displayName: 'Abue Cleo', fullName: 'Cleotilde de los Ángeles', birthYear: 1938, photoKey: 'elder-photos/a/' + 'x-1.jpg' });
  const other = db.seed('Elder', { ...base, name: 'Otra' });
  db.seed('CareMember', { ...base, displayName: 'Gaby', role: 'FAMILY', cognitoSub: 'gaby-sub', active: true });
  db.seed('CareMember', { ...base, displayName: 'Rosa', role: 'CAREGIVER', cognitoSub: 'rosa-sub', active: true });
  const mine = db.seed('FamilyPhoto', { ...base, elderId: elder.id, s3Key: 'family-photos/g/1.jpg', uploadedByName: 'Gaby', uploaderIdentity: GABY });
  const mine2 = db.seed('FamilyPhoto', { ...base, elderId: elder.id, s3Key: 'family-photos/g/2.jpg', uploadedByName: 'Gaby', uploaderIdentity: GABY });
  const sneaky = db.seed('FamilyPhoto', { ...base, elderId: elder.id, s3Key: 'prescriptions/x/receta.jpg', uploadedByName: 'Gaby', uploaderIdentity: GABY });
  const theirs = db.seed('FamilyPhoto', { ...base, elderId: other.id, s3Key: 'family-photos/o/9.jpg', uploadedByName: 'Gaby', uploaderIdentity: GABY });

  check('clave del memorial: carpeta, círculo y extensión', isMemorialKey('memorials/c1/a.jpg', 'c1') && !isMemorialKey('memorials/c1/a.jpg', 'c2') && !isMemorialKey('family-photos/c1/a.jpg') && !isMemorialKey('memorials/c1/../a.jpg'));
  const future = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  check('memorial: fecha futura, anterior al nacimiento o mal escrita; mensaje con símbolos o largo; demasiadas fotos', !!validateMemorial({ deathDate: future }).deathDate && !!validateMemorial({ deathDate: '1900-01-01', birthYear: 1938 }).deathDate && !!validateMemorial({ deathDate: '31/12/2026' }).deathDate && !!validateMemorial({ message: '<b>x</b>' }).message && !!validateMemorial({ message: 'x'.repeat(1501) }).message && !!validateMemorial({ photoCount: 13 }).photos && Object.keys(validateMemorial({ deathDate: '2026-12-19', message: 'Te queremos.', photoCount: 12 })).length === 0);
  check('mensaje: vacío, largo o con símbolos', !!validateTribute('') && !!validateTribute('x'.repeat(501)) && !!validateTribute('<script>') && !validateTribute('Te extrañamos, abue.'));

  const files = new Set<string>(['family-photos/g/1.jpg', 'family-photos/g/2.jpg', 'family-photos/o/9.jpg', 'prescriptions/x/receta.jpg', 'elder-photos/a/x-1.jpg']);
  let n = 0;
  const deps = {
    signUrl: async (k: string) => `https://s3.test/${k}?firma`,
    deleteObject: async (k: string) => void files.delete(k),
    copyObject: async (from: string, to: string) => {
      if (!files.has(from)) throw new Error('no existe');
      files.add(to);
    },
    token: () => 'TOKEN-ABC',
    uuid: () => `u${++n}`,
  };
  const call = (field: string, args: Record<string, unknown>, who: string, d = deps) =>
    mediaUrl(db.client, d as never, { arguments: args, identity: as(who), info: { fieldName: field } } as never).then((r) => r, (e: Error) => e.message);
  const make = (who: string, extra: Record<string, unknown> = {}) => call('buildMemorial', { elderId: elder.id, deathDate: '2026-12-19', message: 'Nos enseñó a querer.', photoIds: [mine.id, mine2.id, sneaky.id, theirs.id], ...extra }, who);

  check('crear: solo el administrador (ni otro familiar ni la cuidadora)', /administrador|autorizado/i.test(String(await make(GABY))) && /administrador|autorizado/i.test(String(await make(ROSA))) && db.rows('Memorial').length === 0);
  check('crear: un mensaje con símbolos o una fecha futura se rechaza y no copia nada', /< > \{ \}/.test(String(await make(ADMIN, { message: '<b>' }))) && /futura/.test(String(await make(ADMIN, { deathDate: future }))) && db.rows('Memorial').length === 0 && ![...files].some((f) => f.startsWith('memorials/')));
  const made = (await make(ADMIN)) as { id: string; shareToken: string; photos: number };
  const row = db.rows('Memorial')[0];
  check('crear: copia solo sus fotos de family-photos/ (no la receta ni la de otra persona) y su foto de perfil', made.photos === 3 && (row.photoKeys as string[]).length === 2 && (row.photoKeys as string[]).every((k) => isMemorialKey(k, String(circle.id)) && files.has(k)) && isMemorialKey(String(row.profilePhotoKey), String(circle.id)), JSON.stringify(row.photoKeys));
  check('crear: guarda nombre, años, fecha, mensaje y el enlace (token); queda anotado en el historial', row.name === 'Abue Cleo' && row.birthYear === 1938 && row.deathDate === '2026-12-19' && row.shareToken === 'TOKEN-ABC' && row.shared === true && db.rows('ChangeLog').at(-1)?.text === 'creó un memorial para Abue Cleo');
  check('crear: las fotos originales siguen ahí (las borra la baja, no el memorial)', files.has('family-photos/g/1.jpg') && files.has('elder-photos/a/x-1.jpg'));

  // Si una copia falla, no quedan archivos huérfanos ni registro.
  const before = [...files].filter((f) => f.startsWith('memorials/')).length;
  let calls = 0;
  const flaky = { ...deps, copyObject: async (from: string, to: string) => { if (++calls === 2) throw new Error('falló'); await deps.copyObject(from, to); } };
  check('crear: si una copia falla, borra las que ya hizo y no crea el memorial', /falló/.test(String(await call('buildMemorial', { elderId: elder.id, photoIds: [mine.id, mine2.id] }, ADMIN, flaky))) && [...files].filter((f) => f.startsWith('memorials/')).length === before && db.rows('Memorial').length === 1);

  const view = (await call('memorialView', { memorialId: made.id }, GABY)) as MemorialView;
  check('ver: la familia lo ve con fotos firmadas y el enlace; la cuidadora y un extraño no', view.name === 'Abue Cleo' && view.photoUrls.length === 2 && view.photoUrls.every((u) => u.startsWith('https://s3.test/memorials/')) && view.shareToken === 'TOKEN-ABC' && /autorizado/i.test(String(await call('memorialView', { memorialId: made.id }, ROSA))) && /autorizado/i.test(String(await call('memorialView', { memorialId: made.id }, 'x-sub::x'))));
  check('ver (vista pública): sin el token de la familia', !('shareToken' in (await buildMemorialView(row as never, deps.signUrl, false))));

  check('enlace: solo el administrador lo apaga', /administrador/.test(String(await call('setMemorialShared', { memorialId: made.id, shared: false }, GABY))) && db.rows('Memorial')[0].shared === true && (await call('setMemorialShared', { memorialId: made.id, shared: false }, ADMIN)) !== undefined && db.rows('Memorial')[0].shared === false);

  await call('addMemorialTribute', { memorialId: made.id, text: 'Gracias por todo, abue.' }, GABY);
  await call('addMemorialTribute', { memorialId: made.id, text: 'La recordaremos siempre.' }, ROSA);
  check('JSON de AppSync: tributes y candles se guardan como texto, no como arreglo (si no, "Variable has an invalid value")', typeof db.rows('Memorial')[0].tributes === 'string' && typeof db.rows('Memorial')[0].candles === 'string');
  const tributes = JSON.parse(String(db.rows('Memorial')[0].tributes)) as { id: string; author: string; text: string }[];
  check('mensajes: la familia y la cuidadora pueden; el nombre sale de su registro; un extraño no', tributes.length === 2 && tributes[0].author === 'Gaby' && tributes[1].author === 'Rosa' && /autorizado/i.test(String(await call('addMemorialTribute', { memorialId: made.id, text: 'hola' }, 'x-sub::x'))));
  check('mensajes: vacío o con símbolos se rechaza', /mensaje/i.test(String(await call('addMemorialTribute', { memorialId: made.id, text: '  ' }, GABY))) && /< > \{ \}/.test(String(await call('addMemorialTribute', { memorialId: made.id, text: '<img>' }, GABY))));
  {
    // Destacar: solo el administrador, uno a la vez, y se puede quitar.
    const ids = (JSON.parse(String(db.rows('Memorial')[0].tributes)) as { id: string }[]).map((x) => x.id);
    const pinnedIds = () => (JSON.parse(String(db.rows('Memorial')[0].tributes)) as { id: string; pinned?: boolean }[]).filter((x) => x.pinned).map((x) => x.id);
    check('destacar: solo el administrador', /administrador/.test(String(await call('pinMemorialTribute', { memorialId: made.id, tributeId: ids[0], pinned: true }, GABY))) && pinnedIds().length === 0);
    await call('pinMemorialTribute', { memorialId: made.id, tributeId: ids[0], pinned: true }, ADMIN);
    const one = pinnedIds().join();
    await call('pinMemorialTribute', { memorialId: made.id, tributeId: ids[1], pinned: true }, ADMIN);
    check('destacar: uno a la vez (destacar otro quita el anterior)', one === ids[0] && pinnedIds().join() === ids[1]);
    const v = (await call('memorialView', { memorialId: made.id }, GABY)) as MemorialView;
    check('destacar: la vista lo marca y mantiene el orden en que se escribieron', v.tributes.map((x) => x.id).join() === ids.join() && v.tributes[1].pinned === true && !v.tributes[0].pinned);
    await call('pinMemorialTribute', { memorialId: made.id, tributeId: ids[1], pinned: false }, ADMIN);
    check('destacar: se puede quitar y queda en el historial', pinnedIds().length === 0 && /quitó el destacado/.test(String(db.rows('ChangeLog').at(-1)?.text)) && /no encontrado/i.test(String(await call('pinMemorialTribute', { memorialId: made.id, tributeId: 'nope', pinned: true }, ADMIN))));
  }
  {
    const mineOf = async (who: string) => ((await call('memorialView', { memorialId: made.id }, who)) as MemorialView).tributes.map((x) => !!x.mine).join();
    check('borrar mensaje (pantalla): cada quien ve marcados solo los suyos; la vista pública no marca ninguno', (await mineOf(GABY)) === 'true,false' && (await mineOf(ADMIN)) === 'false,false' && !JSON.stringify(await buildMemorialView(db.rows('Memorial')[0] as never, deps.signUrl, false, 'gaby-sub')).includes('"mine"'));
  }
  check('mensajes: lo borra su autora o el administrador, no otra persona', /escribió/.test(String(await call('removeMemorialTribute', { memorialId: made.id, tributeId: tributes[0].id }, ROSA))) && (await call('removeMemorialTribute', { memorialId: made.id, tributeId: tributes[1].id }, ROSA)) !== undefined && (await call('removeMemorialTribute', { memorialId: made.id, tributeId: tributes[0].id }, ADMIN)) !== undefined && (JSON.parse(String(db.rows('Memorial')[0].tributes)) as unknown[]).length === 0);

  // --- Editar ---
  {
    const cur = db.rows('Memorial')[0];
    const allKeys = [...(cur.photoKeys as string[]), String(cur.profilePhotoKey)];
    const [k1, k2] = cur.photoKeys as string[];
    const prof = String(cur.profilePhotoKey);
    const edit = (who: string, extra: Record<string, unknown> = {}) =>
      call('editMemorial', { memorialId: made.id, name: 'Abuela Cleotilde', fullName: 'Cleotilde de los Ángeles', birthYear: 1938, deathDate: '2026-12-19', message: 'Nos enseñó a querer.', keepKeys: allKeys, profileKey: prof, ...extra }, who);
    const tokenBefore = cur.shareToken;
    const tributesBefore = JSON.stringify(cur.tributes);
    check('editar: solo el administrador', /administrador/.test(String(await edit(GABY))) && /administrador|autorizado/i.test(String(await edit(ROSA))) && db.rows('Memorial')[0].name === 'Abue Cleo');
    check('editar: nombre vacío, símbolos, año o fecha inválidos, mensaje largo se rechazan', /nombre/i.test(String(await edit(ADMIN, { name: '  ' }))) && /< > \{ \}/.test(String(await edit(ADMIN, { name: '<b>Cleo</b>' }))) && /año/.test(String(await edit(ADMIN, { birthYear: 1700 }))) && /futura/.test(String(await edit(ADMIN, { deathDate: future }))) && /1500/.test(String(await edit(ADMIN, { message: 'x'.repeat(1501) }))) && db.rows('Memorial')[0].name === 'Abue Cleo');
    check('editar: no acepta una foto que no es del memorial', /no pertenece/.test(String(await edit(ADMIN, { keepKeys: [...allKeys, 'family-photos/o/9.jpg'] }))) && /no pertenece/.test(String(await edit(ADMIN, { keepKeys: [...allKeys, 'memorials/otro-circulo/x.jpg'] }))) && /principal/.test(String(await edit(ADMIN, { keepKeys: [k1], profileKey: k2 }))));
    const r = await edit(ADMIN);
    const after = db.rows('Memorial')[0];
    check('editar: corrige el texto y deja el enlace, los mensajes y las velas como estaban', typeof r === 'object' && after.name === 'Abuela Cleotilde' && after.shareToken === tokenBefore && JSON.stringify(after.tributes) === tributesBefore && after.candleCount === cur.candleCount && after.deathDate === '2026-12-19');
    check('editar: queda anotado en el historial', db.rows('ChangeLog').at(-1)?.text === 'editó el memorial de Abuela Cleotilde');
    // Quitar una foto y cambiar la principal: se borra el archivo quitado y no otros.
    const before = db.rows('Memorial')[0].profilePhotoKey;
    await call('editMemorial', { memorialId: made.id, name: 'Abuela Cleotilde', keepKeys: [k1, k2, prof, null] }, ADMIN);
    check('editar: sin profileKey la principal no cambia; un null en keepKeys se ignora', db.rows('Memorial')[0].profilePhotoKey === before && (db.rows('Memorial')[0].photoKeys as string[]).length === 2, String(db.rows('Memorial')[0].profilePhotoKey));
    await edit(ADMIN, { keepKeys: [k1, prof], profileKey: k1 });
    const a2 = db.rows('Memorial')[0];
    check('editar: cambia la foto principal y quita una foto (se borra su archivo)', a2.profilePhotoKey === k1 && JSON.stringify(a2.photoKeys) === JSON.stringify([prof]) && !files.has(k2) && files.has(k1) && files.has(prof));
    const v2 = (await call('memorialView', { memorialId: made.id }, GABY)) as MemorialView;
    check('ver: la familia recibe las claves de las fotos; la vista pública no', v2.photoKeys?.length === 1 && v2.profilePhotoKey === k1 && !('photoKeys' in (await buildMemorialView(db.rows('Memorial')[0] as never, deps.signUrl, false))));
  }

  check('borrar: solo el administrador', /administrador/.test(String(await call('removeMemorial', { memorialId: made.id }, GABY))) && db.rows('Memorial').length === 1);
  const kept = [...files].filter((f) => f.startsWith('memorials/'));
  await call('removeMemorial', { memorialId: made.id }, ADMIN);
  check('borrar: borra el registro y sus archivos copiados, no los demás', db.rows('Memorial').length === 0 && kept.length > 0 && ![...files].some((f) => f.startsWith('memorials/')) && files.has('family-photos/o/9.jpg') && db.rows('ChangeLog').at(-1)?.text === 'borró el memorial de Abuela Cleotilde');

  // --- La página pública: sin sesión, con el token ---
  {
    const TOKEN = 'abcDEF123_-abcDEF123_-abcDEF12';
    const pub = db.seed('Memorial', { careCircleId: circle.id, name: 'Abue Cleo', fullName: 'Cleotilde', birthYear: 1938, deathDate: '2026-12-19', message: 'Con cariño.', photoKeys: [`memorials/${circle.id}/a.jpg`], profilePhotoKey: `memorials/${circle.id}/p.jpg`, shareToken: TOKEN, shared: true, tributes: [{ id: 't1', author: 'Gaby', text: 'Te queremos', at: '2026-12-20T00:00:00Z', sub: 'gaby-sub' }], candles: [], candleCount: 0, familyMembers: [ADMIN, GABY] });
    const open = { signUrl: async (k: string) => `https://s3.test/${k}?firma` };
    const err = (p: Promise<unknown>) => p.then(() => 'ok', (e: Error) => e.message);
    const v = await viewByToken(db.client, open, TOKEN);
    check('público: con el token se ve el memorial con fotos firmadas, sin el token ni quién escribió los mensajes', v.name === 'Abue Cleo' && v.photoUrls.length === 1 && !!v.profilePhotoUrl && v.tributes.length === 1 && !('shareToken' in v) && !JSON.stringify(v).includes('gaby-sub') && !JSON.stringify(v).includes(TOKEN));
    check('público: un token mal escrito o que no existe da el mismo mensaje', (await err(viewByToken(db.client, open, 'corto'))) === 'No se encontró este memorial.' && (await err(viewByToken(db.client, open, 'zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz'))) === 'No se encontró este memorial.' && (await err(viewByToken(db.client, open, undefined))) === 'No se encontró este memorial.');
    const day1 = { ...open, now: () => new Date('2026-12-20T10:00:00Z') };
    const c1 = await lightCandle(db.client, day1, TOKEN, 'visitante-uno-1234');
    const c1b = await lightCandle(db.client, day1, TOKEN, 'visitante-uno-1234');
    const c2 = await lightCandle(db.client, day1, TOKEN, 'visitante-dos-5678');
    check('velas: una por visitante y por día; otro visitante suma', c1.candleCount === 1 && !c1.already && c1b.already && c1b.candleCount === 1 && c2.candleCount === 2);
    const c3 = await lightCandle(db.client, { ...open, now: () => new Date('2026-12-21T10:00:00Z') }, TOKEN, 'visitante-uno-1234');
    check('velas: al día siguiente el mismo visitante puede otra vez', c3.candleCount === 3 && !c3.already);
    const stored = String(db.rows('Memorial').find((m) => m.id === pub.id)?.candles);
    check('velas: se guardan como texto JSON', typeof db.rows('Memorial').find((m) => m.id === pub.id)?.candles === 'string');
    check('velas: no se guarda el identificador del visitante, solo un resumen', !stored.includes('visitante-uno') && /"v":"[0-9a-f]{16}"/.test(stored));
    check('velas: un identificador vacío o enorme se rechaza', /encender/.test(await err(lightCandle(db.client, day1, TOKEN, 'x'))) && /encender/.test(await err(lightCandle(db.client, day1, TOKEN, 'x'.repeat(200)))));
    // Firma opcional (como dar el pésame): solo la ve la familia.
    const day5 = { ...open, now: () => new Date('2026-12-25T14:15:00Z') };
    await lightCandle(db.client, day5, TOKEN, 'visitante-rosa-0001', { name: '  Tía Rosa ', place: 'Guadalajara' });
    await lightCandle(db.client, day5, TOKEN, 'visitante-sin-firma', {});
    const rowPub = db.rows('Memorial').find((m) => m.id === pub.id)!;
    const fam = await buildMemorialView(rowPub as never, open.signUrl, true);
    const pubView = await viewByToken(db.client, open, TOKEN);
    check('velas con firma: guarda nombre, lugar y hora; la familia los ve (la más reciente primero)', fam.candles?.[1]?.name === 'Tía Rosa' && fam.candles?.[1]?.place === 'Guadalajara' && fam.candles?.[1]?.at === '2026-12-25T14:15:00.000Z' && fam.candles?.[0]?.name === null, JSON.stringify(fam.candles?.slice(0, 2)));
    check('velas con firma: la página pública no trae la lista ni los nombres', !('candles' in pubView) && !JSON.stringify(pubView).includes('Tía Rosa'));
    check('velas con firma: velas viejas (solo día, sin firma) se muestran con la fecha', (await buildMemorialView({ ...rowPub, candles: JSON.stringify([{ d: '2026-12-20', v: 'abc' }]) } as never, open.signUrl, true)).candles?.[0]?.at === '2026-12-20');
    check('velas con firma: nombre largo, lugar con símbolos o tipo raro se rechazan', /largo/.test(await err(lightCandle(db.client, day5, TOKEN, 'visitante-xxxx-0002', { name: 'x'.repeat(61) }))) && /< > \{ \}/.test(await err(lightCandle(db.client, day5, TOKEN, 'visitante-xxxx-0003', { place: '<b>' }))) && /encender/.test(await err(lightCandle(db.client, day5, TOKEN, 'visitante-xxxx-0004', { name: 42 }))));
    await lightCandle(db.client, day5, TOKEN, 'visitante-bidi-0005', { name: 'Ana\u202E\u0007 ' });
    check('velas con firma: se quitan caracteres de control y marcas bidireccionales', JSON.parse(String(db.rows('Memorial').find((m) => m.id === pub.id)?.candles)).some((c: { n?: string }) => c.n === 'Ana'));
    // Tope por día
    const crowded = Array.from({ length: 200 }, (_, i) => ({ d: '2026-12-22', v: `v${i}`.padEnd(16, '0') }));
    await db.client.models.Memorial.update({ id: pub.id, candles: JSON.stringify(crowded) } as never);
    check('velas: tope de velas por día', /muchas velas/.test(await err(lightCandle(db.client, { ...open, now: () => new Date('2026-12-22T09:00:00Z') }, TOKEN, 'visitante-tres-9999'))));
    // Enlace apagado
    await db.client.models.Memorial.update({ id: pub.id, shared: false } as never);
    check('enlace apagado: no se ve ni se enciende vela, y no se dice que existe', (await err(viewByToken(db.client, open, TOKEN))) === 'No se encontró este memorial.' && (await err(lightCandle(db.client, day1, TOKEN, 'visitante-uno-1234'))) === 'No se encontró este memorial.');
  }
}
