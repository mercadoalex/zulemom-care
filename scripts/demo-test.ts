/**
 * Headless check of demo mode: seed + demo client + the REAL voice-brain / check-doses / phone-bridge
 * logic, without a browser or any backend. Run: npm run test:demo
 */
import { createDemoClient } from '../src/demo/demoClient';
import { createMemoryModels } from '../src/demo/memoryModels';
import { DEMO_USERS, seedDemo } from '../src/demo/seed';
import { findDoseToAsk } from '../amplify/functions/shared/dose-ask';
import { snoozeLabel } from '../amplify/functions/shared/dose-confirm';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`); };

const store = createMemoryModels();
let who: keyof typeof DEMO_USERS = 'ROSA';
const client = createDemoClient(store, { identity: () => DEMO_USERS[who], audioUrl: async (k) => `demo-audio:${k}` });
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
const invite = await client.mutations.inviteCareMember({ memberId: String(members[0]!.id) });
check('inviteCareMember (stub) names the member and explains the pending Cognito flow', !invite.errors && /simulada/i.test(String((invite.data as { message?: string }).message)) && /Familia|Alejandro|Gaby|Paco|Rosa/.test(String((invite.data as { message?: string }).message)), JSON.stringify(invite.data));

const say = async (utterance: string) => {
  const r = await client.mutations.voiceBrain({ elderId: elder.id, utterance, channel: 'web', locale: 'es-MX' });
  if (r.errors?.length) throw new Error(r.errors[0].message);
  return r.data!;
};
const ask = await findDoseToAsk(client, elder as never, now);
check('Demo: /zulemom asks right away about the dose due now, with purpose and displayName', !!ask && ask.question === 'Zulemom, ¿ya se tomó su pastilla del azúcar (Metformina)?', ask?.question);
const later = await client.mutations.voiceBrain({ elderId: elder.id, utterance: 'todavía no', channel: 'web', locale: 'es-MX', doseIds: ask!.doseIds, unclearCount: 0 });
const snoozed = store.rows('DoseEvent').find((d) => d.id === ask!.doseIds[0]);
check('Demo: "todavía no" snoozes the dose (stays PENDING, 1/2) and /hoy shows the label', snoozed?.status === 'PENDING' && snoozed.snoozeCount === 1 && snoozeLabel(snoozed as never) === 'Pospuesta 15 min (1/2)' && /15 minutos/.test(String(later.data?.replyText)), later.data?.replyText);
const take = await say('ya me tomé la pastilla');
check('"ya me tomé la pastilla" -> CONFIRM_DOSE, dose TAKEN', take.intent === 'CONFIRM_DOSE' && store.rows('DoseEvent').filter((d) => d.status === 'TAKEN').length === 3 && store.rows('DoseEvent').some((d) => d.recordedBy === 'voz'), take.replyText);
const pain = await say('me duele mucho el pecho');
check('"me duele mucho el pecho" -> URGENT alert', pain.intent === 'REPORT_SYMPTOM' && store.rows('Alert').some((a) => a.severity === 'URGENT'), pain.replyText);
const voice = await say('quiero oír a mis nietas');
const play = voice.actions.find((a) => a?.type === 'PLAY_AUDIO');
check('"quiero oír a mis nietas" -> PLAY_AUDIO of the unheard Sofi message', voice.intent === 'PLAY_FAMILY_VOICE' && play?.url === 'demo-audio:demo/sofi-1.mp3', voice.replyText);
const bored = await say('estoy aburrida');
check('"estoy aburrida" -> one suggestion and a MOOD log', bored.intent === 'BORED_SUGGEST' && store.rows('CareLog').some((l) => l.value === 'aburrida'), bored.replyText);
const tv = await say('¿qué hay hoy en la tele?');
check('"¿qué hay hoy en la tele?" -> today\'s program', tv.intent === 'ASK_TV_SCHEDULE' && /Hoy tiene:/.test(tv.replyText), tv.replyText);
const speak = await client.queries.speak({ text: 'hola' });
check('speak returns an error so the UI falls back to speechSynthesis', !!speak.errors?.length && !speak.data);
const caller = await client.queries.resolveCaller({ elderId: elder.id, phone: '5512345678' });
check('resolveCaller (real phone-bridge logic) recognizes Alejandro', caller.data?.name === 'Alejandro', JSON.stringify(caller.data));
who = 'ALEJANDRO';
const search = await client.queries.searchFreeBooks({ query: 'platero' });
const add = await client.mutations.addFreeBook({ elderId: elder.id, librivoxId: '9920' });
check('searchFreeBooks and addFreeBook use the bundled LibriVox catalog', (search.data as unknown as unknown[]).length === 1 && !add.errors && store.rows('BookProgress').length === 2);
const json = JSON.stringify(store.snapshot());
check('The whole state serializes for localStorage', JSON.parse(json).Elder.length === 1, `${(json.length / 1024).toFixed(1)} KB`);
console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
