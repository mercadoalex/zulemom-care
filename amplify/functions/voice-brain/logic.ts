import type { AppSyncResolverEvent } from 'aws-lambda';
import type { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../data/resource';
import { classifyCall } from './callIntent';
import { ALARM, SYMPTOM, classify, extractVoiceFilter, isDislike, normalize } from './classify';
import { assertMember } from '../shared/auth';
import { elderDisplayName } from '../shared/elder';
import { requestAlert } from '../shared/hygiene';
import { PIDE_CAMBIO } from '../shared/bedcare';
import { hhmmMx, mxDayBounds, mxNow } from '../shared/time';
import { recallReply } from '../shared/dose-recall';
import { addressOf, pick } from '../shared/address';
import { newsOn, newsSpeech, newsTime } from '../shared/news';
import { addDays, caregiverReply, onDuty, type Shift } from '../shared/coverage';
import { helpQuestion, helpAnswer, helpReason, helpReply, isPlainHelp, type Need } from '../shared/help';
import { parseQuickLog, type QuickLogFields } from '../shared/quicklog';
import { alexaPhrase, programLabel, spokenTime, todaysProgram, upcoming } from '../shared/tv';
import { bookPhrase, spokenDescription } from '../shared/book-validation';
import { must } from '../shared/data';
import { decideReply, joinNames, parseAnswer } from '../shared/dose-confirm';
import { INTENTS } from './types';
import type { Intent, VoiceAction, VoiceBrainInput, VoiceBrainOutput } from './types';

export type DataClient = ReturnType<typeof generateClient<Schema>>;

const HOUR = 3_600_000;
const WEB_HINTS: readonly Intent[] = ['NEWS_TODAY', 'ASK_NEWS'];
const iso = (ms: number) => new Date(ms).toISOString();

/** Servicios externos que la lógica necesita y que cambian según dónde corre (Lambda, pruebas, modo demo). */
export type VoiceBrainDeps = {
  /** URL HTTPS para reproducir un audio guardado (Lambda: URL prefirmada de S3). */
  signAudioUrl: (s3Key: string) => Promise<string>;
  /** Reloj (pruebas). Por defecto, la hora actual. */
  now?: () => Date;
};

/**
 * Lógica del cerebro de voz. Recibe el cliente de Data y los servicios por parámetro (inyección de
 * dependencias) para poder correrla sin AWS: pruebas (scripts/logic-test.ts) y modo demo del navegador.
 * No importa el AWS SDK ni variables de entorno de la Lambda.
 */
export const respond = async (
  client: DataClient,
  event: AppSyncResolverEvent<VoiceBrainInput> | VoiceBrainInput,
  deps: VoiceBrainDeps,
): Promise<VoiceBrainOutput> => {
  const fromAppSync = 'arguments' in event;
  const input = fromAppSync ? event.arguments : event;

  const utterance = String(input.utterance ?? '').slice(0, 500);
  if (!input.elderId) throw new Error('elderId requerido');

  const { data: elder } = must(await client.models.Elder.get({ id: input.elderId }), 'Elder.get');
  if (!elder) throw new Error('Persona no encontrada');
  if (fromAppSync) assertMember(elder, event.identity);

  const callIntent = input.context ? classifyCall(utterance, input.context) : undefined;
  // Si se acaba de preguntar "¿ya te tomaste tu pastilla?", lo que diga es la respuesta, salvo que pida ayuda o
  // cuente un síntoma: eso siempre se atiende primero.
  const classified = input.doseIds?.length ? classify(utterance) : undefined;
  // Desde la web (AppSync) solo se acepta la pista de noticias; Alexa (invocación directa) puede mandar cualquiera.
  const hint = input.intentHint && INTENTS.includes(input.intentHint) && (!fromAppSync || WEB_HINTS.includes(input.intentHint)) ? input.intentHint : undefined;
  const intent: Intent = input.helpPending
    ? 'HELP_REPLY'
    : input.doseIds?.length
    ? classified === 'CALL_FAMILY' || classified === 'REPORT_SYMPTOM'
      ? classified
      : 'DOSE_REPLY'
    : hint
      ? hint
      : (callIntent ?? (input.context ? 'SMALL_TALK' : classify(utterance)));
  const who = 'voz'; // atribución: se muestra como "{persona} (por voz)"
  const actions: VoiceAction[] = [];
  // Cómo se dirige a ella: displayName configurado en /familia (p. ej. "Doña Lupe"), no un nombre fijo.
  const first = elderDisplayName(elder);
  const shown = first;
  // De tú o de usted, según el ajuste de la persona (Elder.address). u(tú, usted).
  const a = addressOf(elder);
  const u = pick(a);

  const logCare = async (type: 'MEAL' | 'WATER' | 'LIQUID' | 'MOOD' | 'SYMPTOM' | 'NOTE', value: string) => {
    // Si la frase se entiende, se guarda con la estructura del registro rápido; si no, como antes.
    const parsed = parseQuickLog(utterance);
    const s: Partial<QuickLogFields> = parsed && (parsed.type === type || (type === 'SYMPTOM' && parsed.moodValue === 'DOLOR') || (type === 'WATER' && parsed.type === 'LIQUID')) ? parsed : {};
    const { data } = await client.models.CareLog.create({
      careCircleId: elder.careCircleId,
      elderId: elder.id,
      type: (s.type ?? type) as 'MEAL',
      value: s.moodValue ?? s.liquidType ?? value,
      note: utterance,
      rating: s.rating,
      mealMoment: s.mealMoment,
      liquidType: s.liquidType,
      amount: s.amount,
      moodValue: s.moodValue,
      painLocation: s.painLocation,
      painIntensity: s.painIntensity,
      recordedAt: new Date().toISOString(),
      recordedBy: who,
      familyMembers: elder.familyMembers,
      caregiverMembers: elder.caregiverMembers,
    });
    actions.push({ type: 'CARELOG_CREATED', id: data?.id, detail: `${type}:${value}` });
  };
  const alert = async (severity: 'INFO' | 'DECISION' | 'URGENT', reason: string, help?: { need: Need; routeTo: 'TURNO' | 'TODOS' }) => {
    const { data } = await client.models.Alert.create({
      careCircleId: elder.careCircleId,
      elderId: elder.id,
      severity,
      reason,
      resolved: false,
      ...(help ?? {}),
      familyMembers: elder.familyMembers,
      caregiverMembers: elder.caregiverMembers,
    });
    actions.push({ type: 'ALERT_CREATED', id: data?.id, detail: severity });
  };
  const pendingDoses = async (fromMs: number, toMs: number) => {
    const now = Date.now();
    const { data } = must(await client.models.DoseEvent.listDoseEventByElderIdAndScheduledAt(
      { elderId: elder.id, scheduledAt: { between: [iso(now + fromMs), iso(now + toMs)] } },
      { filter: { status: { eq: 'PENDING' } } },
    ), 'DoseEvent by elder');
    return data.sort((x, y) => x.scheduledAt.localeCompare(y.scheduledAt));
  };
  /** Otra persona (o la app) pudo registrar la toma mientras la tableta preguntaba: no se pisa un registro que ya existe. */
  // Si no se puede leer, falla (y la voz da el mensaje de error): nunca se dice "ya anoté" sin haber guardado.
  const stillPending = async (id: string) => must(await client.models.DoseEvent.get({ id }), 'DoseEvent.get').data?.status === 'PENDING';
  const medName = async (medicationId: string) =>
    (await client.models.Medication.get({ id: medicationId })).data?.name ?? u('tu medicina', 'su medicina');

  let replyText = '';

  switch (intent) {
    case 'DOSE_REPLY': {
      // Un error al leer no es "ya está anotado": falla y la tableta dice que no pudo.
      const found = await Promise.all((input.doseIds ?? []).map(async (id) => must(await client.models.DoseEvent.get({ id }), 'DoseEvent.get').data));
      const doses = found.filter((d): d is NonNullable<typeof d> => !!d && d.elderId === elder.id && d.status === 'PENDING');
      if (doses.length === 0) {
        // Ya la registró otra persona (o ya se contestó): no se vuelve a preguntar.
        replyText = `Ya está anotado, ${first}. Gracias.`;
        break;
      }
      const medNames = await Promise.all(doses.map((d) => medName(d.medicationId)));
      const decision = decideReply({
        answer: parseAnswer(utterance),
        name: first,
        medNames,
        scheduledAt: doses[0].scheduledAt,
        snoozeCount: Math.max(...doses.map((d) => d.snoozeCount ?? 0)),
        unclearCount: input.unclearCount ?? 0,
        now: deps.now?.() ?? new Date(),
        address: a,
      });
      const nowIso = (deps.now?.() ?? new Date()).toISOString();
      const record = async (status: 'TAKEN' | 'REFUSED') => {
        for (const d of doses) {
          if (!(await stillPending(d.id))) continue;
          await client.models.DoseEvent.update({ id: d.id, status, recordedBy: who, recordedAt: nowIso, note: utterance });
          actions.push({ type: 'DOSE_RECORDED', id: d.id, detail: status });
        }
      };
      switch (decision.outcome) {
        case 'TAKEN':
          await record('TAKEN');
          break;
        case 'REFUSED':
          await record('REFUSED');
          await alert('DECISION', `${shown} no quiso tomar ${joinNames(medNames)}.`);
          break;
        case 'SNOOZE':
          for (const d of doses) {
            await client.models.DoseEvent.update({ id: d.id, snoozeCount: decision.snoozeCount, snoozedUntil: decision.snoozedUntil });
            actions.push({ type: 'DOSE_SNOOZED', id: d.id, detail: String(decision.snoozeCount) });
          }
          break;
        case 'SNOOZE_LIMIT':
        case 'GIVE_UP':
          // Deja de preguntar: la familia se entera por la alerta de los 30 minutos (check-doses).
          for (const d of doses) {
            await client.models.DoseEvent.update({ id: d.id, snoozedUntil: decision.snoozedUntil });
            actions.push({ type: 'DOSE_CLOSED', id: d.id });
          }
          break;
        case 'REASK':
          actions.push({ type: 'DOSE_REASK' });
          break;
      }
      replyText = decision.replyText;
      break;
    }
    case 'CONFIRM_DOSE': {
      // TODO: zona horaria del Elder y ventana configurable.
      const [dose] = await pendingDoses(-3 * HOUR, 1 * HOUR);
      if (!dose) {
        replyText = u(`No encuentro ninguna pastilla pendiente ahora, ${first}. Si quieres, le aviso a tu familia.`, `No encuentro ninguna pastilla pendiente ahora, ${first}. Si quiere, le aviso a su familia.`);
        break;
      }
      if (await stillPending(dose.id)) {
        await client.models.DoseEvent.update({ id: dose.id, status: 'TAKEN', recordedBy: who, recordedAt: new Date().toISOString(), note: utterance });
        actions.push({ type: 'DOSE_RECORDED', id: dose.id, detail: 'TAKEN' });
      }
      replyText = u(`Muy bien, ${first}. Ya anoté que tomaste ${await medName(dose.medicationId)}.`, `Muy bien, ${first}. Ya anoté que tomó ${await medName(dose.medicationId)}.`);
      break;
    }
    case 'REFUSE_DOSE': {
      const [dose] = await pendingDoses(-3 * HOUR, 1 * HOUR);
      const name = dose ? await medName(dose.medicationId) : 'una medicina';
      if (dose && (await stillPending(dose.id))) {
        await client.models.DoseEvent.update({ id: dose.id, status: 'REFUSED', recordedBy: who, recordedAt: new Date().toISOString(), note: utterance });
        actions.push({ type: 'DOSE_RECORDED', id: dose.id, detail: 'REFUSED' });
      }
      if (SYMPTOM.test(normalize(utterance))) await logCare('SYMPTOM', utterance);
      await alert('DECISION', `${shown} no quiso tomar ${name}.`);
      replyText = u('Está bien, no pasa nada. Le aviso a tu familia para que lo sepan.', 'Está bien, no pasa nada. Le aviso a su familia para que lo sepan.');
      break;
    }
    case 'LOG_MEAL':
      await logCare('MEAL', 'yes');
      replyText = u(`Qué bueno, ${first}. Ya anoté que comiste.`, `Qué bueno, ${first}. Ya anoté que comió.`);
      break;
    case 'LOG_WATER': {
      await logCare('WATER', 'yes');
      replyText = parseQuickLog(utterance)?.liquidType === 'GLUCERNA' ? u('Muy bien. Ya anoté que tomaste tu Glucerna.', 'Muy bien. Ya anoté que tomó su Glucerna.') : u('Muy bien. Ya anoté que tomaste agua.', 'Muy bien. Ya anoté que tomó agua.');
      break;
    }
    case 'LOG_MOOD': {
      const m = parseQuickLog(utterance)?.moodValue ?? 'OTRO';
      await logCare('MOOD', m.toLowerCase());
      replyText = m === 'TRISTE' || m === 'INQUIETA' ? u(`Lo siento, ${first}. Ya le conté a tu familia cómo te sientes.`, `Lo siento, ${first}. Ya le conté a su familia cómo se siente.`) : u(`Qué bueno, ${first}. Ya anoté cómo te sientes.`, `Qué bueno, ${first}. Ya anoté cómo se siente.`);
      break;
    }
    case 'REPORT_SYMPTOM': {
      const urgent = ALARM.test(normalize(utterance));
      await logCare('SYMPTOM', utterance);
      await alert(urgent ? 'URGENT' : 'DECISION', `${shown} dice: "${utterance}"`, urgent ? { need: 'URGENTE', routeTo: 'TODOS' } : undefined);
      replyText = urgent
        ? u('Ya avisé a tu familia ahora mismo. Quédate tranquila y no te levantes. Si te sientes muy mal, llama al 911.', 'Ya avisé a su familia ahora mismo. Quédese tranquila y no se levante. Si se siente muy mal, llame al 911.')
        : u(`Lo siento, ${first}. Ya le avisé a tu familia.`, `Lo siento, ${first}. Ya le avisé a su familia.`);
      break;
    }
    case 'CALL_FAMILY':
      // "Necesito ayuda" sin más: primero se le pregunta qué necesita (shared/help.ts). "Auxilio", "llama a mi familia"
      // o una señal de alarma: urgente de inmediato, a la familia y a la cuidadora de turno.
      if (isPlainHelp(utterance)) {
        replyText = helpQuestion(a);
        actions.push({ type: 'HELP_ASK' });
        break;
      }
      await alert('URGENT', `${shown} pidió ayuda: "${utterance}"`, { need: 'URGENTE', routeTo: 'TODOS' });
      replyText = helpReply('URGENTE', [], a);
      break;
    case 'HELP_REPLY': {
      const answer = helpAnswer(utterance);
      if (answer === 'NADA') {
        replyText = helpReply('NADA', [], a);
        break;
      }
      // Quién está de turno ahora (horario de la cuidadora y descansos de hoy), para decirle a quién se avisó.
      const now = deps.now?.() ?? new Date();
      const today = mxNow(now).ymd;
      const [team, cov] = await Promise.all([
        client.models.CareMember.listCareMemberByCareCircleId({ careCircleId: elder.careCircleId }),
        client.models.CareCoverage.listCareCoverageByElderIdAndDate({ elderId: elder.id, date: { eq: today } }),
      ]);
      const onDutyNames = team.data
        .filter((m) => m.role === 'CAREGIVER' && m.active !== false && !!m.phoneE164)
        .map((m): Shift => ({ name: m.displayName, workDays: m.workDays, workFrom: m.workFrom, workTo: m.workTo }))
        .filter((sh) => onDuty(sh, cov.data, now))
        .map((sh) => sh.name.split(' ')[0]);
      await alert(answer === 'ALGO' ? 'DECISION' : 'URGENT', helpReason(shown, answer, utterance), { need: answer, routeTo: answer === 'ALGO' ? 'TURNO' : 'TODOS' });
      replyText = helpReply(answer, onDutyNames, a);
      break;
    }
    case 'ASK_STATUS': {
      const [next] = await pendingDoses(-3 * HOUR, 12 * HOUR);
      const since = iso(Date.now() - 18 * HOUR);
      const { data: logs } = await client.models.CareLog.listCareLogByElderId(
        { elderId: elder.id },
        { filter: { createdAt: { ge: since }, type: { eq: 'MEAL' } } },
      );
      const ate = logs.some((l) => l.rating !== 'NO_COMIO') ? u('Sí, ya comiste hoy.', 'Sí, ya comió hoy.') : u('Todavía no anoto que hayas comido.', 'Todavía no anoto que haya comido.');
      const pill = next
        ? u(`Te toca ${await medName(next.medicationId)} a ${spokenTime(hhmmMx(new Date(next.scheduledAt)))}.`, `Le toca ${await medName(next.medicationId)} a ${spokenTime(hhmmMx(new Date(next.scheduledAt)))}.`)
        : u('No tienes pastillas pendientes por ahora.', 'No tiene pastillas pendientes por ahora.');
      replyText = `${ate} ${pill}`;
      break;
    }
    case 'NEED_CHANGE': {
      // Pide que la cambien: queda como pendiente en /hoy (rojo, primero) y la familia recibe un aviso. Si ya lo pidió
      // hace menos de 15 minutos, no se repite el aviso.
      const now = deps.now?.() ?? new Date();
      const { data: recent } = await client.models.BedCareEvent.listBedCareEventByElderIdAndDoneAt(
        { elderId: elder.id, doneAt: { ge: iso(now.getTime() - 15 * 60_000) } },
        { filter: { kind: { eq: 'ASEO' } } },
      );
      const already = recent.some((e) => (e.findings ?? []).includes(PIDE_CAMBIO));
      if (!already) {
        const at = now.toISOString();
        const { data } = await client.models.BedCareEvent.create({
          careCircleId: elder.careCircleId,
          elderId: elder.id,
          kind: 'ASEO',
          findings: [PIDE_CAMBIO],
          doneAt: at,
          recordedAt: at,
          recordedBy: who,
          familyMembers: elder.familyMembers,
          caregiverMembers: elder.caregiverMembers,
        });
        actions.push({ type: 'BEDCARE_CREATED', id: data?.id, detail: PIDE_CAMBIO });
        const a = requestAlert(shown);
        await alert(a.severity, a.reason);
      }
      replyText = already ? u('Ya avisé, ya vienen. Aquí estoy contigo.', 'Ya avisé, ya vienen. Aquí estoy con usted.') : u('Ya le avisé a quien te cuida. En un momento te cambian.', 'Ya le avisé a quien la cuida. En un momento la cambian.');
      break;
    }
    case 'ASK_DOSE_TAKEN': {
      // "¿Ya me tomé la Diosmina de las 12?": se contesta con lo anotado hoy; nunca se le dice que se la tome.
      const now = deps.now?.() ?? new Date();
      const { start, end } = mxDayBounds(mxNow(now).ymd);
      const [meds, doses, members] = await Promise.all([
        client.models.Medication.listMedicationByElderId({ elderId: elder.id }),
        client.models.DoseEvent.listDoseEventByElderIdAndScheduledAt({ elderId: elder.id, scheduledAt: { between: [start.toISOString(), end.toISOString()] } }),
        client.models.CareMember.listCareMemberByCareCircleId({ careCircleId: elder.careCircleId }),
      ]);
      must(doses, 'DoseEvent by elder');
      const names = new Map(members.data.map((m) => [m.id, m.displayName]));
      replyText = recallReply(utterance, meds.data.map((m) => ({ id: m.id, name: m.name })), doses.data, now, (id) => names.get(id), a);
      break;
    }
    case 'ASK_CAREGIVER': {
      // "¿Mañana viene Rosa?" / "¿Hasta cuándo viene la cuidadora?": con lo anotado en Cuidadora y respaldo.
      const now = deps.now?.() ?? new Date();
      const today = mxNow(now).ymd;
      const [team, cov] = await Promise.all([
        client.models.CareMember.listCareMemberByCareCircleId({ careCircleId: elder.careCircleId }),
        client.models.CareCoverage.listCareCoverageByElderIdAndDate({ elderId: elder.id, date: { between: [addDays(today, -1), addDays(today, 31)] } }),
      ]);
      must(cov, 'CareCoverage by elder');
      const caregivers = team.data
        .filter((m) => m.role === 'CAREGIVER' && m.active !== false)
        .map((m) => ({ name: m.displayName, workDays: m.workDays, workFrom: m.workFrom, workTo: m.workTo }));
      replyText = caregiverReply({ utterance, caregivers, entries: cov.data, now });
      break;
    }
    case 'ASK_NEWS':
    case 'NEWS_TODAY': {
      // NEWS_TODAY: la tableta o Alexa en su primera interacción del día; solo desde las 11:30 y solo lo que no se le
      // ha dicho hoy (si no hay nada, replyText queda vacío y no se dice nada). ASK_NEWS: ella pregunta; se repite todo.
      const now = deps.now?.() ?? new Date();
      const ymd = mxNow(now).ymd;
      const { data: all } = must(await client.models.FamilyNews.listFamilyNewsByElderId({ elderId: elder.id }), 'FamilyNews by elder');
      const today = newsOn(all, ymd);
      const toTell = intent === 'ASK_NEWS' ? today : newsTime(now) ? today.filter((n) => n.toldOn !== ymd) : [];
      replyText = newsSpeech(toTell) || (intent === 'ASK_NEWS' ? 'Hoy no hay noticias nuevas de la familia.' : '');
      for (const n of toTell.filter((x) => x.toldOn !== ymd)) {
        await client.models.FamilyNews.update({ id: n.id, toldOn: ymd });
        actions.push({ type: 'NEWS_TOLD', id: n.id });
      }
      break;
    }
    case 'PLAY_FAMILY_VOICE': {
      const { data: all } = await client.models.FamilyVoice.listFamilyVoiceByElderId({ elderId: elder.id });
      let voice = input.targetId ? all.find((v) => v.id === input.targetId) : undefined;
      if (!voice) {
        const filter = extractVoiceFilter(utterance);
        const pool = all
          .filter((v) => v.id !== input.excludeId)
          .filter((v) => !filter || normalize(`${v.recordedByName} ${v.relationship ?? ''}`).includes(filter));
        const unheard = pool.filter((v) => !v.playCount).sort((x, y) => y.createdAt.localeCompare(x.createdAt));
        voice = unheard[0] ?? pool[Math.floor(Math.random() * pool.length)];
        if (!voice) {
          replyText = filter
            ? u(`No encuentro mensajes de ${filter}. Puedes pedirme otro, o decir: quiero oír a mi familia.`, `No encuentro mensajes de ${filter}. Puede pedirme otro, o decir: quiero oír a mi familia.`)
            : u('Todavía no hay mensajes de tu familia. Les voy a avisar para que te manden uno.', 'Todavía no hay mensajes de su familia. Les voy a avisar para que le manden uno.');
          break;
        }
      }
      const url = await deps.signAudioUrl(voice.s3Key);
      const who = `${voice.recordedByName}${voice.relationship ? `, ${u('tu', 'su')} ${voice.relationship}` : ''}`;
      const resuming = (input.offsetMs ?? 0) > 0;
      if (!resuming) {
        await client.models.FamilyVoice.update({ id: voice.id, playCount: (voice.playCount ?? 0) + 1, lastPlayedAt: iso(Date.now()) });
        // La duración es la del mensaje completo (aproximación; no se mide cuánto escuchó realmente).
        await client.models.ListeningSession.create({
          careCircleId: elder.careCircleId,
          elderId: elder.id,
          sourceType: 'FAMILY_VOICE',
          itemId: voice.id,
          title: voice.title,
          startedAt: iso(Date.now()),
          durationSec: voice.durationSec ?? 0,
          familyMembers: elder.familyMembers,
          caregiverMembers: elder.caregiverMembers,
        });
      }
      actions.push({ type: 'PLAY_AUDIO', id: voice.id, url, title: voice.title, detail: who, token: `fv:${voice.id}`, offsetMs: input.offsetMs ?? 0 });
      replyText = resuming ? '' : u(`Te habla ${who}.`, `Le habla ${who}.`);
      break;
    }
    case 'ASK_BOOK_SUGGESTION': {
      const { data: all } = await client.models.BookSuggestion.listBookSuggestionByElderId({ elderId: elder.id });
      const s = all.filter((b) => b.status === 'SUGGESTED').sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0];
      const about = s ? `${s.author ? ` de ${s.author}` : ''}` : '';
      const blurb = spokenDescription(s?.description);
      replyText = s
        ? u(`${s.suggestedByName} te recomendó ${s.title}${about}.${blurb ? ` ${blurb}` : ''}${s.note && s.note.length <= 120 ? ` Dice: ${s.note}.` : ''} Para escucharlo, di: ${bookPhrase(s.source, s.title)}.`, `${s.suggestedByName} le recomendó ${s.title}${about}.${blurb ? ` ${blurb}` : ''}${s.note && s.note.length <= 120 ? ` Dice: ${s.note}.` : ''} Para escucharlo, diga: ${bookPhrase(s.source, s.title)}.`)
        : u('Por ahora no tienes libros recomendados.', 'Por ahora no tiene libros recomendados.');
      break;
    }
    case 'PLAY_AUDIOBOOK':
    case 'PAUSE_AUDIOBOOK': {
      // La tableta le dice la orden al Echo en voz alta (el cliente arma el texto con la forma fija de shared/alexa-command.ts).
      const { data: all } = await client.models.BookSuggestion.listBookSuggestionByElderId({ elderId: elder.id });
      const cur = all.find((b) => b.isCurrent && b.source === 'AUDIBLE');
      const pause = intent === 'PAUSE_AUDIOBOOK';
      if (!cur) {
        replyText = u('No tengo un audiolibro listo. Tu familia te lo puede dejar marcado.', 'No tengo un audiolibro listo. Su familia se lo puede dejar marcado.');
        break;
      }
      if (input.channel === 'alexa') {
        // Desde el Echo no hay a quién pedírselo: ella misma lo dice.
        replyText = pause ? u('Para pausarlo, di: Alexa, pausa.', 'Para pausarlo, diga: Alexa, pausa.') : u(`Para escucharlo, di: ${bookPhrase('AUDIBLE', cur.title)}.`, `Para escucharlo, diga: ${bookPhrase('AUDIBLE', cur.title)}.`);
        break;
      }
      actions.push({ type: 'ALEXA_COMMAND', detail: pause ? 'pause' : 'play', title: cur.title });
      // Ojo: esta frase la dice la tableta junto al Echo, así que NO debe llevar la palabra "Alexa" (el Echo la tomaría como orden).
      replyText = pause ? 'Lo pauso.' : u('Voy a poner tu audiolibro.', 'Voy a poner su audiolibro.');
      break;
    }
    case 'RATE_BOOK': {
      const { data: all } = await client.models.BookSuggestion.listBookSuggestionByElderId({ elderId: elder.id });
      const s = all
        .filter((b) => b.status === 'SUGGESTED' || b.status === 'STARTED')
        .sort((x, y) => y.updatedAt.localeCompare(x.updatedAt))[0];
      if (!s) {
        replyText = 'No tengo ningún libro por calificar.';
        break;
      }
      const liked = !isDislike(utterance);
      await client.models.BookSuggestion.update({ id: s.id, status: liked ? 'LIKED' : 'DISLIKED' });
      actions.push({ type: 'BOOK_RATED', id: s.id, detail: liked ? 'LIKED' : 'DISLIKED' });
      await alert('INFO', `A ${shown} ${liked ? 'le gustó' : 'no le gustó'} "${s.title}"${liked ? '' : '. Quizá quieran sugerirle otro.'}`);
      replyText = liked ? u(`Me alegra mucho, ${first}. Le aviso a tu familia.`, `Me alegra mucho, ${first}. Le aviso a su familia.`) : u('Gracias por decirme. Le aviso a tu familia para que te busquen otro.', 'Gracias por decirme. Le aviso a su familia para que le busquen otro.');
      break;
    }
    case 'RESUME_BOOK': {
      const { data: all } = await client.models.BookProgress.listBookProgressByElderId({ elderId: elder.id });
      const p = input.targetId
        ? all.find((b) => b.id === input.targetId)
        : all.filter((b) => !b.completed).sort((x, y) => y.updatedAt.localeCompare(x.updatedAt))[0];
      const urls = (p?.chapterUrls ?? []).filter((u): u is string => !!u);
      if (!p || urls.length === 0) {
        replyText = u('No tengo un libro empezado. Tu familia te puede agregar uno.', 'No tengo un libro empezado. Su familia puede agregarle uno.');
        break;
      }
      const delta = input.chapterDelta ?? 0;
      const idx = Math.max(0, (p.chapterIndex ?? 0) + delta);
      if (idx >= urls.length) {
        await client.models.BookProgress.update({ id: p.id, completed: true });
        replyText = u(`Terminaste ${p.title}. ¡Qué bien! Le aviso a tu familia.`, `Terminó ${p.title}. ¡Qué bien! Le aviso a su familia.`);
        await alert('INFO', `${shown} terminó el libro "${p.title}".`);
        break;
      }
      const offset = delta !== 0 ? 0 : (input.offsetMs ?? p.offsetMs ?? 0);
      if (delta !== 0) await client.models.BookProgress.update({ id: p.id, chapterIndex: idx, offsetMs: 0 });
      const chapterTitle = p.chapterTitles?.[idx] ?? `capítulo ${idx + 1}`;
      actions.push({ type: 'PLAY_AUDIO', id: p.id, url: urls[idx], title: `${p.title}: ${chapterTitle}`, token: `bk:${p.id}:${idx}:${offset}`, offsetMs: offset });
      replyText = `Seguimos con ${p.title}. ${chapterTitle}.`;
      break;
    }
    case 'BORED_SUGGEST': {
      // Rotación: si lo repite en 3 horas, pasa a la siguiente sugerencia de la lista de prioridades.
      const { data: prior } = await client.models.CareLog.listCareLogByElderId(
        { elderId: elder.id },
        { filter: { type: { eq: 'MOOD' }, value: { eq: 'aburrida' }, createdAt: { ge: iso(Date.now() - 3 * HOUR) } } },
      );
      await logCare('MOOD', 'aburrida'); // la familia lo ve en el resumen

      const [{ data: voices }, { data: routines }, { data: suggestions }, { data: progress }] = await Promise.all([
        client.models.FamilyVoice.listFamilyVoiceByElderId({ elderId: elder.id }),
        client.models.TvRoutine.listTvRoutineByElderId({ elderId: elder.id }),
        client.models.BookSuggestion.listBookSuggestionByElderId({ elderId: elder.id }),
        client.models.BookProgress.listBookProgressByElderId({ elderId: elder.id }),
      ]);
      const active = routines.filter((r) => r.active !== false);
      const candidates: string[] = [];

      // 1. Voz de la familia sin escuchar.
      const unheard = voices.filter((v) => !v.playCount).sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0];
      if (unheard) candidates.push(u(`${unheard.recordedByName} te mandó un mensaje. Para oírlo, di: quiero oír a ${unheard.recordedByName}.`, `${unheard.recordedByName} le mandó un mensaje. Para oírlo, diga: quiero oír a ${unheard.recordedByName}.`));

      // 2. Programa de tele que toca pronto (en la próxima hora, o empezó hace menos de 15 minutos).
      const soon = upcoming(active, new Date(), 60, 15)[0];
      if (soon) {
        const label = programLabel(soon.category, a);
        const when = label.charAt(0).toUpperCase() + label.slice(1);
        candidates.push(`${when} ${soon.category === 'NEWS' ? 'empiezan' : 'empieza'} a ${spokenTime(soon.scheduledTime!)}. ${u('Puedes decir', 'Puede decir')}: ${alexaPhrase(soon.phrase)}`);
      }

      // 3. Libro sugerido, o libro libre en progreso.
      const book = suggestions.filter((b) => b.status === 'SUGGESTED').sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0];
      if (book) candidates.push(u(`${book.suggestedByName} te recomendó ${book.title}. Para escucharlo, di: Alexa, lee ${book.title}.`, `${book.suggestedByName} le recomendó ${book.title}. Para escucharlo, diga: Alexa, lee ${book.title}.`));
      const reading = progress.filter((p) => !p.completed)[0];
      if (reading) candidates.push(u(`Puedes seguir con tu libro ${reading.title}. Di: sigue con mi libro.`, `Puede seguir con su libro ${reading.title}. Diga: sigue con mi libro.`));

      // 4. Cualquier rutina de tele registrada, aunque no sea para ahora.
      const any = active[0];
      if (any) candidates.push(`${u('Puedes decir', 'Puede decir')}: ${alexaPhrase(any.phrase)}`);

      if (candidates.length === 0) {
        await alert('INFO', `${shown} dice que está aburrida y no hay nada que sugerirle. Quizá quieran mandarle un mensaje de voz o agregar una rutina de tele.`);
        replyText = u(`Aquí estoy contigo, ${first}. Le voy a avisar a tu familia para que te manden algo.`, `Aquí estoy con usted, ${first}. Le voy a avisar a su familia para que le manden algo.`);
      } else {
        replyText = candidates[prior.length % candidates.length];
      }
      break;
    }
    case 'ASK_TV_SCHEDULE': {
      const { data: routines } = await client.models.TvRoutine.listTvRoutineByElderId({ elderId: elder.id });
      const today = todaysProgram(routines);
      const asked = normalize(utterance);
      const wanted = today.filter(
        (r) =>
          (/novela/.test(asked) && r.category === 'NOVELA') ||
          (/noticia|noticiero/.test(asked) && r.category === 'NEWS') ||
          (/musica/.test(asked) && r.category === 'MUSIC') ||
          (/pelicula/.test(asked) && r.category === 'MOVIE'),
      );
      if (today.length === 0) {
        replyText = u('Hoy no tienes programas anotados. Si quieres ver la tele, puedes pedirle ayuda a tu familia.', 'Hoy no tiene programas anotados. Si quiere ver la tele, puede pedirle ayuda a su familia.');
      } else if (wanted.length > 0) {
        const r = wanted[0];
        replyText = `${r.category === 'NEWS' ? 'Las noticias son' : `${programLabel(r.category, a).replace(/^(tu|su)/, (x) => x.toUpperCase().charAt(0) + x.slice(1))} es`} a ${spokenTime(r.scheduledTime!)}. ${u('Para verlo, di', 'Para verlo, diga')}: ${alexaPhrase(r.phrase)}`;
      } else {
        const list = today.slice(0, 3).map((r) => `a ${spokenTime(r.scheduledTime!)}, ${programLabel(r.category, a)}`).join('; ');
        replyText = `${u('Hoy tienes', 'Hoy tiene')}: ${list}.`;
      }
      break;
    }
    case 'ANSWER_CALL':
      actions.push({ type: 'CALL_ANSWER' });
      replyText = 'Voy a contestar.';
      break;
    case 'DECLINE_CALL':
      actions.push({ type: 'CALL_DECLINE' });
      replyText = 'Está bien, no contesto.';
      break;
    case 'HANG_UP':
      actions.push({ type: 'CALL_HANGUP' });
      replyText = 'Cuelgo la llamada.';
      break;
    default:
      if (input.context) {
        // Dentro de una llamada no se conversa: no se entendió una orden de llamada.
        replyText = input.context === 'incoming_call' ? u('No te entendí. Di: contesta, o di: no.', 'No le entendí. Diga: contesta, o diga: no.') : '';
        break;
      }
      // TODO(Bedrock): conversación breve y cálida generada con Nova (sin dar consejo médico).
      replyText = u(`Aquí estoy, ${first}. Puedes decirme si ya tomaste tu pastilla, si comiste, o si necesitas ayuda.`, `Aquí estoy, ${first}. Puede decirme si ya tomó su pastilla, si comió, o si necesita ayuda.`);
  }

  return { replyText, actions, intent };
};
