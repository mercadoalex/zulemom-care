import type { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../data/resource';
import { addressOf, pick } from './address';
import { ASK_AFTER_MIN, ASK_BEFORE_MIN, pillboxQuestionText, questionText, selectDosesToAsk, type DoseGroup } from './dose-confirm';
import { compartmentFor, compartmentLabel, DAY_COLORS } from './pastillero';
import { mxNow } from './time';
import { elderDisplayName } from './elder';

type DataClient = ReturnType<typeof generateClient<Schema>>;

export type DoseAsk = {
  group: DoseGroup;
  doseIds: string[];
  /** Mayor número de "todavía no" del grupo; sirve para no volver a preguntar lo mismo dos veces. */
  snoozeCount: number;
  question: string;
};

/**
 * ¿Hay una pastilla por la que preguntarle ahora? Lee las dosis PENDING del Elder en la ventana
 * [hora - 5 min, hora + 60 min] (lógica en dose-confirm.ts) y arma la pregunta con su displayName.
 * Lo usan la tableta (/zulemom) y la skill de Alexa (LaunchRequest). Si la familia usa pastillero (Elder.pillbox),
 * la pregunta dice el compartimento y la cajita del día (ver pastillero.ts).
 */
export async function findDoseToAsk(
  client: DataClient,
  elder: { id: string; name?: string | null; displayName?: string | null; pillbox?: boolean | null; address?: string | null },
  now: Date = new Date(),
): Promise<DoseAsk | null> {
  const from = new Date(now.getTime() - ASK_AFTER_MIN * 60_000).toISOString();
  const to = new Date(now.getTime() + ASK_BEFORE_MIN * 60_000).toISOString();
  const { data } = await client.models.DoseEvent.listDoseEventByElderIdAndScheduledAt(
    { elderId: elder.id, scheduledAt: { between: [from, to] } },
    { filter: { status: { eq: 'PENDING' } } },
  );
  const group = selectDosesToAsk(data, now);
  if (!group) return null;
  const meds = await Promise.all(group.doses.map(async (d) => (await client.models.Medication.get({ id: d.medicationId })).data));
  const a = addressOf(elder);
  const named = meds.map((m) => ({ name: m?.name ?? pick(a)('tu medicina', 'su medicina'), purpose: m?.purpose }));
  // Con pastillero, si todas van en el mismo compartimento, se le dice cuál ("de la tarde, en la cajita del jueves").
  const boxes = elder.pillbox ? [...new Set(meds.map((m) => (m ? compartmentFor(m, group.hhmm) : null)))] : [];
  const box = boxes.length === 1 ? boxes[0] : null;
  const name = elderDisplayName(elder);
  const question = box ? pillboxQuestionText(name, named, compartmentLabel(box), DAY_COLORS[mxNow(new Date(group.scheduledAt)).weekday].day, a) : questionText(name, named, group.hhmm, a);
  return {
    group,
    doseIds: group.doses.map((d) => d.id),
    snoozeCount: Math.max(0, ...group.doses.map((d) => d.snoozeCount ?? 0)),
    question,
  };
}
