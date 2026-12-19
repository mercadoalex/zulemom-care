import * as Alexa from 'ask-sdk-core';
import type { RequestEnvelope, ResponseEnvelope } from 'ask-sdk-model';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/alexa-handler';
import type { Schema } from '../../data/resource';
import type { Intent, VoiceBrainInput, VoiceBrainOutput } from '../voice-brain/types';
import { alexaPhrase, startingText, upcoming } from '../shared/tv';
import { findDoseToAsk } from '../shared/dose-ask';
import { ackSpeech, ackToTell, helpQuestion } from '../shared/help';
import { addressOf, pick, type Address } from '../shared/address';
import { elderDisplayName } from '../shared/elder';
import { REMINDERS_SCOPE, buildReminderRequest, desiredTimes, parseStored, planReminderSync, reminderText, type StoredReminders } from '../shared/reminders';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const data = generateClient<Schema>();
const lambda = new LambdaClient({});

const SKILL_ID = process.env.ALEXA_SKILL_ID ?? '';
const VOICE_BRAIN = process.env.VOICE_BRAIN_FUNCTION_NAME ?? '';

const deviceIdOf = (h: Alexa.HandlerInput) => h.requestEnvelope.context.System.device?.deviceId ?? '';
const userIdOf = (h: Alexa.HandlerInput) => h.requestEnvelope.context.System.user.userId;

async function linkedElderId(h: Alexa.HandlerInput): Promise<string | undefined> {
  const deviceId = deviceIdOf(h);
  if (!deviceId) return undefined;
  const { data: links } = await data.models.AlexaLink.listAlexaLinkByDeviceId(
    { deviceId },
    { filter: { status: { eq: 'LINKED' } } },
  );
  return links[0]?.elderId;
}

type SessionDose = { pendingDoseIds?: string[]; unclearCount?: number };

/**
 * De tú o de usted: se lee del ajuste de la persona (Elder.address) una vez por petición (AddressInterceptor) y los
 * manejadores la usan con u(tú, usted). Un aparato sin vincular (todavía no hay persona) habla de tú.
 */
const addressOfRequest = (h: Alexa.HandlerInput): Address => ((h.attributesManager.getRequestAttributes() as { address?: Address }).address ?? 'TU');
const U = (h: Alexa.HandlerInput) => pick(addressOfRequest(h));
const AddressInterceptor: Alexa.RequestInterceptor = {
  async process(h) {
    try {
      const link = await linkOf(h);
      const elder = link ? (await data.models.Elder.get({ id: link.elderId })).data : null;
      h.attributesManager.setRequestAttributes({ ...h.attributesManager.getRequestAttributes(), address: addressOf(elder) });
    } catch (e) {
      console.error('address', e instanceof Error ? e.message : e); // sin dato, se le habla de tú: la respuesta no se pierde
    }
  },
};

async function linkOf(h: Alexa.HandlerInput) {
  const deviceId = deviceIdOf(h);
  if (!deviceId) return undefined;
  const { data: links } = await data.models.AlexaLink.listAlexaLinkByDeviceId({ deviceId }, { filter: { status: { eq: 'LINKED' } } });
  return links[0];
}

const remindersGranted = (h: Alexa.HandlerInput): boolean =>
  h.requestEnvelope.context.System.user.permissions?.scopes?.[REMINDERS_SCOPE]?.status === 'GRANTED';

type LinkRow = NonNullable<Awaited<ReturnType<typeof linkOf>>>;

/**
 * Deja los recordatorios diarios de Alexa iguales a los horarios de las medicinas activas: crea los que faltan,
 * borra los que ya no hacen falta y recrea los que llevan otro nombre. Solo llama a la API si hay diferencias.
 * La Reminders API exige el token de una solicitud de Alexa, por eso se corre al abrir la skill y cuando
 * se aceptan los permisos, no en el momento exacto en que la familia edita una medicina.
 */
async function syncReminders(h: Alexa.HandlerInput, link: LinkRow): Promise<void> {
  const { data: elder } = await data.models.Elder.get({ id: link.elderId });
  if (!elder) return;
  const name = elderDisplayName(elder);
  const { data: meds } = await data.models.Medication.listMedicationByElderId({ elderId: link.elderId });
  const stored = parseStored(link.reminderTokens);
  const address = addressOf(elder);
  const plan = planReminderSync(desiredTimes(meds), stored, name, address);
  if (plan.create.length === 0 && plan.remove.length === 0) return;

  const api = h.serviceClientFactory!.getReminderManagementServiceClient();
  const next: StoredReminders = { ...stored };
  for (const r of plan.remove) {
    try {
      await api.deleteReminder(r.token);
    } catch (e) {
      console.error('deleteReminder', r.hhmm, e instanceof Error ? e.message : e); // si ya no existe en Alexa, igual se olvida el token
    }
    delete next[r.hhmm];
  }
  for (const hhmm of plan.create) {
    try {
      const res = await api.createReminder(buildReminderRequest(hhmm, name, new Date(), address));
      next[hhmm] = { token: res.alertToken!, name, text: reminderText(name, address) };
    } catch (e) {
      console.error('createReminder', hhmm, e instanceof Error ? e.message : e);
    }
  }
  await data.models.AlexaLink.update({ id: link.id, reminderTokens: JSON.stringify(next) });
}

/**
 * Recordatorios de pastillas: si la familia los activó y Alexa aún no tiene el permiso, la respuesta lleva una
 * tarjeta de permisos (se acepta en la app de Alexa, sin molestar con voz). Con el permiso, se sincronizan.
 */
async function remindersHousekeeping(h: Alexa.HandlerInput, link: LinkRow | undefined): Promise<void> {
  if (!link?.remindersEnabled) return;
  if (!remindersGranted(h)) {
    h.responseBuilder.withAskForPermissionsConsentCard([REMINDERS_SCOPE]);
    return;
  }
  try {
    await syncReminders(h, link);
  } catch (e) {
    console.error('syncReminders', e instanceof Error ? e.message : e);
  }
}

/** Respuesta a "¿ya te tomaste tu pastilla?" (sí, no, o lo que diga): la interpreta y registra voiceBrain. */
async function doseReply(h: Alexa.HandlerInput, utterance: string) {
  const elderId = await linkedElderId(h);
  const attrs = h.attributesManager.getSessionAttributes() as SessionDose;
  if (!elderId || !attrs.pendingDoseIds?.length) return h.responseBuilder.speak(U(h)('¿En qué te ayudo?', '¿En qué le ayudo?')).reprompt(U(h)('¿En qué te ayudo?', '¿En qué le ayudo?')).getResponse();
  const out = await askBrain({ elderId, channel: 'alexa', locale: 'es-MX', utterance, doseIds: attrs.pendingDoseIds, unclearCount: attrs.unclearCount ?? 0 });
  if (out.actions.some((a) => a.type === 'DOSE_REASK')) {
    h.attributesManager.setSessionAttributes({ ...attrs, unclearCount: (attrs.unclearCount ?? 0) + 1 });
    return h.responseBuilder.speak(out.replyText).reprompt(out.replyText).getResponse();
  }
  h.attributesManager.setSessionAttributes({});
  // Sin "¿algo más?": la confirmación termina con calidez, sin insistir.
  if (out.intent === 'DOSE_REPLY') return h.responseBuilder.speak(out.replyText).withShouldEndSession(true).getResponse();
  return withAudio(h, out.replyText, out);
}

const hasPendingDose = (h: Alexa.HandlerInput) => ((h.attributesManager.getSessionAttributes() as SessionDose).pendingDoseIds?.length ?? 0) > 0;

/** Convierte una acción PLAY_AUDIO de voiceBrain en una directiva AudioPlayer.Play. */
function withAudio(h: Alexa.HandlerInput, speech: string, out: VoiceBrainOutput) {
  const play = out.actions.find((a) => a.type === 'PLAY_AUDIO' && a.url);
  const rb = h.responseBuilder;
  if (speech) rb.speak(speech);
  if (play?.url && play.token) {
    // Con AudioPlayer.Play la sesión debe terminar para que el audio arranque.
    rb.addAudioPlayerPlayDirective('REPLACE_ALL', play.url, play.token, play.offsetMs ?? 0, undefined, {
      title: play.title ?? 'Mensaje',
      subtitle: play.detail ?? '',
    }).withShouldEndSession(true);
  } else if (speech.includes('Alexa,')) {
    // Le pedimos que diga una frase "Alexa, ..." (rutina de tele o "Alexa, lee ..."). Se cierra la
    // sesión para que esa frase la atienda Alexa (rutinas, Audible) y no nuestra skill.
    rb.withShouldEndSession(true);
  } else {
    rb.reprompt('¿Algo más?');
  }
  return rb.getResponse();
}

async function askBrain(input: VoiceBrainInput): Promise<VoiceBrainOutput> {
  const res = await lambda.send(
    new InvokeCommand({ FunctionName: VOICE_BRAIN, Payload: Buffer.from(JSON.stringify(input)) }),
  );
  if (res.FunctionError || !res.Payload) throw new Error(`voice-brain: ${res.FunctionError ?? 'sin respuesta'}`);
  return JSON.parse(Buffer.from(res.Payload).toString()) as VoiceBrainOutput;
}

/** "Rosa ya viene. " si alguien contestó "Ya voy" hace poco y no se le ha dicho (shared/help.ts); lo marca como dicho. */
async function ackPrefix(elderId: string): Promise<string> {
  try {
    const { data: alerts } = await data.models.Alert.listAlertByElderId({ elderId }, { filter: { ackAt: { attributeExists: true } } });
    const a = ackToTell(alerts, new Date());
    if (!a?.ackByName) return '';
    await data.models.Alert.update({ id: a.id, ackTold: true });
    return `${ackSpeech(a.ackByName)} `;
  } catch (e) {
    console.error('ackPrefix', e);
    return '';
  }
}

/** Sesión con la pregunta "¿Qué necesitas?" abierta (después de "necesito ayuda"). */
const hasPendingHelp = (h: Alexa.HandlerInput) => (h.attributesManager.getSessionAttributes() as { pendingHelp?: boolean }).pendingHelp === true;

/** Contesta "¿Qué necesitas?" con lo que dijo. Lo que no se entiende (o el silencio) es urgente: lo decide voice-brain. */
async function helpReplyFor(h: Alexa.HandlerInput, elderId: string, utterance: string) {
  h.attributesManager.setSessionAttributes({});
  const out = await askBrain({ elderId, channel: 'alexa', locale: 'es-MX', utterance: utterance || 'sin respuesta', helpPending: true });
  return h.responseBuilder.speak(out.replyText).reprompt('¿Algo más?').getResponse();
}

/**
 * Respuesta a "¿Qué necesitas?": cualquier intent mientras la pregunta está abierta. HelpAnswerIntent trae lo que
 * necesita (slot `need`); "me siento mal", "auxilio", "sí" y "no" llegan por sus intents; lo que Alexa no entiende
 * (Fallback) llega vacío y se trata como urgente.
 */
const HelpPending: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' && hasPendingHelp(h),
  async handle(h) {
    const elderId = await linkedElderId(h);
    if (!elderId) return h.responseBuilder.speak(NOT_LINKED).getResponse();
    const name = Alexa.getIntentName(h.requestEnvelope);
    const slot = (n: string) => Alexa.getSlotValue(h.requestEnvelope, n) ?? '';
    const utterance =
      name === 'HelpAnswerIntent' ? slot('need') || slot('kind') || 'algo'
      : name === 'AMAZON.YesIntent' ? 'sí'
      : ['AMAZON.NoIntent', 'AMAZON.StopIntent', 'AMAZON.CancelIntent'].includes(name) ? 'no'
      : name === 'CatchAllIntent' ? slot('phrase')
      : name === 'AMAZON.FallbackIntent' ? ''
      : (INTENT_MAP[name]?.utterance ?? '');
    return helpReplyFor(h, elderId, utterance);
  },
};

const NOT_LINKED =
  'Primero hay que vincularme con una persona. Pídele a tu familia el código de seis números y di: mi código es, y los números.';

/** Intents con frase canónica -> intención de voiceBrain. */
const INTENT_MAP: Record<string, { intent: Intent; utterance: string }> = {
  ConfirmDoseIntent: { intent: 'CONFIRM_DOSE', utterance: 'ya tomé mi pastilla' },
  RefuseDoseIntent: { intent: 'REFUSE_DOSE', utterance: 'no quiero tomar la pastilla' },
  LogMealIntent: { intent: 'LOG_MEAL', utterance: 'ya comí' },
  LogWaterIntent: { intent: 'LOG_WATER', utterance: 'ya tomé agua' },
  ReportSymptomIntent: { intent: 'REPORT_SYMPTOM', utterance: 'me siento mal' },
  AskStatusIntent: { intent: 'ASK_STATUS', utterance: '¿cómo voy hoy?' },
  CallFamilyIntent: { intent: 'CALL_FAMILY', utterance: 'necesito ayuda' },
  NeedChangeIntent: { intent: 'NEED_CHANGE', utterance: 'necesito que me cambien' },
  UrgentIntent: { intent: 'CALL_FAMILY', utterance: 'es urgente' },
  AskBookSuggestionIntent: { intent: 'ASK_BOOK_SUGGESTION', utterance: '¿qué libro me recomendaron?' },
  RateBookLikedIntent: { intent: 'RATE_BOOK', utterance: 'me gustó' },
  RateBookDislikedIntent: { intent: 'RATE_BOOK', utterance: 'no me gustó' },
  ResumeBookIntent: { intent: 'RESUME_BOOK', utterance: 'sigue con mi libro' },
  BoredIntent: { intent: 'BORED_SUGGEST', utterance: 'estoy aburrida' },
  AskTvScheduleIntent: { intent: 'ASK_TV_SCHEDULE', utterance: '¿qué hay hoy en la tele?' },
  NewsIntent: { intent: 'ASK_NEWS', utterance: '¿qué hay de nuevo?' },
  CaregiverUntilIntent: { intent: 'ASK_CAREGIVER', utterance: '¿hasta cuándo viene la cuidadora?' },
};

/** Voz de la familia aún no escuchada, la más reciente. */
async function newestUnheardVoice(elderId: string) {
  const { data: voices } = await data.models.FamilyVoice.listFamilyVoiceByElderId(
    { elderId },
    { filter: { playCount: { eq: 0 } } },
  );
  return voices.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}

/**
 * Saludo al abrir la skill. Prioridades:
 * 1. Es hora de una medicina (dosis PENDING de 5 min antes a 60 min después): se pregunta si ya se la tomó.
 * 2. Noticias de la familia (una vez al día, desde las 11:30), seguidas de la voz nueva si la hay.
 * 3. Voz nueva de la familia.
 * 4. Programa de tele en los próximos 15 minutos.
 * 5. Libro sugerido.
 * 6. Saludo normal.
 */
const Launch: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'LaunchRequest',
  async handle(h) {
    const link = await linkOf(h);
    const elderId = link?.elderId;
    if (!elderId) return h.responseBuilder.speak(NOT_LINKED).reprompt(NOT_LINKED).getResponse();
    await remindersHousekeeping(h, link);
    // Si alguien contestó "Ya voy" a su pedido de ayuda, es lo primero que se le dice ("Rosa ya viene.").
    const pre = await ackPrefix(elderId);

    // 1. Medicina, SIEMPRE primero (antes de voces de la familia, tele, etc.): de 5 min antes a 60 min después de la hora.
    const { data: elder } = await data.models.Elder.get({ id: elderId });
    const ask = elder ? await findDoseToAsk(data, elder) : null;
    if (ask) {
      h.attributesManager.setSessionAttributes({ pendingDoseIds: ask.doseIds, unclearCount: 0 } satisfies SessionDose);
      return h.responseBuilder.speak(pre + ask.question).reprompt(ask.question).getResponse();
    }

    // 2. Noticias de la familia: una vez al día, desde las 11:30. voice-brain decide qué falta decirle y lo marca.
    const news = (await askBrain({ elderId, channel: 'alexa', locale: 'es-MX', utterance: 'noticias de hoy', intentHint: 'NEWS_TODAY' })).replyText;

    // 3. Voz nueva de la familia (espera un sí o un no, la sesión sigue abierta). Si hubo noticia, va después.
    const voice = await newestUnheardVoice(elderId);
    if (voice) {
      h.attributesManager.setSessionAttributes({ pendingVoiceId: voice.id });
      const question = U(h)(`${voice.recordedByName} te mandó un mensaje. ¿Quieres oírlo?`, `${voice.recordedByName} le mandó un mensaje. ¿Quiere oírlo?`);
      return h.responseBuilder.speak(pre + (news ? `${news} Además, ${question.charAt(0).toLowerCase()}${question.slice(1)}` : question)).reprompt(question).getResponse();
    }
    if (news) return h.responseBuilder.speak(pre + news).reprompt('¿Algo más?').getResponse();

    // 4. Programa de tele pronto. Se cierra la sesión para que "Alexa, quiero ver..." lo atienda la rutina.
    const { data: routines } = await data.models.TvRoutine.listTvRoutineByElderId({ elderId });
    const soon = upcoming(routines.filter((r) => r.active !== false), new Date(), 15, 0)[0];
    if (soon) {
      const text = `${startingText(soon.category, addressOfRequest(h))}. ${U(h)('Puedes decir', 'Puede decir')}: ${alexaPhrase(soon.phrase)}`;
      return h.responseBuilder.speak(pre + text).withShouldEndSession(true).getResponse();
    }

    // 5. Libro sugerido.
    const brain = await askBrain({ elderId, channel: 'alexa', locale: 'es-MX', utterance: '¿qué libro me recomendaron?', intentHint: 'ASK_BOOK_SUGGESTION' });
    if (/ recomendó /.test(brain.replyText)) {
      return h.responseBuilder.speak(pre + brain.replyText).withShouldEndSession(true).getResponse();
    }

    // 6. Saludo.
    const u = U(h);
    const text = u('Hola, aquí estoy. Puedes decirme si ya tomaste tu pastilla, si comiste, o si quieres oír a tu familia.', 'Hola, aquí estoy. Puede decirme si ya tomó su pastilla, si comió, o si quiere oír a su familia.');
    return h.responseBuilder.speak(pre + text).reprompt(u('¿En qué te ayudo?', '¿En qué le ayudo?')).getResponse();
  },
};

/** "Sí" a "¿quieres oírlo?" (o "¿quiere oírlo?") reproduce la voz pendiente. */
const Yes: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' && Alexa.getIntentName(h.requestEnvelope) === 'AMAZON.YesIntent',
  async handle(h) {
    if (hasPendingDose(h)) return doseReply(h, 'sí');
    const { pendingVoiceId } = h.attributesManager.getSessionAttributes() as { pendingVoiceId?: string };
    const elderId = await linkedElderId(h);
    if (!pendingVoiceId || !elderId) return h.responseBuilder.speak(U(h)('¿En qué te ayudo?', '¿En qué le ayudo?')).reprompt(U(h)('¿En qué te ayudo?', '¿En qué le ayudo?')).getResponse();
    const out = await askBrain({ elderId, channel: 'alexa', locale: 'es-MX', utterance: 'quiero oír mi mensaje', intentHint: 'PLAY_FAMILY_VOICE', targetId: pendingVoiceId });
    return withAudio(h, out.replyText, out);
  },
};

const No: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' && Alexa.getIntentName(h.requestEnvelope) === 'AMAZON.NoIntent',
  handle: (h) => hasPendingDose(h) ? doseReply(h, 'todavía no') : h.responseBuilder.speak(U(h)('Está bien. Cuando quieras oírlo, dime: quiero oír a mi familia.', 'Está bien. Cuando quiera oírlo, dígame: quiero oír a mi familia.')).reprompt(U(h)('¿En qué te ayudo?', '¿En qué le ayudo?')).getResponse(),
};

const LinkIntent: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' && Alexa.getIntentName(h.requestEnvelope) === 'LinkIntent',
  async handle(h) {
    const raw = Alexa.getSlotValue(h.requestEnvelope, 'code') ?? '';
    const code = raw.replace(/\D/g, '').padStart(6, '0');
    // TODO: limitar intentos fallidos por deviceId (fuerza bruta sobre 6 dígitos).
    const { data: found } = await data.models.AlexaLink.listAlexaLinkByCode(
      { code },
      { filter: { status: { eq: 'PENDING' } } },
    );
    const link = found.find((l) => new Date(l.expiresAt).getTime() > Date.now());
    if (code.length !== 6 || !link) {
      return h.responseBuilder.speak(U(h)('No reconozco ese código. Pídele uno nuevo a tu familia e inténtalo otra vez.', 'No reconozco ese código. Pida uno nuevo a su familia e inténtelo otra vez.')).reprompt(U(h)('¿Cuál es tu código de seis números?', '¿Cuál es su código de seis números?')).getResponse();
    }
    await data.models.AlexaLink.update({
      id: link.id,
      status: 'LINKED',
      deviceId: deviceIdOf(h),
      alexaUserId: userIdOf(h),
    });
    return h.responseBuilder.speak(U(h)('Listo, ya quedé vinculada. Puedes decirme si ya tomaste tu pastilla o si necesitas algo.', 'Listo, ya quedé vinculada. Puede decirme si ya tomó su pastilla o si necesita algo.')).reprompt(U(h)('¿En qué te ayudo?', '¿En qué le ayudo?')).getResponse();
  },
};

const VoiceIntents: Alexa.RequestHandler = {
  canHandle: (h) =>
    Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' &&
    (Alexa.getIntentName(h.requestEnvelope) in INTENT_MAP ||
      ['CatchAllIntent', 'PlayFamilyVoiceIntent', 'AskDoseTakenIntent', 'AskCaregiverIntent', 'HelpAnswerIntent'].includes(Alexa.getIntentName(h.requestEnvelope))),
  async handle(h) {
    const elderId = await linkedElderId(h);
    if (!elderId) return h.responseBuilder.speak(NOT_LINKED).reprompt(NOT_LINKED).getResponse();

    const name = Alexa.getIntentName(h.requestEnvelope);
    const mapped = INTENT_MAP[name];
    const phrase = Alexa.getSlotValue(h.requestEnvelope, 'phrase');
    // Con la pregunta de la pastilla abierta, estas frases son la respuesta (voiceBrain las interpreta).
    if (hasPendingDose(h) && ['CatchAllIntent', 'ConfirmDoseIntent', 'RefuseDoseIntent'].includes(name)) {
      return doseReply(h, name === 'CatchAllIntent' ? (phrase ?? '') : (mapped?.utterance ?? ''));
    }
    if (name === 'AskDoseTakenIntent') {
      // "¿ya me tomé la Diosmina de las 12?": se arma la frase con los slots y voiceBrain contesta con lo anotado hoy.
      const med = Alexa.getSlotValue(h.requestEnvelope, 'med');
      const time = Alexa.getSlotValue(h.requestEnvelope, 'time');
      const at = time && /^\d{2}:\d{2}$/.test(time) ? ` de las ${time}` : '';
      const out = await askBrain({ elderId, channel: 'alexa', locale: 'es-MX', utterance: `¿ya me tomé ${med ? `la ${med}` : 'mis pastillas'}${at}?`, intentHint: 'ASK_DOSE_TAKEN' });
      return h.responseBuilder.speak(out.replyText).reprompt('¿Algo más?').getResponse();
    }
    if (name === 'AskCaregiverIntent') {
      // "¿mañana viene Rosa?": Alexa da la fecha (AMAZON.DATE, "2026-12-13") y el nombre; voiceBrain contesta.
      const day = Alexa.getSlotValue(h.requestEnvelope, 'day');
      const person = Alexa.getSlotValue(h.requestEnvelope, 'person');
      const out = await askBrain({ elderId, channel: 'alexa', locale: 'es-MX', utterance: `¿${day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : 'hoy'} viene ${person ?? 'la cuidadora'}?`, intentHint: 'ASK_CAREGIVER' });
      return h.responseBuilder.speak(out.replyText).reprompt('¿Algo más?').getResponse();
    }
    if (name === 'HelpAnswerIntent') {
      // "Mi pomada" sin que se le haya preguntado: se le pregunta qué necesita (no se crea un aviso por una frase suelta).
      h.attributesManager.setSessionAttributes({ pendingHelp: true });
      return h.responseBuilder.speak(helpQuestion(addressOfRequest(h))).reprompt(helpQuestion(addressOfRequest(h))).getResponse();
    }
    const who = Alexa.getSlotValue(h.requestEnvelope, 'who');
    const isVoice = name === 'PlayFamilyVoiceIntent';
    const out = await askBrain({
      elderId,
      channel: 'alexa',
      locale: 'es-MX',
      utterance: isVoice ? (who ? `pon a ${who}` : 'quiero oír a mi familia') : (mapped?.utterance ?? phrase ?? ''),
      intentHint: isVoice ? 'PLAY_FAMILY_VOICE' : mapped?.intent,
    });
    if (out.actions.some((a) => a.type === 'HELP_ASK')) {
      // "Necesito ayuda": se espera su respuesta; si no contesta, SessionEnded lo trata como urgente.
      h.attributesManager.setSessionAttributes({ pendingHelp: true });
      return h.responseBuilder.speak(out.replyText).reprompt(helpQuestion(addressOfRequest(h))).getResponse();
    }
    return withAudio(h, out.replyText, out);
  },
};

/** Estado de reproducción que Alexa incluye en cada solicitud (context.AudioPlayer). */
const playerOf = (h: Alexa.HandlerInput) => h.requestEnvelope.context.AudioPlayer;

/** Pausar: detiene el audio; Alexa guarda token y offset y los reenvía en la siguiente solicitud. */
const Pause: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' && Alexa.getIntentName(h.requestEnvelope) === 'AMAZON.PauseIntent',
  handle: (h) => h.responseBuilder.addAudioPlayerStopDirective().withShouldEndSession(true).getResponse(),
};

/** Reanudar: vuelve a pedir la URL (caduca) al cerebro con el token y offset guardados. */
const Resume: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' && Alexa.getIntentName(h.requestEnvelope) === 'AMAZON.ResumeIntent',
  async handle(h) {
    const p = playerOf(h);
    const elderId = await linkedElderId(h);
    if (!p?.token || !elderId) return h.responseBuilder.speak(U(h)('No tengo nada en pausa. Puedes decir: quiero oír a mi familia.', 'No tengo nada en pausa. Puede decir: quiero oír a mi familia.')).reprompt(U(h)('¿En qué te ayudo?', '¿En qué le ayudo?')).getResponse();
    const [kind, id] = p.token.split(':');
    const out = await askBrain({
      elderId,
      channel: 'alexa',
      locale: 'es-MX',
      utterance: 'continuar',
      intentHint: kind === 'bk' ? 'RESUME_BOOK' : 'PLAY_FAMILY_VOICE',
      targetId: id,
      offsetMs: Math.max(1, p.offsetInMilliseconds ?? 1), // >0 evita contarlo como una nueva escucha
    });
    return withAudio(h, '', out);
  },
};

/** Siguiente: otra voz de la familia, o el siguiente capítulo del libro. */
const Next: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' && Alexa.getIntentName(h.requestEnvelope) === 'AMAZON.NextIntent',
  async handle(h) {
    const p = playerOf(h);
    const elderId = await linkedElderId(h);
    if (!elderId) return h.responseBuilder.speak(NOT_LINKED).getResponse();
    const [kind, id] = (p?.token ?? '').split(':');
    const out = await askBrain(
      kind === 'bk'
        ? { elderId, channel: 'alexa', locale: 'es-MX', utterance: 'siguiente', intentHint: 'RESUME_BOOK', targetId: id, chapterDelta: 1 }
        : { elderId, channel: 'alexa', locale: 'es-MX', utterance: 'otro mensaje', intentHint: 'PLAY_FAMILY_VOICE', excludeId: kind === 'fv' ? id : undefined },
    );
    return withAudio(h, out.replyText, out);
  },
};

/**
 * Eventos AudioPlayer.* : no admiten voz. Guardamos el progreso de libros y registramos la escucha.
 * Token del libro: bk:<progressId>:<capitulo>:<offsetInicialMs>.
 */
type AudioEvent = { token?: string; offsetInMilliseconds?: number };
const AudioEvents: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope).startsWith('AudioPlayer.'),
  async handle(h) {
    const type = Alexa.getRequestType(h.requestEnvelope);
    const req = h.requestEnvelope.request as unknown as AudioEvent & { error?: unknown };
    const [kind, id, chapter, startOffset] = (req.token ?? '').split(':');

    if (type === 'AudioPlayer.PlaybackFailed') console.error('AudioPlayer.PlaybackFailed', JSON.stringify(req.error));

    if (kind === 'bk' && id && (type === 'AudioPlayer.PlaybackStopped' || type === 'AudioPlayer.PlaybackFinished')) {
      const { data: p } = await data.models.BookProgress.get({ id });
      if (p) {
        const finished = type === 'AudioPlayer.PlaybackFinished';
        const offset = finished ? 0 : (req.offsetInMilliseconds ?? 0);
        const idx = Number(chapter) + (finished ? 1 : 0);
        const total = (p.chapterUrls ?? []).length;
        await data.models.BookProgress.update({ id, chapterIndex: idx, offsetMs: offset, completed: idx >= total });
        // Duración escuchada en esta reproducción. Al terminar el capítulo Alexa no envía offset: se usa 0 (TODO: playtime del capítulo).
        const listened = Math.max(0, (req.offsetInMilliseconds ?? 0) - Number(startOffset || 0));
        if (listened > 0) {
          await data.models.ListeningSession.create({
            careCircleId: p.careCircleId,
            elderId: p.elderId,
            sourceType: 'BOOK',
            itemId: id,
            title: p.title,
            startedAt: new Date(Date.now() - listened).toISOString(),
            durationSec: Math.round(listened / 1000),
            familyMembers: p.familyMembers,
            caregiverMembers: p.caregiverMembers,
          });
        }
      }
    }
    // TODO: en AudioPlayer.PlaybackNearlyFinished de un libro, encolar el siguiente capítulo (ENQUEUE con expectedPreviousToken).
    return h.responseBuilder.getResponse();
  },
};

/** La familia (o ella) aceptó o cambió el permiso de recordatorios: se crean o se borran de una vez. */
const PermissionEvents: Alexa.RequestHandler = {
  canHandle: (h) => ['AlexaSkillEvent.SkillPermissionAccepted', 'AlexaSkillEvent.SkillPermissionChanged'].includes(Alexa.getRequestType(h.requestEnvelope)),
  async handle(h) {
    const userId = userIdOf(h);
    // TODO(escala): índice por alexaUserId; hoy se filtra la tabla de vínculos (pocos registros).
    const { data: links } = await data.models.AlexaLink.list({ filter: { alexaUserId: { eq: userId }, status: { eq: 'LINKED' } } });
    for (const link of links) if (link.remindersEnabled) await syncReminders(h, link);
    return h.responseBuilder.getResponse();
  },
};

const Help: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' && Alexa.getIntentName(h.requestEnvelope) === 'AMAZON.HelpIntent',
  handle: (h) =>
    h.responseBuilder
      .speak(U(h)('Puedes decir: ya tomé mi pastilla, ya comí, quiero oír a mi familia, qué hay de nuevo, mañana viene la cuidadora, qué libro me recomendaron, o necesito ayuda.', 'Puede decir: ya tomé mi pastilla, ya comí, quiero oír a mi familia, qué hay de nuevo, mañana viene la cuidadora, qué libro me recomendaron, o necesito ayuda.'))
      .reprompt(U(h)('¿En qué te ayudo?', '¿En qué le ayudo?'))
      .getResponse(),
};

const Stop: Alexa.RequestHandler = {
  canHandle: (h) =>
    Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' &&
    ['AMAZON.StopIntent', 'AMAZON.CancelIntent'].includes(Alexa.getIntentName(h.requestEnvelope)),
  handle: (h) => h.responseBuilder.speak(U(h)('Hasta luego. Aquí estoy cuando me necesites.', 'Hasta luego. Aquí estoy cuando me necesite.')).addAudioPlayerStopDirective().withShouldEndSession(true).getResponse(),
};

const Fallback: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' && Alexa.getIntentName(h.requestEnvelope) === 'AMAZON.FallbackIntent',
  handle: (h) =>
    h.responseBuilder
      .speak(U(h)('Perdón, no te entendí bien. Puedes decir: ya tomé mi pastilla, o necesito ayuda.', 'Perdón, no le entendí bien. Puede decir: ya tomé mi pastilla, o necesito ayuda.'))
      .reprompt(U(h)('¿En qué te ayudo?', '¿En qué le ayudo?'))
      .getResponse(),
};

const SessionEnded: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'SessionEndedRequest',
  async handle(h) {
    // Se cerró la sesión sin contestar "¿Qué necesitas?": se avisa como urgente (ante la duda, avisar de más).
    if (hasPendingHelp(h)) {
      const elderId = await linkedElderId(h);
      if (elderId) await askBrain({ elderId, channel: 'alexa', locale: 'es-MX', utterance: 'sin respuesta', helpPending: true }).catch((e) => console.error('ayuda sin respuesta', e));
    }
    return h.responseBuilder.getResponse();
  },
};

const ErrorHandler: Alexa.ErrorHandler = {
  canHandle: () => true,
  handle(h, error) {
    console.error('alexa-handler error', error.message);
    // Los eventos AudioPlayer.* y AlexaSkillEvent.* no admiten voz.
    if (/^(AudioPlayer|AlexaSkillEvent)\./.test(Alexa.getRequestType(h.requestEnvelope))) return h.responseBuilder.getResponse();
    return h.responseBuilder.speak(U(h)('Perdón, tuve un problema. Inténtalo de nuevo en un momento.', 'Perdón, tuve un problema. Inténtelo de nuevo en un momento.')).getResponse();
  },
};

const skill = Alexa.SkillBuilders.custom()
  .addRequestHandlers(HelpPending, Launch, Yes, No, LinkIntent, VoiceIntents, Pause, Resume, Next, AudioEvents, PermissionEvents, Help, Stop, Fallback, SessionEnded)
  .addRequestInterceptors(AddressInterceptor)
  .addErrorHandlers(ErrorHandler)
  .withApiClient(new Alexa.DefaultApiClient()) // Reminders API
  .create();

// Alexa invoca la Lambda directamente (event source "alexa-appkit.amazon.com" con el skill ID
// como eventSourceToken, ver backend.ts), por lo que AWS ya autentica al invocador.
// Aun así se verifica el applicationId del evento: falla cerrado si no hay skill ID configurado.
// TODO: si algún día se expone por HTTPS, verificar firma y timestamp (ask-sdk-express-adapter).
export const handler = async (event: RequestEnvelope): Promise<ResponseEnvelope> => {
  const appId = event.context?.System?.application?.applicationId ?? event.session?.application?.applicationId;
  if (!SKILL_ID || appId !== SKILL_ID) {
    console.error('Skill ID no coincide o no configurado');
    throw new Error('Invalid skill ID');
  }
  return skill.invoke(event);
};
