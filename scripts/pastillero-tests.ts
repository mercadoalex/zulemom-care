/**
 * Pastillero semanal (shared/pastillero.ts): compartimento por hora, elegir otro o "fuera del pastillero", qué va en
 * cada compartimento y la pregunta de la pastilla con la cajita del día. Se llama desde logic-test.ts.
 */
import { autoCompartment, boxText, compartmentFor, DAY_COLORS, pillboxContents } from '../amplify/functions/shared/pastillero';
import { pillboxQuestionText } from '../amplify/functions/shared/dose-confirm';
import { findDoseToAsk } from '../amplify/functions/shared/dose-ask';
import { mxLocalToUtc } from '../amplify/functions/shared/time';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;

export async function pastilleroTests(check: Check) {
  check('compartimento por hora: mañana < 12:00 ≤ tarde < 18:00 ≤ noche', autoCompartment('08:00') === 'MANANA' && autoCompartment('11:59') === 'MANANA' && autoCompartment('12:00') === 'TARDE' && autoCompartment('17:59') === 'TARDE' && autoCompartment('18:00') === 'NOCHE' && autoCompartment('23:30') === 'NOCHE');
  const med = { name: 'Atorvastatina', schedule: ['14:26', '21:00', '08:00'], compartments: ['NOCHE', '', 'FUERA'] };
  check('elegir otro compartimento, según la hora, o fuera del pastillero', compartmentFor(med, '14:26') === 'NOCHE' && compartmentFor(med, '21:00') === 'NOCHE' && compartmentFor(med, '08:00') === null && compartmentFor({ schedule: ['13:00'] }, '13:00') === 'TARDE');
  check('colores de la casa: domingo rosa … jueves azul claro … sábado morada', DAY_COLORS[0].color === 'rosa' && DAY_COLORS[4].color === 'azul claro' && DAY_COLORS[6].color === 'morada' && DAY_COLORS.length === 7);
  check('texto de la cajita', boxText(4, 'TARDE') === 'jueves, cajita azul claro, compartimento de la tarde');
  const { by, outside } = pillboxContents([med, { name: 'Losartán', schedule: ['09:00'] }, { name: 'Gotas', schedule: ['20:00'], compartments: ['FUERA'] }]);
  check('qué va en cada compartimento, y lo de fuera', by.MANANA.map((x) => x.med.name).join() === 'Losartán' && by.NOCHE.map((x) => x.hhmm).join() === '14:26,21:00' && by.TARDE.length === 0 && outside.map((x) => x.med.name).sort().join() === 'Atorvastatina,Gotas');
  check('pregunta: una o varias pastillas', pillboxQuestionText('Zulemom', [{ name: 'Losartán' }], 'tarde', 'jueves') === 'Zulemom, es hora de tu pastilla de la tarde (Losartán), en la cajita del jueves. ¿Ya te la tomaste?' && pillboxQuestionText('Zulemom', [{ name: 'A' }, { name: 'B' }], 'noche', 'lunes') === 'Zulemom, es hora de tus pastillas de la noche (A y B), en la cajita del lunes. ¿Ya te las tomaste?');

  // findDoseToAsk: con pastillero dice la cajita; si alguna va fuera, o sin pastillero, la pregunta de siempre.
  const db = createFakeClient();
  const m = { familyMembers: ['f::f'], caregiverMembers: ['c::c'] };
  const circle = db.seed('CareCircle', { name: 'Casa', ...m });
  const base = { careCircleId: circle.id, ...m };
  const elder = db.seed('Elder', { ...base, name: 'Zulemom', pillbox: true });
  const a = db.seed('Medication', { ...base, elderId: elder.id, name: 'Losartán', schedule: ['14:00'] });
  const b = db.seed('Medication', { ...base, elderId: elder.id, name: 'Metformina', schedule: ['14:00'] });
  const at = mxLocalToUtc('2026-12-17', '14:00'); // jueves
  for (const x of [a, b]) db.seed('DoseEvent', { ...base, elderId: elder.id, medicationId: x.id, scheduledAt: at.toISOString(), status: 'PENDING' });
  const ask = await findDoseToAsk(db.client, elder as never, new Date(at.getTime() + 5 * 60_000));
  check('con pastillero: "es hora de tus pastillas de la tarde (…), en la cajita del jueves"', ask?.question === 'Zulemom, es hora de tus pastillas de la tarde (Losartán y Metformina), en la cajita del jueves. ¿Ya te las tomaste?', ask?.question);
  const plain = await findDoseToAsk(db.client, { ...(elder as object), pillbox: false } as never, new Date(at.getTime() + 5 * 60_000));
  check('sin pastillero: la pregunta de siempre', plain?.question === 'Zulemom, ¿ya te tomaste tus pastillas de las 2: Losartán y Metformina?', plain?.question);
  db.rows('Medication').find((x) => x.id === b.id)!.compartments = ['FUERA'];
  const mixed = await findDoseToAsk(db.client, elder as never, new Date(at.getTime() + 5 * 60_000));
  check('si una va fuera del pastillero: la pregunta de siempre (con los nombres)', mixed?.question === 'Zulemom, ¿ya te tomaste tus pastillas de las 2: Losartán y Metformina?', mixed?.question);
}
