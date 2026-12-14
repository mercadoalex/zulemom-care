/**
 * Headless check of demo mode: seed + demo client + the REAL voice-brain / check-doses / phone-bridge
 * logic, without a browser or any backend. Run: npm run test:demo
 */
import { createDemoClient } from '../src/demo/demoClient';
import { createMemoryModels } from '../src/demo/memoryModels';
import { DEMO_USERS, seedDemo } from '../src/demo/seed';
import { composeReport, runDailyReport } from '../amplify/functions/daily-report/logic';
import { mxNow } from '../amplify/functions/shared/time';
import { findDoseToAsk } from '../amplify/functions/shared/dose-ask';
import { snoozeLabel } from '../amplify/functions/shared/dose-confirm';
import { bpLimits, bpToday, vitalsAlert } from '../amplify/functions/shared/vitals';
import { postureStatus, skinAlert } from '../amplify/functions/shared/bedcare';
import { insights } from '../amplify/functions/shared/insights';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`); };

const store = createMemoryModels();
let who: keyof typeof DEMO_USERS = 'ROSA';
const client = createDemoClient(store, { identity: () => DEMO_USERS[who], audioUrl: async (k) => `demo-audio:${k}`, appUrl: 'https://demo.test' });
const now = new Date();
await seedDemo(store, client, now);

const elder = store.rows('Elder')[0]!;
const doses = store.rows('DoseEvent');
check('Seed: CareCircle "Familia Mercado" and Elder "Zulemom" (86)', store.rows('CareCircle')[0]?.name === 'Familia Mercado' && elder.name === 'Zulemom' && Number(new Date().getFullYear()) - Number(elder.birthYear) >= 85);
check('Seed: 4 medications', store.rows('Medication').length === 4);
check('Seed: two doses TAKEN (Rosa, Gaby) and PENDING doses created by the real check-doses', doses.filter((d) => d.status === 'TAKEN').length === 2 && doses.filter((d) => d.status === 'PENDING').length === 2, JSON.stringify(doses.map((d) => d.status)));
check('Seed: one PENDING dose is due right now (within the last 30 min)', doses.some((d) => d.status === 'PENDING' && Math.abs(now.getTime() - new Date(d.scheduledAt as string).getTime()) <= 30 * 60_000));
check('Seed: logs, alerts, voices, books, TV, contacts, calls, listening', ['CareLog', 'Alert', 'FamilyVoice', 'BookSuggestion', 'BookProgress', 'TvRoutine', 'PhoneContact', 'CallLog', 'ListeningSession'].every((m) => store.rows(m).length > 0));
check('Seed: elder profile (displayName Zulemom, doctor, allergies, 3 emergency contacts)', elder.displayName === 'Zulemom' && !!elder.doctorName && !!elder.allergies && (elder.emergencyContacts ?? []).length === 3, JSON.stringify(elder.emergencyContacts));
const members = store.rows('CareMember');
check('Seed: care team of 4 (Alejandro, Gaby, Paco = familia; Rosa = cuidadora)', members.length === 4 && members.filter((m) => m.role === 'FAMILY').length === 3 && members.filter((m) => m.role === 'CAREGIVER').length === 1 && members.every((m) => m.active === true), JSON.stringify(members.map((m) => `${m.displayName}:${m.role}`)));
const gabyM = members.find((m) => m.displayName === 'Gaby')!;
const inviteDenied = await client.mutations.inviteCareMember({ memberId: String(gabyM.id) });
check('inviteCareMember: the caregiver (Rosa) cannot invite', inviteDenied.errors?.[0]?.message === 'No autorizado', JSON.stringify(inviteDenied));
who = 'ALEJANDRO';
const invite = await client.mutations.inviteCareMember({ memberId: String(gabyM.id) });
who = 'ROSA';
const inv = invite.data as { status?: string; updated?: number } | null;
check('inviteCareMember (real logic, Cognito in memory): Gaby already has an account -> GRANTED, nothing to change', !invite.errors && inv?.status === 'GRANTED' && inv.updated === 0, JSON.stringify(invite));

who = 'GABY';
const photos = (await client.queries.familyPhotos({ elderId: elder.id })).data as { caption: string; url: string; canDelete: boolean }[] | null;
who = 'ROSA';
check('Seed: 4 family photos for the screensaver; Gaby can delete only her 2', photos?.length === 4 && photos.filter((p) => p.canDelete).length === 2 && photos.every((p) => !!p.url), JSON.stringify(photos?.map((p) => [p.caption, p.canDelete])));

const say = async (utterance: string) => {
  const r = await client.mutations.voiceBrain({ elderId: elder.id, utterance, channel: 'web', locale: 'es-MX' });
  if (r.errors?.length) throw new Error(r.errors[0].message);
  return r.data!;
};
{
  const news = await say('¿qué hay de nuevo?');
  check('Seed + voiceBrain: "¿qué hay de nuevo?" tells today\'s family news (written by Gaby)', news.intent === 'ASK_NEWS' && /examen profesional de Fernanda/.test(news.replyText) && store.rows('FamilyNews').length === 3, news.replyText);
}
const ask = await findDoseToAsk(client, elder as never, now);
check('Demo: /zulemom asks right away about the dose due now, with the pill organizer compartment and day box', !!ask && /^Zulemom, es hora de tu pastilla de la (mañana|tarde|noche) \(Metformina\), en la cajita del [a-záéíóú]+\. ¿Ya te la tomaste\?$/.test(ask.question), ask?.question);
const later = await client.mutations.voiceBrain({ elderId: elder.id, utterance: 'todavía no', channel: 'web', locale: 'es-MX', doseIds: ask!.doseIds, unclearCount: 0 });
const snoozed = store.rows('DoseEvent').find((d) => d.id === ask!.doseIds[0]);
check('Demo: "todavía no" snoozes the dose (stays PENDING, 1/2) and /hoy shows the label', snoozed?.status === 'PENDING' && snoozed.snoozeCount === 1 && snoozeLabel(snoozed as never) === 'Pospuesta 15 min (1/2)' && /15 minutos/.test(String(later.data?.replyText)), later.data?.replyText);
const take = await say('ya me tomé la pastilla');
check('"ya me tomé la pastilla" -> CONFIRM_DOSE, dose TAKEN', take.intent === 'CONFIRM_DOSE' && store.rows('DoseEvent').filter((d) => d.status === 'TAKEN').length === 3 && store.rows('DoseEvent').some((d) => d.recordedBy === 'voz'), take.replyText);
const pain = await say('me duele mucho el pecho');
check('"me duele mucho el pecho" -> URGENT alert', pain.intent === 'REPORT_SYMPTOM' && store.rows('Alert').some((a) => a.severity === 'URGENT'), pain.replyText);
await new Promise((r) => setTimeout(r, 200)); // the simulated Alert stream runs after the create returns
const sms = store.rows('NotificationLog').filter((l) => l.channel === 'SMS');
check('Demo: the URGENT chest-pain alert "sends" simulated SMS to Alejandro and Gaby (quiet hours, URGENT overrides) and to Rosa on duty, with a "Ya voy" link',
  sms.filter((l) => l.status === 'SIMULATED').map((l) => l.memberName).sort().join() === 'Alejandro,Gaby,Rosa' && sms.every((l) => /^Zulemom pide ayuda URGENTE /.test(String(l.text)) && /\/voy\/[A-Za-z0-9_-]{20}$/.test(String(l.text)) && String(l.text).length <= 160), JSON.stringify(sms.map((l) => [l.memberName, l.status, l.text])));
const smsBefore = sms.length;
await client.models.Alert.create({ careCircleId: String(elder.careCircleId), elderId: String(elder.id), severity: 'INFO', reason: 'Aviso informativo', resolved: false, familyMembers: elder.familyMembers as string[], caregiverMembers: elder.caregiverMembers as string[] });
await new Promise((r) => setTimeout(r, 100));
check('Demo: INFO alerts never go by SMS', store.rows('NotificationLog').filter((l) => l.channel === 'SMS').length === smsBefore);
const again = await say('me duele mucho el pecho');
await new Promise((r) => setTimeout(r, 200));
const limited = store.rows('NotificationLog').filter((l) => l.channel === 'SMS' && l.status === 'SKIPPED');
check('Demo: a second chest-pain alert is NOT rate limited (a call for help is never silenced)', again.intent === 'REPORT_SYMPTOM' && limited.length === 0 && store.rows('NotificationLog').filter((l) => l.channel === 'SMS' && l.status === 'SIMULATED').length === 6);
const prefsSave = await client.mutations.saveNotificationPrefs({ memberId: String(members.find((m) => m.displayName === 'Rosa')!.id), dailyEmail: true, smsAlerts: false, quietStart: null, quietEnd: null });
check('Demo: Rosa (caregiver) can save her own notification preferences', !prefsSave.errors);
const denied = await client.mutations.saveNotificationPrefs({ memberId: String(members.find((m) => m.displayName === 'Gaby')!.id), dailyEmail: false, smsAlerts: false, quietStart: null, quietEnd: null });
check('Demo: Rosa cannot change Gaby\'s preferences', !!denied.errors?.length && /No autorizado/.test(denied.errors[0].message));
const today = await composeReport(client, elder as never, mxNow().ymd);
check('Demo: "Generar reporte de hoy" builds today\'s report (1 Glucerna, headache pain, doses with who recorded them)', today.report.liquids.glucerna === 1 && today.report.pains.some((p) => p.where === 'cabeza') && today.report.doses.taken.some((d) => d.by === 'Rosa') && today.summary.includes('Zulemom') && today.source === 'template', today.summary.slice(0, 160));
const mails: string[] = [];
const rep = await runDailyReport(client, { mode: 'SIMULATED', sendEmail: async (m) => void mails.push(m.to), appUrl: 'http://localhost' });
check('Demo: simulated 8 p.m. send goes to Alejandro, Gaby and Rosa (just enabled) and is logged', rep.emailsSent === 3 && mails.sort().join() === 'alejandro@demo.mx,gaby@demo.mx,rosa@demo.mx' && store.rows('NotificationLog').some((l) => l.channel === 'EMAIL' && l.status === 'SIMULATED' && /Zulemom/.test(String(l.text))), mails.join());
const voice = await say('quiero oír a mis nietas');
const play = voice.actions.find((a) => a?.type === 'PLAY_AUDIO');
check('"quiero oír a mis nietas" -> PLAY_AUDIO of the unheard Sofi message', voice.intent === 'PLAY_FAMILY_VOICE' && play?.url === 'demo-audio:demo/sofi-1.mp3', voice.replyText);
const bored = await say('estoy aburrida');
check('"estoy aburrida" -> one suggestion and a MOOD log', bored.intent === 'BORED_SUGGEST' && store.rows('CareLog').some((l) => l.value === 'aburrida'), bored.replyText);
const tv = await say('¿qué hay hoy en la tele?');
check('"¿qué hay hoy en la tele?" -> today\'s program', tv.intent === 'ASK_TV_SCHEDULE' && /Hoy tienes:/.test(tv.replyText), tv.replyText);
const speak = await client.queries.speak({ text: 'hola' });
check('speak returns an error so the UI falls back to speechSynthesis', !!speak.errors?.length && !speak.data);
const caller = await client.queries.resolveCaller({ elderId: elder.id, phone: '5512345678' });
check('resolveCaller (real phone-bridge logic) recognizes Alejandro', caller.data?.name === 'Alejandro', JSON.stringify(caller.data));
who = 'ALEJANDRO';
const search = await client.queries.searchFreeBooks({ query: 'platero' });
const add = await client.mutations.addFreeBook({ elderId: elder.id, librivoxId: '9920' });
check('searchFreeBooks and addFreeBook use the bundled LibriVox catalog', (search.data as unknown as unknown[]).length === 1 && !add.errors && store.rows('BookProgress').length === 2);
// Presión y peso: 35 días sembrados, la de hoy falta; una lectura muy alta avisa a la familia por SMS.
const vit = store.rows('VitalReading');
const todayYmd = mxNow(now).ymd;
check('Seed: 35 days of blood pressure (none today) and 5 weekly weights by Rosa', vit.length === 35 && vit.filter((v) => v.weightKg != null).length === 5 && !vit.some((v) => mxNow(new Date(v.measuredAt as string)).ymd === todayYmd) && vit.every((v) => v.recordedBy === String(members.find((m) => m.displayName === 'Rosa')!.id)));
check('Seed: /hoy shows today\'s blood pressure as pending or missed', bpToday(vit as never, now).state !== 'DONE');
who = 'ROSA';
const reading = { measuredAt: new Date().toISOString(), systolic: 186, diastolic: 96, pulse: 88 };
const vr = await client.models.VitalReading.create({ careCircleId: String(elder.careCircleId), elderId: String(elder.id), familyMembers: elder.familyMembers as string[], caregiverMembers: elder.caregiverMembers as string[], ...reading });
const va = vitalsAlert('Zulemom', reading, bpLimits(elder as never), vit as never);
await client.models.Alert.create({ careCircleId: String(elder.careCircleId), elderId: String(elder.id), familyMembers: elder.familyMembers as string[], caregiverMembers: elder.caregiverMembers as string[], severity: va!.severity, reason: va!.reason, resolved: false });
await new Promise((r) => setTimeout(r, 200));
const bpSms = store.rows('NotificationLog').filter((l) => l.channel === 'SMS' && /presion arterial muy alta 186\/96/.test(String(l.text)));
check('Demo: Rosa records 186/96 -> URGENT alert -> simulated SMS "presion arterial muy alta 186/96" to Alejandro and Gaby', !vr.errors && va?.severity === 'URGENT' && bpSms.filter((l) => l.status === 'SIMULATED').map((l) => l.memberName).sort().join() === 'Alejandro,Gaby', JSON.stringify(bpSms.map((l) => [l.memberName, l.status, l.text])));
check('Demo: today\'s blood pressure now counts as done', bpToday(store.rows('VitalReading') as never, new Date()).state === 'DONE');

// Cuidados en cama: postura al día (último cambio hace 80 min), piel bien, compañía; check-doses no avisa.
const care = store.rows('BedCareEvent');
const postureNow = postureStatus(care as never, new Date(), 2);
check('Seed: bed care today (skin OK, 2 company activities) and posture never overdue, so check-doses creates no posture alert',
  care.filter((x) => x.kind === 'PIEL' && x.skinFinding === 'BIEN').length === 1 && care.filter((x) => x.kind === 'COMPANIA').length === 2 &&
  (postureNow.state === 'AL_DIA' || postureNow.state === 'SIN_REGISTRO' || postureNow.state === 'NOCHE') && !store.rows('Alert').some((x) => /sin cambio de postura/.test(String(x.reason))), postureNow.state);
const skinRow = { kind: 'PIEL' as const, doneAt: new Date().toISOString(), areas: ['TALONES'], skinFinding: 'ENROJECIDA' };
await client.models.BedCareEvent.create({ careCircleId: String(elder.careCircleId), elderId: String(elder.id), familyMembers: elder.familyMembers as string[], caregiverMembers: elder.caregiverMembers as string[], ...skinRow });
const sa = skinAlert('Zulemom', skinRow);
await client.models.Alert.create({ careCircleId: String(elder.careCircleId), elderId: String(elder.id), familyMembers: elder.familyMembers as string[], caregiverMembers: elder.caregiverMembers as string[], severity: sa!.severity, reason: sa!.reason, resolved: false });
await new Promise((r) => setTimeout(r, 200));
const skinSms = store.rows('NotificationLog').filter((l) => l.channel === 'SMS' && /piel enrojecida, revisar/.test(String(l.text)));
check('Demo: reddened skin on the heels -> DECISION alert -> SMS "piel enrojecida, revisar" (Gaby may be in quiet hours)', skinSms.some((l) => l.memberName === 'Alejandro' && l.status === 'SIMULATED'), JSON.stringify(skinSms.map((l) => [l.memberName, l.status, l.text])));

// Análisis (/analisis) sobre los 30 días sembrados.
const found = insights({ logs: store.rows('CareLog') as never, vitals: store.rows('VitalReading') as never, bedcare: store.rows('BedCareEvent') as never, limits: bpLimits(elder as never), repositionHours: 2, days: 14, now });
const got = found.map((i) => `${i.id}:${i.tone}`);
check('Demo analysis: 3 days without a bowel movement, red blood, signs that may relate to anemia, low fluids, poor eating, sad days, posture gaps; blood pressure mostly in range',
  ['sin-evacuar:red', 'sangre-roja:red', 'anemia:red', 'liquidos:red', 'comida:yellow', 'animo:yellow', 'postura:yellow'].every((x) => got.includes(x)) && found[0].tone === 'red', got.join(', '));

const json = JSON.stringify(store.snapshot());
check('The whole state serializes for localStorage', JSON.parse(json).Elder.length === 1, `${(json.length / 1024).toFixed(1)} KB`);
console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
