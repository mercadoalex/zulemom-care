import type { AppSyncResolverEvent } from 'aws-lambda';
import type { DataClient } from '../shared/notify-log';
import { must } from '../shared/data';
import { assertMember, isCaller } from '../shared/auth';
import { circleAdmin, syncCircleMembership } from '../shared/membership';
import { elderDisplayName } from '../shared/elder';
import { normalizeTabletCode, tabletEmail } from '../shared/tablet';

/** Lo mínimo de Cognito para la cuenta de la tableta (en la Lambda, el SDK; en las pruebas y el demo, en memoria). */
export type TabletCognitoPort = {
  /** Crea el usuario con una contraseña permanente, sin mandar correo. */
  createDevice(email: string, password: string): Promise<{ username: string; sub: string }>;
  addToTabletGroup(username: string): Promise<void>;
  deleteUser(username: string): Promise<void>;
};
export type TabletDeps = { cognito: TabletCognitoPort; password: () => string; now?: () => Date };
export type LinkResult = { username: string; password: string; elderId: string; elderName: string };

/**
 * /tableta → "Vincular": canjea el código por la cuenta de la tableta. Sin sesión (Function URL); el código es la
 * credencial: 8 caracteres, vence en 15 minutos y se usa una sola vez. Los errores son genéricos (no dicen si el
 * código existe).
 */
export async function linkTablet(client: DataClient, deps: TabletDeps, rawCode: string): Promise<LinkResult> {
  const now = (deps.now ?? (() => new Date()))();
  const code = normalizeTabletCode(rawCode);
  if (!code) throw new Error('Revise el código: son 8 letras y números.');
  const { data } = must(await client.models.TabletLink.listTabletLinkByCode({ code }), 'TabletLink by code');
  const link = data.find((l) => l.status === 'PENDING' && new Date(l.expiresAt).getTime() > now.getTime());
  if (!link) throw new Error('Ese código no sirve o ya venció. Genere otro en Configuración › Tableta.');
  // Primero se "gasta" el código: si dos tabletas lo usan al mismo tiempo, la segunda ya no lo encuentra PENDING.
  const used = await client.models.TabletLink.update({ id: link.id, code: `usado-${link.id}`, status: 'LINKED', linkedAt: now.toISOString() });
  if (used.errors?.length) throw new Error(used.errors[0].message);

  const password = deps.password();
  const user = await deps.cognito.createDevice(tabletEmail(link.id), password);
  await deps.cognito.addToTabletGroup(user.username);
  await syncCircleMembership(client, link.careCircleId, { removeSubs: [], add: { identity: `${user.sub}::${user.username}`, role: 'CAREGIVER' } });
  const saved = await client.models.TabletLink.update({ id: link.id, cognitoUsername: user.username, cognitoSub: user.sub });
  if (saved.errors?.length) throw new Error(saved.errors[0].message);
  const { data: elder } = await client.models.Elder.get({ id: link.elderId });
  return { username: user.username, password, elderId: link.elderId, elderName: elderDisplayName(elder) };
}

/** Configuración › Tableta › Desvincular: solo el administrador. Quita la tableta del círculo y borra su cuenta. */
export async function unlinkTablet(client: DataClient, deps: TabletDeps, event: AppSyncResolverEvent<{ linkId: string }>) {
  const { data: link } = must(await client.models.TabletLink.get({ id: event.arguments.linkId }), 'TabletLink.get');
  if (!link) throw new Error('Tableta no encontrada');
  assertMember(link, event.identity, true);
  const { data: circle } = must(await client.models.CareCircle.get({ id: link.careCircleId }), 'CareCircle.get');
  if (!circle || !isCaller(circleAdmin(circle), event.identity)) throw new Error('Solo el administrador del círculo puede desvincular una tableta.');
  // Primero se quita el acceso a los datos (efecto inmediato) y después la cuenta; si algo falla, se puede repetir.
  if (link.cognitoSub) await syncCircleMembership(client, link.careCircleId, { removeSubs: [link.cognitoSub] });
  if (link.cognitoUsername) await deps.cognito.deleteUser(link.cognitoUsername).catch((e: { name?: string }) => {
    if (e?.name !== 'UserNotFoundException') throw e;
  });
  const res = await client.models.TabletLink.update({ id: link.id, status: 'REVOKED' });
  if (res.errors?.length) throw new Error(res.errors[0].message);
  return { id: link.id, status: 'REVOKED' };
}
