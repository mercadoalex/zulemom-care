import type { AppSyncResolverEvent } from 'aws-lambda';
import type { DataClient } from '../shared/notify-log';
import { must } from '../shared/data';
import { assertMember, callerSub, isCaller, isListed } from '../shared/auth';
import { circleAdmin } from '../shared/membership';
import { recordChange } from '../shared/change-log';
import { firstMemorialError, isMemorialKey, MEMORIAL_LIMITS, validateMemorial, validateMemorialEdit, validateTribute } from '../shared/memorial-validation';
import { listAll } from '../shared/notify-log';

export type MemorialDeps = {
  signUrl: (key: string) => Promise<string>;
  deleteObject: (key: string) => Promise<void>;
  /** Copia un archivo de S3 (de una carpeta de la familia a la del memorial). */
  copyObject?: (from: string, to: string) => Promise<void>;
  token?: () => string;
  uuid?: () => string;
};

/** `pinned`: el mensaje destacado (uno a la vez), que va hasta arriba, antes de las fotos. */
export type Tribute = { id: string; author: string; text: string; at: string; pinned?: boolean; mine?: boolean };
/** Una vela como la ve la familia: cuándo y, si la persona quiso, su nombre y desde dónde. */
export type CandleSign = { at: string; name: string | null; place: string | null };
/** Cómo se guarda cada vela: día, resumen anónimo del navegador y, desde 2027-01, la hora y la firma opcional. */
export type StoredCandle = { d: string; v: string; at?: string; n?: string; p?: string };
export const asCandles = (v: unknown): StoredCandle[] => {
  const x = typeof v === 'string' ? (JSON.parse(v) as unknown) : v;
  return Array.isArray(x) ? (x as StoredCandle[]) : [];
};
const candleSigns = (v: unknown): CandleSign[] =>
  asCandles(v)
    .map((c) => ({ at: c.at ?? c.d, name: c.n ?? null, place: c.p ?? null }))
    .reverse();
export type MemorialView = {
  id: string;
  name: string;
  fullName: string | null;
  birthYear: number | null;
  deathDate: string | null;
  message: string | null;
  profilePhotoUrl: string | null;
  photoUrls: string[];
  tributes: Tribute[];
  candleCount: number;
  shared: boolean;
  /** El token del enlace público: solo se entrega a miembros de la familia. */
  shareToken?: string;
  /** Quién encendió cada vela (lo que quiso contar), de la más reciente a la más antigua. Solo para la familia. */
  candles?: CandleSign[];
  /** Claves de las fotos (para editar cuáles se quedan): solo se entregan a la familia, igual que el token. */
  photoKeys?: string[];
  profilePhotoKey?: string | null;
  createdAt?: string;
};

/** 24 bytes al azar en base64url (32 caracteres): la clave del enlace público. Web Crypto existe en Node 22 y en el navegador. */
const randomToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

type Row = Record<string, unknown> & { id: string };
const asTributes = (v: unknown): Tribute[] => {
  const x = typeof v === 'string' ? (JSON.parse(v) as unknown) : v;
  return Array.isArray(x) ? (x as Tribute[]) : [];
};
/** Lo que se muestra de un mensaje: nunca la identidad (sub) de quien lo escribió. */
const publicTribute = (t: Tribute & { sub?: unknown }): Tribute => ({ id: t.id, author: t.author, text: t.text, at: t.at, ...(t.pinned ? { pinned: true } : {}) });

/** Arma lo que se ve del memorial (con URLs firmadas). `withToken`: para la familia; el enlace público no lo incluye. */
/** `viewerSub`: quien mira (solo en la app): marca con `mine` sus propios mensajes para que pueda borrarlos. */
export async function buildMemorialView(m: Row, signUrl: (k: string) => Promise<string>, withToken: boolean, viewerSub?: string | null): Promise<MemorialView> {
  const keys = ((m.photoKeys as (string | null)[] | null) ?? []).filter((k): k is string => !!k && isMemorialKey(k));
  const profile = typeof m.profilePhotoKey === 'string' && isMemorialKey(m.profilePhotoKey) ? m.profilePhotoKey : null;
  return {
    id: m.id,
    name: String(m.name),
    fullName: (m.fullName as string | null) ?? null,
    birthYear: (m.birthYear as number | null) ?? null,
    deathDate: (m.deathDate as string | null) ?? null,
    message: (m.message as string | null) ?? null,
    profilePhotoUrl: profile ? await signUrl(profile) : null,
    photoUrls: await Promise.all(keys.map((k) => signUrl(k))),
    tributes: asTributes(m.tributes).map((t) => ({ ...publicTribute(t), ...(withToken && viewerSub && (t as { sub?: unknown }).sub === viewerSub ? { mine: true } : {}) })),
    candleCount: Number(m.candleCount ?? 0),
    shared: m.shared !== false,
    ...(withToken ? { shareToken: String(m.shareToken), photoKeys: keys, profilePhotoKey: profile, candles: candleSigns(m.candles) } : {}),
    createdAt: (m.createdAt as string | undefined) ?? undefined,
  };
}

export const MEMORIAL_FIELDS = ['buildMemorial', 'setMemorialShared', 'editMemorial', 'removeMemorial', 'addMemorialTribute', 'removeMemorialTribute', 'pinMemorialTribute', 'memorialView'];

type Args = Record<string, unknown>;

/**
 * Operaciones del memorial (media-url). Se crea antes de dar de baja a una persona porque la baja borra todo lo suyo:
 * las fotos elegidas se COPIAN a `memorials/<círculo>/`, y el memorial vive con el círculo (se borra con la cuenta).
 *  - buildMemorial: solo el administrador. - setMemorialShared / editMemorial / removeMemorial: solo el administrador.
 *  - addMemorialTribute: cualquier miembro del círculo (el nombre sale de su registro en el equipo).
 *  - removeMemorialTribute: el administrador o quien lo escribió. - pinMemorialTribute: solo el administrador (uno a la vez). - memorialView: miembros del círculo.
 */
export async function memorialOp(client: DataClient, deps: MemorialDeps, event: AppSyncResolverEvent<Args>, field: string): Promise<unknown> {
  const a = event.arguments as Args;
  const models = client.models;
  const uuid = deps.uuid ?? (() => crypto.randomUUID());

  const loadMemorial = async (id: unknown) => {
    const { data } = must(await models.Memorial.get({ id: String(id) }), 'Memorial.get');
    if (!data) throw new Error('Memorial no encontrado');
    return data as unknown as Row & { careCircleId: string; familyMembers?: (string | null)[] | null };
  };
  const loadCircle = async (id: string) => {
    const { data } = must(await models.CareCircle.get({ id }), 'CareCircle.get');
    if (!data) throw new Error('Círculo no encontrado');
    return data;
  };
  const requireAdmin = async (circleId: string) => {
    const circle = await loadCircle(circleId);
    if (!isCaller(circleAdmin(circle), event.identity)) throw new Error('Solo el administrador del círculo puede hacer esto.');
    return circle;
  };

  if (field === 'memorialView') {
    const m = await loadMemorial(a.memorialId);
    assertMember({ familyMembers: m.familyMembers, caregiverMembers: [] }, event.identity, true);
    return buildMemorialView(m, deps.signUrl, true, callerSub(event.identity));
  }

  if (field === 'buildMemorial') {
    const { data: elder } = must(await models.Elder.get({ id: String(a.elderId) }), 'Elder.get');
    if (!elder) throw new Error('Persona no encontrada');
    assertMember(elder, event.identity, true);
    const circle = await requireAdmin(elder.careCircleId);
    const photoIds = Array.isArray(a.photoIds) ? (a.photoIds as unknown[]).map(String) : [];
    const deathDate = typeof a.deathDate === 'string' && a.deathDate.trim() ? a.deathDate.trim() : null;
    const message = typeof a.message === 'string' && a.message.trim() ? a.message.trim() : null;
    const bad = firstMemorialError(validateMemorial({ deathDate, message, photoCount: photoIds.length, birthYear: elder.birthYear }));
    if (bad) throw new Error(bad);
    if (!deps.copyObject) throw new Error('No se pueden copiar las fotos.');

    // Solo fotos de esta persona (nunca una clave que mande la pantalla): se leen sus registros y se copia su archivo.
    const rows = await listAll((nextToken) => models.FamilyPhoto.listFamilyPhotoByElderId({ elderId: elder.id }, { nextToken }), 'FamilyPhoto');
    const chosen = photoIds.map((id) => rows.find((r) => r.id === id)).filter((r): r is NonNullable<typeof r> => !!r && typeof r.s3Key === 'string' && r.s3Key.startsWith('family-photos/') && !r.s3Key.includes('..'));
    const copy = async (from: string) => {
      const to = `memorials/${circle.id}/${uuid()}.jpg`;
      await deps.copyObject!(from, to);
      return to;
    };
    const copied: string[] = [];
    try {
      for (const r of chosen) copied.push(await copy(String(r.s3Key)));
      const profile = elder.photoKey && elder.photoKey.startsWith('elder-photos/') && !elder.photoKey.includes('..') ? await copy(elder.photoKey) : null;
      if (profile) copied.push(profile);
      const members = (circle.familyMembers ?? []).filter((x): x is string => !!x);
      const res = await models.Memorial.create({
        careCircleId: circle.id,
        name: elder.displayName || elder.name,
        fullName: elder.fullName ?? null,
        birthYear: elder.birthYear ?? null,
        deathDate,
        message,
        photoKeys: copied.filter((k) => k !== profile),
        profilePhotoKey: profile,
        shareToken: (deps.token ?? randomToken)(),
        shared: true,
        // AppSync guarda los campos JSON como texto (AWSJSON): un arreglo suelto da "Variable has an invalid value".
        tributes: JSON.stringify([]),
        candles: JSON.stringify([]),
        candleCount: 0,
        familyMembers: members,
      } as never);
      if (res.errors?.length || !res.data) throw new Error(res.errors?.[0]?.message ?? 'No se pudo crear el memorial.');
      const shown = elder.displayName || elder.name;
      await recordChange(client, { circle, identity: event.identity, kind: 'PERSONA', about: shown, text: `creó un memorial para ${shown}`, textEn: `created a memorial for ${shown}` });
      return { id: res.data.id, shareToken: (res.data as { shareToken: string }).shareToken, photos: copied.length };
    } catch (err) {
      // Si algo falló, no se dejan archivos huérfanos.
      for (const k of copied) await deps.deleteObject(k).catch(() => undefined);
      throw err;
    }
  }

  if (field === 'setMemorialShared') {
    const m = await loadMemorial(a.memorialId);
    await requireAdmin(m.careCircleId);
    const res = await models.Memorial.update({ id: m.id, shared: a.shared === true || a.shared === 'true' } as never);
    if (res.errors?.length) throw new Error(res.errors[0].message);
    return { id: m.id, shared: a.shared === true || a.shared === 'true' };
  }

  if (field === 'editMemorial') {
    const m = await loadMemorial(a.memorialId);
    const circle = await requireAdmin(m.careCircleId);
    const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
    const name = text(a.name) ?? '';
    const fullName = text(a.fullName);
    const deathDate = text(a.deathDate);
    const message = text(a.message);
    const birthYear = a.birthYear === null || a.birthYear === undefined || a.birthYear === '' ? null : Number(a.birthYear);
    // Fotos: solo se pueden conservar (y elegir como principal) las que el memorial ya tiene; nunca una clave que mande la pantalla.
    const current = [...((m.photoKeys as (string | null)[] | null) ?? []), m.profilePhotoKey as string | null].filter((k): k is string => !!k && isMemorialKey(k, circle.id));
    const keep = Array.isArray(a.keepKeys) ? (a.keepKeys as unknown[]).filter((k): k is string => typeof k === 'string' && !!k) : current;
    const foreign = keep.find((k) => !current.includes(k));
    if (foreign) throw new Error('Esa foto no pertenece a este memorial.');
    const keepSet = [...new Set(keep)];
    // Sin `profileKey` (no se mandó): la principal no cambia. `null` o vacío: se quita la principal.
    const currentProfile = typeof m.profilePhotoKey === 'string' && keep.includes(m.profilePhotoKey) ? m.profilePhotoKey : null;
    const profileKey = a.profileKey === undefined ? currentProfile : typeof a.profileKey === 'string' && a.profileKey ? a.profileKey : null;
    if (profileKey && !keepSet.includes(profileKey)) throw new Error('La foto principal debe ser una de las que se quedan.');
    const bad = firstMemorialError(validateMemorialEdit({ name, fullName, birthYear, deathDate, message, photoCount: keepSet.filter((k) => k !== profileKey).length }));
    if (bad) throw new Error(bad);
    const res = await models.Memorial.update({
      id: m.id,
      name,
      fullName,
      birthYear,
      deathDate,
      message,
      photoKeys: keepSet.filter((k) => k !== profileKey),
      profilePhotoKey: profileKey,
    } as never);
    if (res.errors?.length) throw new Error(res.errors[0].message);
    // Los archivos se borran después de guardar: si el borrado falla, el memorial ya quedó bien y solo sobra un archivo.
    for (const k of current.filter((x) => !keepSet.includes(x))) await deps.deleteObject(k).catch(() => undefined);
    await recordChange(client, { circle, identity: event.identity, kind: 'PERSONA', about: name, text: `editó el memorial de ${name}`, textEn: `edited the memorial for ${name}` });
    return { id: m.id, photos: keepSet.length };
  }

  if (field === 'removeMemorial') {
    const m = await loadMemorial(a.memorialId);
    const circle = await requireAdmin(m.careCircleId);
    const keys = [...((m.photoKeys as (string | null)[] | null) ?? []), m.profilePhotoKey as string | null].filter((k): k is string => !!k && isMemorialKey(k));
    for (const k of keys) await deps.deleteObject(k);
    const res = await models.Memorial.delete({ id: m.id });
    if (res.errors?.length) throw new Error(res.errors[0].message);
    await recordChange(client, { circle, identity: event.identity, kind: 'PERSONA', about: String(m.name), text: `borró el memorial de ${String(m.name)}`, textEn: `deleted the memorial for ${String(m.name)}` });
    return { id: m.id, deleted: true };
  }

  if (field === 'addMemorialTribute') {
    const m = await loadMemorial(a.memorialId);
    // Cualquier miembro del círculo (familia o cuidadora) puede dejar un mensaje.
    const circle = await loadCircle(m.careCircleId);
    if (!isListed([circle.familyMembers, circle.caregiverMembers], event.identity)) throw new Error('No autorizado');
    const bad = validateTribute(a.text);
    if (bad) throw new Error(bad.es);
    const tributes = asTributes(m.tributes);
    if (tributes.length >= MEMORIAL_LIMITS.tributes) throw new Error(`El memorial ya tiene ${MEMORIAL_LIMITS.tributes} mensajes.`);
    const sub = callerSub(event.identity);
    const members = await listAll((nextToken) => models.CareMember.listCareMemberByCareCircleId({ careCircleId: circle.id }, { nextToken }), 'CareMember');
    const me = members.find((x) => !!sub && x.cognitoSub === sub && x.active !== false);
    const tribute: Tribute & { sub?: string | null } = { id: uuid(), author: me?.displayName?.trim() || 'Alguien de la familia', text: String(a.text).trim(), at: new Date().toISOString(), sub };
    const res = await models.Memorial.update({ id: m.id, tributes: JSON.stringify([...tributes, tribute]) } as never);
    if (res.errors?.length) throw new Error(res.errors[0].message);
    return { id: tribute.id };
  }

  if (field === 'removeMemorialTribute') {
    const m = await loadMemorial(a.memorialId);
    const circle = await loadCircle(m.careCircleId);
    const tributes = asTributes(m.tributes) as (Tribute & { sub?: string | null })[];
    const t = tributes.find((x) => x.id === a.tributeId);
    if (!t) throw new Error('Mensaje no encontrado');
    const sub = callerSub(event.identity);
    if (!isCaller(circleAdmin(circle), event.identity) && !(sub && t.sub === sub)) throw new Error('Solo quien lo escribió o el administrador pueden borrarlo.');
    const res = await models.Memorial.update({ id: m.id, tributes: JSON.stringify(tributes.filter((x) => x.id !== t.id)) } as never);
    if (res.errors?.length) throw new Error(res.errors[0].message);
    return { id: t.id, deleted: true };
  }

  if (field === 'pinMemorialTribute') {
    const m = await loadMemorial(a.memorialId);
    const circle = await requireAdmin(m.careCircleId);
    const tributes = asTributes(m.tributes) as (Tribute & { sub?: string | null })[];
    const t = tributes.find((x) => x.id === a.tributeId);
    if (!t) throw new Error('Mensaje no encontrado');
    const pin = a.pinned === true || a.pinned === 'true';
    // Uno a la vez: destacar uno quita el destacado del anterior.
    const next = tributes.map(({ pinned: _p, ...x }) => (pin && x.id === t.id ? { ...x, pinned: true } : x));
    const res = await models.Memorial.update({ id: m.id, tributes: JSON.stringify(next) } as never);
    if (res.errors?.length) throw new Error(res.errors[0].message);
    await recordChange(client, { circle, identity: event.identity, kind: 'PERSONA', about: String(m.name), text: pin ? `destacó un mensaje de ${t.author} en el memorial de ${String(m.name)}` : `quitó el destacado del memorial de ${String(m.name)}`, textEn: pin ? `pinned a message from ${t.author} on the memorial for ${String(m.name)}` : `unpinned the message on the memorial for ${String(m.name)}` });
    return { id: t.id, pinned: pin };
  }

  throw new Error(`Operación no soportada: ${field}`);
}
