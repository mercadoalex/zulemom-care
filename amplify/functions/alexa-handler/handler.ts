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

const NOT_LINKED =
  'Primero hay que vincularme con una persona. Pida a su familia el código de seis números y diga: mi código es, y los números.';

/** Intents con frase canónica -> intención de voiceBrain. */
const INTENT_MAP: Record<string, { intent: Intent; utterance: string }> = {
  ConfirmDoseIntent: { intent: 'CONFIRM_DOSE', utterance: 'ya tomé mi pastilla' },
  RefuseDoseIntent: { intent: 'REFUSE_DOSE', utterance: 'no quiero tomar la pastilla' },
  LogMealIntent: { intent: 'LOG_MEAL', utterance: 'ya comí' },
  LogWaterIntent: { intent: 'LOG_WATER', utterance: 'ya tomé agua' },
  ReportSymptomIntent: { intent: 'REPORT_SYMPTOM', utterance: 'me siento mal' },
  AskStatusIntent: { intent: 'ASK_STATUS', utterance: '¿cómo voy hoy?' },
  CallFamilyIntent: { intent: 'CALL_FAMILY', utterance: 'necesito ayuda' },
  AskBookSuggestionIntent: { intent: 'ASK_BOOK_SUGGESTION', utterance: '¿qué libro me recomendaron?' },
  RateBookLikedIntent: { intent: 'RATE_BOOK', utterance: 'me gustó' },
  RateBookDislikedIntent: { intent: 'RATE_BOOK', utterance: 'no me gustó' },
  ResumeBookIntent: { intent: 'RESUME_BOOK', utterance: 'sigue con mi libro' },
  BoredIntent: { intent: 'BORED_SUGGEST', utterance: 'estoy aburrida' },
  AskTvScheduleIntent: { intent: 'ASK_TV_SCHEDULE', utterance: '¿qué hay hoy en la tele?' },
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
 * 1. Es hora de una medicina (dosis PENDING en la ventana actual).
 * 2. Voz nueva de la familia.
 * 3. Programa de tele en los próximos 15 minutos.
 * 4. Libro sugerido.
 * 5. Saludo normal.
 */
const Launch: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'LaunchRequest',
  async handle(h) {
    const elderId = await linkedElderId(h);
    if (!elderId) return h.responseBuilder.speak(NOT_LINKED).reprompt(NOT_LINKED).getResponse();

    // 1. Medicina.
    const now = Date.now();
    const { data: doses } = await data.models.DoseEvent.listDoseEventByElderIdAndScheduledAt(
      { elderId, scheduledAt: { between: [new Date(now - 30 * 60_000).toISOString(), new Date(now + 5 * 60_000).toISOString()] } },
      { filter: { status: { eq: 'PENDING' } } },
    );
    const due = doses.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))[0];
    if (due) {
      const med = (await data.models.Medication.get({ id: due.medicationId })).data;
      const text = `Es hora de tu pastilla${med ? `, ${med.name}` : ''}. Cuando la tomes, dime: ya la tomé.`;
      return h.responseBuilder.speak(text).reprompt(text).getResponse();
    }

    // 2. Voz nueva de la familia (espera un sí o un no, la sesión sigue abierta).
    const voice = await newestUnheardVoice(elderId);
    if (voice) {
      h.attributesManager.setSessionAttributes({ pendingVoiceId: voice.id });
      const text = `${voice.recordedByName} te mandó un mensaje. ¿Quieres oírlo?`;
      return h.responseBuilder.speak(text).reprompt(text).getResponse();
    }

    // 3. Programa de tele pronto. Se cierra la sesión para que "Alexa, quiero ver..." lo atienda la rutina.
    const { data: routines } = await data.models.TvRoutine.listTvRoutineByElderId({ elderId });
    const soon = upcoming(routines.filter((r) => r.active !== false), new Date(), 15, 0)[0];
    if (soon) {
      const text = `${startingText(soon.category)}. Puedes decir: ${alexaPhrase(soon.phrase)}`;
      return h.responseBuilder.speak(text).withShouldEndSession(true).getResponse();
    }

    // 4. Libro sugerido.
    const brain = await askBrain({ elderId, channel: 'alexa', locale: 'es-MX', utterance: '¿qué libro me recomendaron?', intentHint: 'ASK_BOOK_SUGGESTION' });
    if (brain.replyText.includes('te recomendó')) {
      return h.responseBuilder.speak(brain.replyText).withShouldEndSession(true).getResponse();
    }

    // 5. Saludo.
    const text = 'Hola, aquí estoy. Puedes decirme si ya tomaste tu pastilla, si comiste, o si quieres oír a tu familia.';
    return h.responseBuilder.speak(text).reprompt('¿En qué te ayudo?').getResponse();
  },
};

/** "Sí" a "¿quieres oírlo?" reproduce la voz pendiente. */
const Yes: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' && Alexa.getIntentName(h.requestEnvelope) === 'AMAZON.YesIntent',
  async handle(h) {
    const { pendingVoiceId } = h.attributesManager.getSessionAttributes() as { pendingVoiceId?: string };
    const elderId = await linkedElderId(h);
    if (!pendingVoiceId || !elderId) return h.responseBuilder.speak('¿En qué le ayudo?').reprompt('¿En qué le ayudo?').getResponse();
    const out = await askBrain({ elderId, channel: 'alexa', locale: 'es-MX', utterance: 'quiero oír mi mensaje', intentHint: 'PLAY_FAMILY_VOICE', targetId: pendingVoiceId });
    return withAudio(h, out.replyText, out);
  },
};

const No: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' && Alexa.getIntentName(h.requestEnvelope) === 'AMAZON.NoIntent',
  handle: (h) => h.responseBuilder.speak('Está bien. Cuando quiera oírlo, dígame: quiero oír a mi familia.').reprompt('¿En qué le ayudo?').getResponse(),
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
      return h.responseBuilder.speak('No reconozco ese código. Pida uno nuevo a su familia e inténtelo otra vez.').reprompt('¿Cuál es su código de seis números?').getResponse();
    }
    await data.models.AlexaLink.update({
      id: link.id,
      status: 'LINKED',
      deviceId: deviceIdOf(h),
      alexaUserId: userIdOf(h),
    });
    return h.responseBuilder.speak('Listo, ya quedé vinculada. Puede decirme si ya tomó su pastilla o si necesita algo.').reprompt('¿En qué le ayudo?').getResponse();
  },
};

const VoiceIntents: Alexa.RequestHandler = {
  canHandle: (h) =>
    Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' &&
    (Alexa.getIntentName(h.requestEnvelope) in INTENT_MAP ||
      ['CatchAllIntent', 'PlayFamilyVoiceIntent'].includes(Alexa.getIntentName(h.requestEnvelope))),
  async handle(h) {
    const elderId = await linkedElderId(h);
    if (!elderId) return h.responseBuilder.speak(NOT_LINKED).reprompt(NOT_LINKED).getResponse();

    const name = Alexa.getIntentName(h.requestEnvelope);
    const mapped = INTENT_MAP[name];
    const phrase = Alexa.getSlotValue(h.requestEnvelope, 'phrase');
    const who = Alexa.getSlotValue(h.requestEnvelope, 'who');
    const isVoice = name === 'PlayFamilyVoiceIntent';
    const out = await askBrain({
      elderId,
      channel: 'alexa',
      locale: 'es-MX',
      utterance: isVoice ? (who ? `pon a ${who}` : 'quiero oír a mi familia') : (mapped?.utterance ?? phrase ?? ''),
      intentHint: isVoice ? 'PLAY_FAMILY_VOICE' : mapped?.intent,
    });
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
    if (!p?.token || !elderId) return h.responseBuilder.speak('No tengo nada en pausa. Puede decir: quiero oír a mi familia.').reprompt('¿En qué le ayudo?').getResponse();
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

const Help: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' && Alexa.getIntentName(h.requestEnvelope) === 'AMAZON.HelpIntent',
  handle: (h) =>
    h.responseBuilder
      .speak('Puede decir: ya tomé mi pastilla, ya comí, quiero oír a mi familia, qué libro me recomendaron, o necesito ayuda.')
      .reprompt('¿En qué le ayudo?')
      .getResponse(),
};

const Stop: Alexa.RequestHandler = {
  canHandle: (h) =>
    Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' &&
    ['AMAZON.StopIntent', 'AMAZON.CancelIntent'].includes(Alexa.getIntentName(h.requestEnvelope)),
  handle: (h) => h.responseBuilder.speak('Hasta luego. Aquí estoy cuando me necesite.').addAudioPlayerStopDirective().withShouldEndSession(true).getResponse(),
};

const Fallback: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' && Alexa.getIntentName(h.requestEnvelope) === 'AMAZON.FallbackIntent',
  handle: (h) =>
    h.responseBuilder
      .speak('Perdón, no le entendí bien. Puede decir: ya tomé mi pastilla, o necesito ayuda.')
      .reprompt('¿En qué le ayudo?')
      .getResponse(),
};

const SessionEnded: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'SessionEndedRequest',
  handle: (h) => h.responseBuilder.getResponse(),
};

const ErrorHandler: Alexa.ErrorHandler = {
  canHandle: () => true,
  handle(h, error) {
    console.error('alexa-handler error', error.message);
    // Los eventos AudioPlayer.* no admiten voz.
    if (Alexa.getRequestType(h.requestEnvelope).startsWith('AudioPlayer.')) return h.responseBuilder.getResponse();
    return h.responseBuilder.speak('Perdón, tuve un problema. Inténtelo de nuevo en un momento.').getResponse();
  },
};

const skill = Alexa.SkillBuilders.custom()
  .addRequestHandlers(Launch, Yes, No, LinkIntent, VoiceIntents, Pause, Resume, Next, AudioEvents, Help, Stop, Fallback, SessionEnded)
  .addErrorHandlers(ErrorHandler)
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
