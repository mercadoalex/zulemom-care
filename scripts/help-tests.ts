/**
 * "Necesito ayuda" (shared/help.ts): qué necesita, a quién se avisa (cuidadora de turno o familia), la revisión de los
 * 5 minutos y el enlace "Ya voy". Se llama desde logic-test.ts.
 */
import { ackSpeech, ackToTell, helpAnswer, helpReply, isPlainHelp } from '../amplify/functions/shared/help';
import { helpSmsText } from '../amplify/functions/shared/sms-alert';
import { escalateHelp, helpToken, notifyAlert } from '../amplify/functions/alert-notifier/logic';
import { ackHelp } from '../amplify/functions/help-ack/logic';
import { respond } from '../amplify/functions/voice-brain/logic';
import { mxLocalToUtc } from '../amplify/functions/shared/time';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;

export async function helpTests(check: Check) {
  check('pregunta solo con "necesito ayuda" sin más', isPlainHelp('necesito ayuda') && isPlainHelp('ayúdame') && !isPlainHelp('auxilio') && !isPlainHelp('ayuda, me duele el pecho') && !isPlainHelp('llama a mi familia, necesito ayuda'));
  check('respuesta: algo práctico, se siente mal, urgente, nada', helpAnswer('mi pomada') === 'ALGO' && helpAnswer('necesito algo') === 'ALGO' && helpAnswer('agua') === 'ALGO' && helpAnswer('me siento mal') === 'MAL' && helpAnswer('me duele la rodilla') === 'MAL' && helpAnswer('es urgente') === 'URGENTE' && helpAnswer('no, nada') === 'NADA');
  check('ante la duda, urgente: alarma, silencio o algo que no se entiende', helpAnswer('me duele mucho el pecho') === 'URGENTE' && helpAnswer('sin respuesta') === 'URGENTE' && helpAnswer('') === 'URGENTE' && helpAnswer('mmm pues') === 'URGENTE' && helpAnswer('sí') === 'URGENTE');
  check('lo que se le dice (de tú)', helpReply('ALGO', ['Rosa']) === 'Ya le avisé a Rosa. Ahorita viene.' && helpReply('ALGO', []) === 'Ya le avisé a tu familia. Alguien te va a contestar pronto.' && /^Ya les avisé a Rosa y a tu familia\./.test(helpReply('MAL', ['Rosa'])));
  const tok = helpToken();
  check('token: 20 caracteres base64url, distintos', /^[A-Za-z0-9_-]{20}$/.test(tok) && tok !== helpToken());
  const sms = helpSmsText({ elder: { name: 'Zulemom' }, need: 'ALGO', reason: 'Zulemom necesita algo: "' + 'mi pomada para las rodillas, la que está en el cajón del buró junto a los lentes y el control de la tele'.repeat(2) + '"', createdAt: mxLocalToUtc('2026-12-14', '10:42'), ackUrl: `https://main.d146fhslf32hq0.amplifyapp.com/voy/${tok}` });
  check('SMS: cabe en 160 y nunca recorta el enlace', sms.length <= 160 && sms.endsWith(`/voy/${tok}`) && sms.startsWith('Zulemom necesita algo: "mi pomada'), sms);
  check('SMS urgente y de revisión', /^Rosa no contesto\. Zulemom pide ayuda URGENTE 10:42\. Avisa que vas: /.test(helpSmsText({ elder: { name: 'Zulemom' }, need: 'URGENTE', reason: 'x', createdAt: mxLocalToUtc('2026-12-14', '10:42'), ackUrl: 'https://a.mx/voy/x', escalated: 'Rosa' })));

  // Lunes 14 de diciembre a las 10:00: Rosa (L, Mi, V de 9 a 4) está de turno. Alejandro y Gaby tienen los SMS encendidos.
  const mk = () => {
    const db = createFakeClient();
    const F = ['ale::ale', 'gaby::gaby'], C = ['rosa::rosa'];
    const m = { familyMembers: F, caregiverMembers: C };
    const circle = db.seed('CareCircle', { name: 'Casa', ...m });
    const elder = db.seed('Elder', { careCircleId: circle.id, name: 'Zulemom', ...m });
    const rosa = db.seed('CareMember', { careCircleId: circle.id, ...m, displayName: 'Rosa', role: 'CAREGIVER', active: true, phoneE164: '+525511111111', workDays: [1, 3, 5], workFrom: '09:00', workTo: '16:00' });
    const ale = db.seed('CareMember', { careCircleId: circle.id, ...m, displayName: 'Alejandro', role: 'FAMILY', active: true, phoneE164: '+525522222222' });
    const gaby = db.seed('CareMember', { careCircleId: circle.id, ...m, displayName: 'Gaby', role: 'FAMILY', active: true, phoneE164: '+525533333333' });
    for (const x of [ale, gaby]) db.seed('NotificationPreference', { careCircleId: circle.id, memberId: x.id, smsAlerts: true, dailyEmail: false, ...m });
    return { db, elder, rosa };
  };
  const sent: { to: string; body: string }[] = [];
  const scheduled: string[] = [];
  const deps = (now: Date) => ({ now, appUrl: 'https://app.mx', sendSms: async (x: { to: string; body: string }) => void sent.push(x), scheduleEscalation: async (id: string) => void scheduled.push(id) });
  const ask = (db: ReturnType<typeof mk>['db'], elderId: string, utterance: string, now: Date, helpPending = false) =>
    respond(db.client, { arguments: { elderId, utterance, channel: 'web', locale: 'es-MX', helpPending }, identity: { sub: 'ale', username: 'ale' }, fieldName: 'voiceBrain' } as never, { signAudioUrl: async (k) => k, now: () => now });

  {
    const now = mxLocalToUtc('2026-12-14', '10:00');
    const { db, elder } = mk();
    const q = await ask(db, elder.id, 'necesito ayuda', now);
    check('voz: "necesito ayuda" pregunta qué necesita, sin alerta', q.intent === 'CALL_FAMILY' && q.actions.some((a) => a.type === 'HELP_ASK') && db.rows('Alert').length === 0, q.replyText);
    const r = await ask(db, elder.id, 'mi pomada', now, true);
    const alert = db.rows('Alert')[0];
    alert.createdAt = now.toISOString(); // el cliente en memoria pone la hora real; la prueba usa una fecha fija
    check('voz: "mi pomada" avisa a Rosa (de turno)', r.intent === 'HELP_REPLY' && r.replyText === 'Ya le avisé a Rosa. Ahorita viene.' && alert?.need === 'ALGO' && alert.routeTo === 'TURNO' && alert.severity === 'DECISION' && /necesita algo: "mi pomada"/.test(String(alert.reason)), r.replyText);
    sent.length = 0; scheduled.length = 0;
    await notifyAlert(db.client, String(alert.id), deps(now));
    check('aviso: solo a Rosa, con su enlace, y se programa la revisión', sent.map((x) => x.to).join() === '+525511111111' && /Si vas, toca: https:\/\/app\.mx\/voy\/[A-Za-z0-9_-]{20}$/.test(sent[0]?.body ?? '') && scheduled.join() === String(alert.id), JSON.stringify(sent));
    const token = String(sent[0].body.match(/voy\/(\S+)$/)?.[1]);

    const peek = await ackHelp(db.client, token, false, now);
    check('enlace: abrirlo solo muestra de qué se trata (no contesta)', peek.to === 'Rosa' && peek.need === 'ALGO' && !peek.ackByName && !db.rows('Alert')[0].ackAt);
    sent.length = 0;
    const later = new Date(now.getTime() + 5 * 60_000);
    const esc = await escalateHelp(db.client, String(alert.id), deps(later));
    check('revisión a los 5 min sin respuesta: a la familia ("Rosa no contesto"), una sola vez', esc.outcome === 'DONE' && sent.map((x) => x.to).sort().join() === '+525522222222,+525533333333' && sent.every((x) => x.body.startsWith('Rosa no contesto. Zulemom necesita algo')) && (await escalateHelp(db.client, String(alert.id), deps(later))).outcome === 'IGNORED', JSON.stringify(sent));

    const ok = await ackHelp(db.client, token, true, later);
    check('"Ya voy": anota a Rosa; un segundo "Ya voy" no lo cambia', ok.ackByName === 'Rosa' && !!db.rows('Alert')[0].ackAt && (await ackHelp(db.client, token, true, later)).ackByName === 'Rosa');
    const tell = ackToTell(db.rows('Alert') as never[], later) as { ackByName?: string } | undefined;
    check('se le dice a ella una vez: "Rosa ya viene en camino."', tell?.ackByName === 'Rosa' && ackSpeech('Rosa Pérez') === 'Rosa ya viene en camino.' && !ackToTell([{ ...db.rows('Alert')[0], ackTold: true }] as never[], later));
    let bad = '';
    try { await ackHelp(db.client, 'x', true, later); } catch (e) { bad = (e as Error).message; }
    let old = '';
    try { await ackHelp(db.client, token, false, new Date(now.getTime() + 25 * 3_600_000)); } catch (e) { old = (e as Error).message; }
    check('enlace inválido o vencido (24 h)', bad === 'Enlace no válido' && old === 'Este enlace ya venció');
  }
  {
    // Martes: no le toca a Rosa. "Necesito algo" va directo a la familia y no se programa revisión.
    const now = mxLocalToUtc('2026-12-15', '10:00');
    const { db, elder } = mk();
    const r = await ask(db, elder.id, 'necesito algo', now, true);
    sent.length = 0; scheduled.length = 0;
    await notifyAlert(db.client, String(db.rows('Alert')[0].id), deps(now));
    check('sin nadie de turno: "algo" va a la familia, sin revisión', r.replyText === 'Ya le avisé a tu familia. Alguien te va a contestar pronto.' && sent.map((x) => x.to).sort().join() === '+525522222222,+525533333333' && scheduled.length === 0, JSON.stringify([r.replyText, sent]));
  }
  {
    // Lunes, "me siento mal": a Rosa y a la familia a la vez, URGENT (de noche también llega).
    const now = mxLocalToUtc('2026-12-14', '11:00');
    const { db, elder } = mk();
    await ask(db, elder.id, 'me siento mal', now, true);
    const a = db.rows('Alert')[0];
    sent.length = 0; scheduled.length = 0;
    await notifyAlert(db.client, String(a.id), deps(now));
    check('"me siento mal": a Rosa y a la familia, sin esperar', a.severity === 'URGENT' && a.need === 'MAL' && a.routeTo === 'TODOS' && sent.map((x) => x.to).sort().join() === '+525511111111,+525522222222,+525533333333' && scheduled.length === 0, JSON.stringify(sent));
    const n = await ask(db, elder.id, 'no, nada', now, true);
    check('"no, nada" no crea aviso', n.replyText.startsWith('Está bien.') && db.rows('Alert').length === 1);
  }
}
