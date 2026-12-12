/**
 * Pruebas del plan de respaldo (shared/coverage.ts): días sin cuidadora, aviso a la familia (con check-doses real y
 * sin repetir), mensaje para pedir reemplazo y enlaces. Se llama desde logic-test.ts.
 */
import { askedDay, caregiverReply, coverageAlerts, dayPlan, onDuty, workDaysText, dayCoverage, dayName, gaps, nextDays, replacementMessage, telUrl, websiteUrl, whatsappUrl } from '../amplify/functions/shared/coverage';
import { runCheckDoses } from '../amplify/functions/check-doses/logic';
import { alertKind, smsPhrase } from '../amplify/functions/shared/sms-alert';
import { mxLocalToUtc } from '../amplify/functions/shared/time';
import { createFakeClient } from './fake-data-client';
import { classify } from '../amplify/functions/voice-brain/classify';
import { respond } from '../amplify/functions/voice-brain/logic';

type Check = (name: string, ok: boolean, detail?: string) => void;

export async function coverageTests(check: Check) {
  const now = mxLocalToUtc('2026-12-11', '09:00'); // viernes
  check('fechas: "sábado 12 de diciembre"; los próximos días empiezan hoy (CDMX)', dayName('2026-12-12') === 'sábado 12 de diciembre' && nextDays(now, 3).join() === '2026-12-11,2026-12-12,2026-12-13' && nextDays(mxLocalToUtc('2026-12-11', '23:30'), 1)[0] === '2026-12-11');
  const e = [
    { date: '2026-12-12', kind: 'DESCANSO', who: 'Rosa' },
    { date: '2026-12-13', kind: 'DESCANSO', who: 'Rosa' },
    { date: '2026-12-13', kind: 'CUBRE', who: 'Gaby' },
  ];
  check('cobertura: descansa y nadie cubre = sin cuidadora; si alguien cubre, no; un día sin registros es normal', dayCoverage(e, '2026-12-12').uncovered && !dayCoverage(e, '2026-12-13').uncovered && dayCoverage(e, '2026-12-13').covering.join() === 'Gaby' && !dayCoverage(e, '2026-12-14').uncovered);
  check('cobertura: días sin cuidadora en las próximas 2 semanas', gaps(e, now).map((d) => d.ymd).join() === '2026-12-12');
  const alerts = coverageAlerts('Zulemom', e, now);
  check('aviso: mañana sin cuidadora, con la fecha y quién descansa', alerts.length === 1 && alerts[0].reason === 'Zulemom: mañana no hay quien la cuide (sin cuidadora el sábado 12 de diciembre; descansa Rosa). Pidan un reemplazo en la app.' && alerts[0].severity === 'DECISION', JSON.stringify(alerts));
  check('aviso: antes de las 8:00 no; hoy sin cuidadora dice "hoy"', coverageAlerts('Zulemom', e, mxLocalToUtc('2026-12-11', '07:30')).length === 0 && /: hoy no hay quien la cuide/.test(coverageAlerts('Zulemom', e, mxLocalToUtc('2026-12-12', '08:05'))[0]?.reason ?? ''));
  {
    const p = [...e, { date: '2026-12-12', kind: 'PENDIENTE', who: 'Por definir' }];
    const d = dayCoverage(p, '2026-12-12');
    check('por definir: sigue sin cuidadora (y con aviso), pero se sabe que se está buscando', d.uncovered && d.searching && !dayCoverage(e, '2026-12-12').searching && /Sigue por definir quién la cubre\.$/.test(coverageAlerts('Zulemom', p, now)[0]?.reason ?? ''));
    const c = [...p, { date: '2026-12-12', kind: 'CUBRE', who: 'Agencia' }];
    check('por definir: en cuanto alguien cubre, ya no está sin cuidadora', !dayCoverage(c, '2026-12-12').uncovered && !dayCoverage(c, '2026-12-12').searching);
  }
  check('sitio web: se completa con https y se rechaza lo que no es dirección', websiteUrl('cuidarte.mx') === 'https://cuidarte.mx/' && websiteUrl(' https://cuidarte.mx/contacto ') === 'https://cuidarte.mx/contacto' && websiteUrl('') === null && websiteUrl('javascript:alert(1)') === null && websiteUrl('hola') === null && websiteUrl('ftp://x.mx') === null);
  check('SMS: tipo propio y frase corta', alertKind(alerts[0].reason) === 'COBERTURA' && smsPhrase(alerts[0].reason) === 'mañana no hay cuidadora, pedir reemplazo');

  {
    const db = createFakeClient();
    const m = { familyMembers: ['f::f'], caregiverMembers: ['c::c'] };
    const circle = db.seed('CareCircle', { name: 'Casa', ...m });
    const elder = db.seed('Elder', { careCircleId: circle.id, name: 'Zulemom', ...m });
    db.seed('CareCoverage', { careCircleId: circle.id, elderId: elder.id, ...m, date: '2026-12-12', kind: 'DESCANSO', who: 'Rosa' });
    const r1 = await runCheckDoses(db.client, now);
    const r2 = await runCheckDoses(db.client, mxLocalToUtc('2026-12-11', '09:15'));
    db.seed('CareCoverage', { careCircleId: circle.id, elderId: elder.id, ...m, date: '2026-12-12', kind: 'CUBRE', who: 'Gaby' });
    const r3 = await runCheckDoses(db.client, mxLocalToUtc('2026-12-12', '08:30'));
    check('check-doses: un aviso por día sin cuidadora, sin repetir; si alguien cubre, ya no', r1.coverage === 1 && r2.coverage === 0 && r3.coverage === 0 && db.rows('Alert').filter((a) => /no hay quien la cuide/.test(String(a.reason))).length === 1, JSON.stringify([r1.coverage, r2.coverage, r3.coverage]));
  }

  const msg = replacementMessage({ from: 'Alejandro', elder: 'mi mamá Zulemom', age: 86, dates: ['2026-12-12', '2026-12-13'] });
  check('mensaje: quién escribe, para quién, qué días; sin padecimientos (la familia agrega lo que quiera)', msg === 'Hola, soy Alejandro. Buscamos una cuidadora para mi mamá Zulemom, de 86 años, para el sábado 12 de diciembre y domingo 13 de diciembre. ¿Nos pueden apoyar? Les podemos mandar una ficha con sus medicinas y cuidados. Gracias.', msg);
  check('enlaces: WhatsApp sin "+" y con el texto; teléfono', whatsappUrl('+52 55 1234-5678', 'Hola, ¿pueden?') === 'https://wa.me/525512345678?text=Hola%2C%20%C2%BFpueden%3F' && telUrl('+52 55 1234 5678') === 'tel:+525512345678');

  // "¿Mañana viene Rosa?" / "¿Hasta cuándo viene la cuidadora?" (hoy es viernes 11 de diciembre).
  {
    const ent = [
      { date: '2026-12-12', kind: 'DESCANSO', who: 'Rosa' },
      { date: '2026-12-12', kind: 'CUBRE', who: 'Gaby' },
      { date: '2026-12-16', kind: 'DESCANSO', who: 'Rosa' },
      { date: '2026-12-17', kind: 'DESCANSO', who: 'Rosa' },
    ];
    const ask = (u: string, e: typeof ent = ent) => caregiverReply({ utterance: u, caregivers: ['Rosa'], entries: e, now });
    check('día preguntado: hoy, mañana, pasado mañana, el martes, fecha de Alexa', askedDay('¿mañana viene?', '2026-12-11') === '2026-12-12' && askedDay('pasado mañana', '2026-12-11') === '2026-12-13' && askedDay('el martes', '2026-12-11') === '2026-12-15' && askedDay('el viernes', '2026-12-11') === '2026-12-11' && askedDay('2026-12-20 viene', '2026-12-11') === '2026-12-20' && askedDay('viene Rosa', '2026-12-11') === null);
    check('¿mañana viene Rosa? (descansa y la cubre Gaby)', ask('¿Mañana viene Rosa?') === 'Mañana Rosa descansa. Te acompaña Gaby.', ask('¿Mañana viene Rosa?'));
    check('¿hoy viene la cuidadora? (día normal)', ask('¿hoy viene la cuidadora?') === 'Sí, hoy viene Rosa.', ask('¿hoy viene la cuidadora?'));
    check('sin cubrir: no la asusta', ask('¿el miércoles viene Rosa?') === 'El miércoles Rosa descansa. Tu familia está viendo quién te acompaña y te va a avisar.', ask('¿el miércoles viene Rosa?'));
    check('¿hasta cuándo viene? (descansa mañana)', ask('¿hasta cuándo viene la cuidadora?') === 'Rosa viene hasta hoy. Mañana Rosa descansa. Te acompaña Gaby. Regresa el domingo.', ask('¿hasta cuándo viene la cuidadora?'));
    const later = ent.slice(2);
    check('¿hasta cuándo viene? (descansa dos días seguidos)', ask('hasta cuándo viene Rosa', later) === 'Rosa viene hasta el martes. Rosa descansa de miércoles a jueves. Regresa el viernes 18.', ask('hasta cuándo viene Rosa', later));
    check('sin descansos anotados', ask('¿cuándo descansa Rosa?', []) === 'Rosa viene todos los días. No tiene descansos anotados en las próximas dos semanas.');
    check('sin cuidadora en el equipo', caregiverReply({ utterance: '¿mañana viene?', caregivers: [], entries: [], now }) === 'Todavía no tengo anotada a tu cuidadora. Pregúntale a tu familia.');
    check('clasifica: "¿mañana viene Rosa?", "¿hasta cuándo viene la cuidadora?", "¿quién me cuida el sábado?"', ['¿Mañana viene Rosa?', '¿hasta cuándo viene la cuidadora?', '¿quién me cuida el sábado?', 'cuándo descansa mi cuidadora'].every((u) => classify(u) === 'ASK_CAREGIVER'));
    check('clasifica: no confunde con otras cosas', classify('¿a qué hora viene el doctor?') !== 'ASK_CAREGIVER' && classify('necesito ayuda') === 'CALL_FAMILY' && classify('¿qué hay hoy en la tele?') === 'ASK_TV_SCHEDULE' && classify('ya me tomé mi pastilla') !== 'ASK_CAREGIVER');

    const db = createFakeClient();
    const m = { familyMembers: ['f::f'], caregiverMembers: ['c::c'] };
    const circle = db.seed('CareCircle', { name: 'Casa', ...m });
    const elder = db.seed('Elder', { careCircleId: circle.id, name: 'Zulemom', ...m });
    db.seed('CareMember', { careCircleId: circle.id, ...m, displayName: 'Rosa', role: 'CAREGIVER', active: true });
    for (const x of ent) db.seed('CareCoverage', { careCircleId: circle.id, elderId: elder.id, ...m, ...x });
    const out = await respond(db.client, { elderId: elder.id, utterance: '¿Mañana viene Rosa?', channel: 'web', locale: 'es-MX' }, { signAudioUrl: async (k) => k, now: () => now });
    check('voiceBrain: contesta con el calendario', out.intent === 'ASK_CAREGIVER' && out.replyText === 'Mañana Rosa descansa. Te acompaña Gaby.' && out.actions.length === 0, out.replyText);
  }


  // Horario de la cuidadora: Rosa, lunes, miércoles y viernes de 9 a 4 (hoy viernes 11 de diciembre).
  {
    const rosa = { name: 'Rosa', workDays: [1, 3, 5], workFrom: '09:00', workTo: '16:00' };
    const at = (hhmm: string, ymd = '2026-12-11') => mxLocalToUtc(ymd, hhmm);
    const say = (u: string, hhmm: string, e: { date: string; kind: string; who: string }[] = []) => caregiverReply({ utterance: u, caregivers: [rosa], entries: e, now: at(hhmm) });
    check('horario: días en texto', workDaysText(rosa) === 'lunes, miércoles y viernes' && workDaysText({ name: 'X' }) === 'todos los días');
    check('de turno: viernes 10:00 sí; 17:00 no; sábado no; si descansa, no', onDuty(rosa, [], at('10:00')) && !onDuty(rosa, [], at('17:00')) && !onDuty(rosa, [], at('10:00', '2026-12-12')) && !onDuty(rosa, [{ date: '2026-12-11', kind: 'DESCANSO', who: 'Rosa' }], at('10:00')));
    check('calendario: el sábado no le toca a nadie (no es alerta); el lunes le toca a Rosa', dayPlan([rosa], [], '2026-12-12').noShift && !dayPlan([rosa], [], '2026-12-12').uncovered && dayPlan([rosa], [], '2026-12-14').working.join() === 'Rosa' && !dayPlan([rosa], [{ date: '2026-12-12', kind: 'CUBRE', who: 'Gaby' }], '2026-12-12').noShift);
    check('¿mañana viene Rosa? (sábado, no le toca)', say('¿Mañana viene Rosa?', '10:00') === 'Mañana no le toca a Rosa. Viene el lunes de las 9 de la mañana a las 4 de la tarde.', say('¿Mañana viene Rosa?', '10:00'));
    check('¿mañana viene Rosa? (sábado, la cubre Gaby)', say('¿Mañana viene Rosa?', '10:00', [{ date: '2026-12-12', kind: 'CUBRE', who: 'Gaby' }]) === 'Mañana no le toca a Rosa. Te acompaña Gaby.');
    check('¿hoy viene Rosa? antes, durante y después de su horario', say('¿hoy viene Rosa?', '08:00') === 'Sí, hoy viene Rosa de las 9 de la mañana a las 4 de la tarde.' && say('¿hoy viene Rosa?', '10:00') === 'Sí, hoy Rosa está contigo hasta las 4 de la tarde.' && say('¿hoy viene Rosa?', '17:00') === 'Hoy Rosa ya se fue. Viene el lunes de las 9 de la mañana a las 4 de la tarde.', say('¿hoy viene Rosa?', '17:00'));
    check('¿hasta cuándo viene Rosa? (con horario)', say('¿hasta cuándo viene Rosa?', '10:00') === 'Rosa viene lunes, miércoles y viernes de las 9 de la mañana a las 4 de la tarde. Hoy Rosa está contigo hasta las 4 de la tarde.', say('¿hasta cuándo viene Rosa?', '10:00'));
    check('¿cuándo viene Rosa? con descanso anotado el miércoles', say('¿cuándo viene Rosa?', '10:00', [{ date: '2026-12-16', kind: 'DESCANSO', who: 'Rosa' }]) === 'Rosa viene lunes, miércoles y viernes de las 9 de la mañana a las 4 de la tarde. Hoy Rosa está contigo hasta las 4 de la tarde. El miércoles descansa.', say('¿cuándo viene Rosa?', '10:00', [{ date: '2026-12-16', kind: 'DESCANSO', who: 'Rosa' }]));
  }

}
