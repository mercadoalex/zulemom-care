import type { AppSyncResolverEvent } from 'aws-lambda';
import type { DataClient } from '../shared/notify-log';
import { must } from '../shared/data';
import { assertMember, isCaller } from '../shared/auth';
import { circleAdmin, syncCircleMembership } from '../shared/membership';
import { duplicateEmailMessage, findDuplicateEmail } from '../shared/member-validation';
import { listAll } from '../shared/notify-log';
import { escapeHtml } from '../shared/report-email';
import { recordChange } from '../shared/change-log';
import { memberRemovedText } from '../shared/changes';

export type InviteArgs = { memberId: string };

/** Lo mínimo de Cognito que usa la invitación (en la Lambda es el SDK; en las pruebas y el demo, uno en memoria). */
export type CognitoPort = {
  /** El usuario con ese correo, o null si no existe. `status`: UserStatus de Cognito (FORCE_CHANGE_PASSWORD, CONFIRMED...). */
  findByEmail(email: string): Promise<{ username: string; sub: string; status: string } | null>;
  /** Crea el usuario con una contraseña temporal, sin que Cognito mande correo (lo manda la app). */
  create(email: string, tempPassword: string): Promise<{ username: string; sub: string }>;
  /** Pone una contraseña temporal nueva (para reenviar una invitación que no se usó). */
  setTempPassword(username: string, tempPassword: string): Promise<void>;
  addToGroup(username: string, group: 'FAMILY' | 'CAREGIVER'): Promise<void>;
};

export type InviteDeps = {
  cognito: CognitoPort;
  sendEmail: (m: { to: string; subject: string; text: string; html: string }) => Promise<void>;
  tempPassword: () => string;
  appUrl?: string;
  now?: () => Date;
};

/**
 * INVITED: se creó la cuenta y se mandó el correo con la contraseña temporal.
 * RESENT: la cuenta ya existía pero nunca se usó; se mandó una contraseña temporal nueva.
 * GRANTED: la persona ya tenía cuenta (por ejemplo, de otro círculo); se le dio acceso y se le avisó por correo.
 * EMAIL_FAILED: el acceso quedó listo pero el correo no salió; se puede volver a invitar.
 */
export type InviteStatus = 'INVITED' | 'RESENT' | 'GRANTED' | 'EMAIL_FAILED';
export type InviteResult = { status: InviteStatus; memberId: string; email: string; updated: number };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Contraseña temporal fácil de dictar o copiar: sin letras que se confunden (0/O, 1/l/I) y con mayúscula, minúscula,
 * número y símbolo (la política de contraseñas por defecto de Amplify). `rand(n)` devuelve un entero en [0, n).
 */
export function makeTempPassword(rand: (n: number) => number): string {
  const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789'];
  const pick = (s: string) => s[rand(s.length)];
  const block = () => Array.from({ length: 4 }, (_, i) => pick(sets[i % 3])).join('');
  return `${block()}-${block()}-${block()}`; // 14 caracteres, el guion es el símbolo
}

/**
 * inviteCareMember: da a un miembro del equipo acceso real a la app.
 *
 * Quién puede: el ADMINISTRADOR del círculo del miembro (y debe estar en la familia) (la Lambda entra a Data por IAM, así que esta comprobación
 * es la barrera). Pasos, en este orden para que nadie entre antes de tener acceso:
 *  1. Buscar o crear el usuario de Cognito con el correo del miembro (contraseña temporal; Cognito no manda correo).
 *  2. Agregarlo al grupo de su rol (FAMILY o CAREGIVER).
 *  3. Poner su identidad "sub::username" en la lista de su rol en el círculo y en todos sus registros, y quitarla de la
 *     otra lista (cambio de rol). Si el miembro estaba ligado a otra cuenta (se corrigió el correo), esa cuenta pierde
 *     el acceso.
 *  4. Guardar cognitoSub e invitedAt en el CareMember.
 *  5. Mandar el correo (desde la identidad de SES de la app).
 * Se puede repetir sin riesgo: sirve para reenviar la invitación o terminar una que se cortó.
 */
export async function inviteCareMember(client: DataClient, deps: InviteDeps, event: AppSyncResolverEvent<InviteArgs>): Promise<InviteResult> {
  const { data: member } = must(await client.models.CareMember.get({ id: event.arguments.memberId }), 'CareMember.get');
  if (!member) throw new Error('Miembro no encontrado');
  assertMember(member, event.identity, true);
  // Solo el administrador del círculo invita (uno solo: quien registró a la persona).
  const { data: adminCircle } = must(await client.models.CareCircle.get({ id: member.careCircleId }), 'CareCircle.get');
  if (!adminCircle || !isCaller(circleAdmin(adminCircle), event.identity)) throw new Error('Solo el administrador del círculo puede invitar.');
  if (member.active === false) throw new Error('El miembro está desactivado. Reactívelo antes de invitarlo.');
  const email = (member.email ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new Error(`${member.displayName} no tiene un correo válido.`);
  const role = member.role === 'CAREGIVER' ? 'CAREGIVER' : 'FAMILY';
  // Datos viejos: si otro miembro del círculo ya usa ese correo, la invitación los dejaría compartiendo cuenta.
  const team = await listAll((nextToken) => client.models.CareMember.listCareMemberByCareCircleId({ careCircleId: member.careCircleId }, { nextToken }), 'CareMember');
  const dup = findDuplicateEmail(team, email, member.id);
  if (dup) throw new Error(duplicateEmailMessage(dup).es);

  const caller = (event.identity as { sub?: string } | null)?.sub;
  let user = await deps.cognito.findByEmail(email);
  if (user && user.sub === caller && role !== 'FAMILY') throw new Error('No puede quitarse a sí mismo el acceso de familia.');

  let password: string | null = null;
  let status: InviteStatus;
  if (!user) {
    password = deps.tempPassword();
    user = { ...(await deps.cognito.create(email, password)), status: 'FORCE_CHANGE_PASSWORD' };
    status = 'INVITED';
  } else if (user.status === 'FORCE_CHANGE_PASSWORD') {
    password = deps.tempPassword();
    await deps.cognito.setTempPassword(user.username, password);
    status = 'RESENT';
  } else {
    status = 'GRANTED';
  }
  await deps.cognito.addToGroup(user.username, role);

  const oldSub = member.cognitoSub && member.cognitoSub !== user.sub ? [member.cognitoSub] : [];
  const updated = await syncCircleMembership(client, member.careCircleId, { removeSubs: oldSub, add: { identity: `${user.sub}::${user.username}`, role } });
  const now = (deps.now ?? (() => new Date()))();
  // Con contraseña temporal nueva (INVITED o RESENT) la persona todavía no ha respondido: se borra su verificación. Si ya tenía
  // cuenta propia (GRANTED) es que ya entró alguna vez: queda verificada.
  const verifiedAt = status === 'GRANTED' ? (member.verifiedAt ?? now.toISOString()) : null;
  const saved = await client.models.CareMember.update({ id: member.id, cognitoSub: user.sub, invitedAt: now.toISOString(), verifiedAt });
  if (saved.errors?.length) throw new Error(saved.errors[0].message);

  const circle = must(await client.models.CareCircle.get({ id: member.careCircleId }), 'CareCircle.get').data;
  try {
    await deps.sendEmail(inviteEmail({ to: email, name: member.displayName, circleName: circle?.name ?? '', role, password, appUrl: deps.appUrl }));
  } catch (e) {
    // Nunca se registra la contraseña: solo el error del proveedor.
    console.error('inviteCareMember: no se pudo mandar el correo', (e as Error).message);
    status = 'EMAIL_FAILED';
  }
  return { status, memberId: member.id, email, updated };
}

/** El correo de invitación (o de aviso de acceso, si `password` es null). En español, como el resto de los correos. */
export function inviteEmail(o: { to: string; name: string; circleName: string; role: 'FAMILY' | 'CAREGIVER'; password: string | null; appUrl?: string }) {
  const what = o.role === 'FAMILY' ? 'como familia' : 'como cuidador/a';
  const subject = o.password ? 'Su invitación a Zulemom Care' : 'Ya tiene acceso en Zulemom Care';
  const where = o.circleName ? ` en «${o.circleName}»` : '';
  const lines = [
    `Hola, ${o.name}:`,
    `Recibió una invitación a Zulemom Care ${what}${where}. Zulemom Care ayuda a la familia y a quien cuida a coordinar medicinas, cuidados y avisos.`,
    ...(o.password
      ? [
          `Para entrar, abra ${o.appUrl ?? 'la app'} y escriba:`,
          `Correo: ${o.to}`,
          `Contraseña temporal: ${o.password}`,
          'La app le pedirá crear su propia contraseña al entrar. La contraseña temporal vence en 7 días; si se vence, pida una invitación nueva.',
        ]
      : [`Entre con su cuenta de siempre${o.appUrl ? ` en ${o.appUrl}` : ''}. Si ya tenía la app abierta, salga y vuelva a entrar para ver el nuevo acceso.`]),
    'Si no esperaba este correo, puede ignorarlo.',
    'Cuidar juntos a quien nos cuidó.',
  ];
  const text = lines.join('\n\n');
  const p = (s: string, extra = '') => `<p style="margin:0 0 16px${extra}">${escapeHtml(s)}</p>`;
  const creds = o.password
    ? `<table role="presentation" style="margin:0 0 16px;border-collapse:collapse;font-size:20px"><tr><td style="padding:4px 12px 4px 0">Correo</td><td style="padding:4px 0"><strong>${escapeHtml(o.to)}</strong></td></tr><tr><td style="padding:4px 12px 4px 0">Contraseña temporal</td><td style="padding:4px 0;font-family:monospace;font-size:22px"><strong>${escapeHtml(o.password)}</strong></td></tr></table>`
    : '';
  const button = o.appUrl
    ? `<p style="margin:0 0 20px"><a href="${escapeHtml(o.appUrl)}" style="display:inline-block;background:#D95D39;color:#fff;font-weight:bold;text-decoration:none;padding:14px 22px;border-radius:10px">Abrir Zulemom Care</a></p>`
    : '';
  const intro = lines.slice(0, 2).map((s) => p(s)).join('');
  const rest = o.password ? p(lines[5]) : p(lines[2]);
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head><body style="margin:0;background:#FAF4EC"><div style="max-width:560px;margin:0 auto;padding:24px;font-family:Arial,Helvetica,sans-serif;font-size:18px;line-height:1.5;color:#1B2A4A">${intro}${creds}${button}${rest}${p(lines[lines.length - 2], ';font-size:16px')}${p(lines[lines.length - 1], ';font-style:italic;color:#D95D39')}</div></body></html>`;
  return { to: o.to, subject, text, html };
}

export type DeactivateResult = { memberId: string; active: false; updated: number; hadAccess: boolean };

/**
 * deactivateCareMember: desactiva a un miembro del equipo y le QUITA EL ACCESO: su identidad sale del círculo y de
 * todos sus registros (syncCircleMembership). Para cuidadoras de reemplazo que dejan de venir.
 * Solo el administrador; no puede desactivarse a sí mismo. Su cuenta de Cognito no se borra (puede estar en otros
 * círculos). Para volver a darle acceso: Reactivar y "Volver a invitar".
 */
export async function deactivateCareMember(client: DataClient, event: AppSyncResolverEvent<InviteArgs>): Promise<DeactivateResult> {
  const { data: member } = must(await client.models.CareMember.get({ id: event.arguments.memberId }), 'CareMember.get');
  if (!member) throw new Error('Miembro no encontrado');
  assertMember(member, event.identity, true);
  const { data: circle } = must(await client.models.CareCircle.get({ id: member.careCircleId }), 'CareCircle.get');
  const i = event.identity as { sub?: string; username?: string } | null;
  const admin = circle ? circleAdmin(circle) : null;
  if (!isCaller(admin, event.identity)) throw new Error('Solo el administrador del círculo puede desactivar a alguien.');
  if (member.cognitoSub && (member.cognitoSub === i?.sub || admin?.startsWith(`${member.cognitoSub}::`))) throw new Error('El administrador no se puede desactivar. Primero ceda el papel.');
  // Primero se quita el acceso y después se marca inactivo: si algo falla, se puede repetir.
  const updated = member.cognitoSub ? await syncCircleMembership(client, member.careCircleId, { removeSubs: [member.cognitoSub] }) : 0;
  // Sin cognitoSub ya no cuenta como "tiene acceso"; al volver a invitarla se liga de nuevo a su cuenta.
  const res = await client.models.CareMember.update({ id: member.id, active: false, cognitoSub: null });
  if (res.errors?.length) throw new Error(res.errors[0].message);
  return { memberId: member.id, active: false, updated, hadAccess: !!member.cognitoSub };
}

export type DeleteResult = { memberId: string; deleted: true; updated: number };

/**
 * deleteCareMember: borra para siempre a un miembro del equipo que YA está desactivado. Solo el administrador.
 * Se borran su ficha (nombre, correo, teléfono, horario) y sus preferencias de aviso. Lo que anotó queda en el historial
 * del círculo, sin su nombre. Su cuenta de Cognito no se toca (puede estar en otros círculos); sin pertenecer a ningún
 * círculo no ve nada. Si se vuelve a invitar su correo, se agrega como una persona nueva.
 */
export async function deleteCareMember(client: DataClient, event: AppSyncResolverEvent<InviteArgs>): Promise<DeleteResult> {
  const { data: member } = must(await client.models.CareMember.get({ id: event.arguments.memberId }), 'CareMember.get');
  if (!member) throw new Error('Miembro no encontrado');
  assertMember(member, event.identity, true);
  const { data: circle } = must(await client.models.CareCircle.get({ id: member.careCircleId }), 'CareCircle.get');
  const i = event.identity as { sub?: string; username?: string } | null;
  const admin = circle ? circleAdmin(circle) : null;
  if (!circle || !isCaller(admin, event.identity)) throw new Error('Solo el administrador del círculo puede borrar a alguien.');
  if (member.cognitoSub && (member.cognitoSub === i?.sub || admin?.startsWith(`${member.cognitoSub}::`))) throw new Error('El administrador no se puede borrar. Primero ceda el papel.');
  if (member.active !== false) throw new Error('Primero hay que desactivar a la persona; después se puede borrar.');
  // Por si quedó con acceso (datos viejos), se le quita antes de borrar. Si algo falla, se puede repetir.
  const updated = member.cognitoSub ? await syncCircleMembership(client, member.careCircleId, { removeSubs: [member.cognitoSub] }) : 0;
  const prefs = must(await client.models.NotificationPreference.listNotificationPreferenceByMemberId({ memberId: member.id }), 'NotificationPreference').data;
  for (const p of prefs) {
    const r = await client.models.NotificationPreference.delete({ id: p.id });
    if (r.errors?.length) throw new Error(r.errors[0].message);
  }
  const res = await client.models.CareMember.delete({ id: member.id });
  if (res.errors?.length) throw new Error(res.errors[0].message);
  await recordChange(client, { circle, identity: event.identity, kind: 'EQUIPO', text: memberRemovedText(member.displayName), textEn: memberRemovedText(member.displayName, 'en') });
  return { memberId: member.id, deleted: true, updated };
}
