/**
 * "¿Ya me tomé la Diosmina de las 12?" (ASK_DOSE_TAKEN): clasificación, respuesta con lo anotado hoy y la regla de
 * seguridad (nunca decirle que se la tome). Se llama desde logic-test.ts.
 */
import { classify } from '../amplify/functions/voice-brain/classify';
import { respond } from '../amplify/functions/voice-brain/logic';
import { hourIn, recallReply } from '../amplify/functions/shared/dose-recall';
import { mxLocalToUtc } from '../amplify/functions/shared/time';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;
const YMD = '2026-12-11';
const at = (hhmm: string) => mxLocalToUtc(YMD, hhmm).toISOString();

export async function doseRecallTests(check: Check) {
  check('clasifica: "¿ya me tomé la Diosmina de las 12?" pregunta, no confirma', classify('¿Ya me tomé la Diosmina de las 12?') === 'ASK_DOSE_TAKEN');
  check('clasifica sin signos: "no me acuerdo si me tomé la diosmina", "me la tomé o no"', classify('no me acuerdo si me tomé la diosmina') === 'ASK_DOSE_TAKEN' && classify('me la tomé o no') === 'ASK_DOSE_TAKEN' && classify('qué pastillas me he tomado hoy') === 'ASK_DOSE_TAKEN');
  check('clasifica: "ya me la tomé" sigue siendo confirmar', classify('ya me la tomé') === 'CONFIRM_DOSE' && classify('ya tomé mi pastilla') === 'CONFIRM_DOSE');
  check('hora: "de las 12", "a las 8:30", "de la una", "las 8 de la noche"', hourIn('de las 12') === 12 && hourIn('a las 8:30') === 8 && hourIn('de la una') === 1 && hourIn('la de las 8 de la noche') === 20);

  const meds = [{ id: 'dio', name: 'Diosmina 450 mg' }, { id: 'los', name: 'Losartán' }];
  const doses = [
    { id: 'd1', medicationId: 'dio', scheduledAt: at('08:00'), status: 'TAKEN', recordedAt: at('08:10'), recordedBy: 'm-rosa' },
    { id: 'd2', medicationId: 'dio', scheduledAt: at('12:00'), status: 'MISSED' },
    { id: 'd3', medicationId: 'dio', scheduledAt: at('20:00'), status: 'PENDING' },
    { id: 'd4', medicationId: 'los', scheduledAt: at('09:00'), status: 'TAKEN', recordedBy: 'voz' },
  ];
  const now = mxLocalToUtc(YMD, '13:00');
  const say = (u: string) => recallReply(u, meds, doses, now, (id) => (id === 'm-rosa' ? 'Rosa' : undefined));
  const r8 = say('¿ya me tomé la diosmina de las 8?');
  check('tomada: "Sí. Ya te tomaste Diosmina de las 8…", con la hora y quién la anotó', /^Sí\. Ya te tomaste Diosmina de las 8 de la mañana\./.test(r8) && /La anotó Rosa/.test(r8), r8);
  const r12 = say('¿me tomé la Diosmina de las 12?');
  check('sin registro y ya pasó: NO le dice que se la tome; le pide preguntar para no tomarla dos veces', /No tengo anotado/.test(r12) && /no tomarla dos veces/.test(r12) && !/tómatela|tómala ahora|tómesela|tómela ahora/i.test(r12), r12);
  const r20 = say('¿ya me tomé la diosmina de las 8 de la noche?');
  check('todavía no toca: "Todavía no. Diosmina te toca a las 8 de la noche."', /^Todavía no\. Diosmina te toca a las 8 de la noche\./.test(r20), r20);
  check('sin hora: la última que ya tocaba (la de las 12)', /de las 12 del día/.test(say('si ya me tomé la diosmina')), say('si ya me tomé la diosmina'));
  check('por voz: "Tú me lo dijiste."', /Tú me lo dijiste/.test(say('¿ya me tomé el losartán?')), say('¿ya me tomé el losartán?'));
  check('hora que no te toca: dice a qué horas sí', /A esa hora no te toca Diosmina\. Hoy te toca a las 8 de la mañana y a las 12 del día y a las 8 de la noche\./.test(say('¿me tomé la diosmina de las 3?')), say('¿me tomé la diosmina de las 3?'));
  const all = say('qué pastillas me he tomado hoy');
  check('resumen del día: lo tomado y lo que falta', /Hoy ya te tomaste: Diosmina de las 8 de la mañana, Losartán de las 9 de la mañana\./.test(all) && /Te falta: Diosmina de las 8 de la noche\./.test(all), all);

  // De punta a punta por voiceBrain, con el cliente en memoria.
  const db = createFakeClient();
  const F = ['fam-sub::fam'], C = ['care-sub::care'];
  const circle = db.seed('CareCircle', { name: 'Casa', familyMembers: F, caregiverMembers: C });
  const base = { careCircleId: circle.id, familyMembers: F, caregiverMembers: C };
  const elder = db.seed('Elder', { ...base, name: 'Zulemom' });
  const med = db.seed('Medication', { ...base, elderId: elder.id, name: 'Diosmina', schedule: ['12:00'] });
  const rosa = db.seed('CareMember', { ...base, displayName: 'Rosa', role: 'CAREGIVER' });
  db.seed('DoseEvent', { ...base, elderId: elder.id, medicationId: med.id, scheduledAt: at('12:00'), status: 'TAKEN', recordedAt: at('12:05'), recordedBy: rosa.id });
  const out = await respond(db.client, { arguments: { elderId: elder.id, utterance: '¿Ya me tomé la Diosmina de las 12?', channel: 'alexa', locale: 'es-MX' }, identity: { sub: 'care-sub', username: 'care' }, info: { fieldName: 'voiceBrain' } } as never, { signAudioUrl: async (k) => k, now: () => now });
  check('voiceBrain: contesta con lo anotado y no registra nada', out.intent === 'ASK_DOSE_TAKEN' && /^Sí\. Ya te tomaste Diosmina de las 12 del día\./.test(out.replyText) && /La anotó Rosa/.test(out.replyText) && out.actions.length === 0, out.replyText);
}
