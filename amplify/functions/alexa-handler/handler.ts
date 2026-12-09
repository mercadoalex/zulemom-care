import * as Alexa from 'ask-sdk-core';
import type { RequestEnvelope, ResponseEnvelope } from 'ask-sdk-model';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/alexa-handler';
import type { Schema } from '../../data/resource';
import type { Intent, VoiceBrainInput, VoiceBrainOutput } from '../voice-brain/types';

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
};

const Launch: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'LaunchRequest',
  async handle(h) {
    const elderId = await linkedElderId(h);
    const text = elderId
      ? 'Hola, aquí estoy. Puede decirme si ya tomó su pastilla, si comió, o si necesita ayuda.'
      : NOT_LINKED;
    return h.responseBuilder.speak(text).reprompt(text).getResponse();
  },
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
    (Alexa.getIntentName(h.requestEnvelope) in INTENT_MAP || Alexa.getIntentName(h.requestEnvelope) === 'CatchAllIntent'),
  async handle(h) {
    const elderId = await linkedElderId(h);
    if (!elderId) return h.responseBuilder.speak(NOT_LINKED).reprompt(NOT_LINKED).getResponse();

    const name = Alexa.getIntentName(h.requestEnvelope);
    const mapped = INTENT_MAP[name];
    const phrase = Alexa.getSlotValue(h.requestEnvelope, 'phrase');
    const out = await askBrain({
      elderId,
      channel: 'alexa',
      locale: 'es-MX',
      utterance: mapped?.utterance ?? phrase ?? '',
      intentHint: mapped?.intent,
    });
    return h.responseBuilder.speak(out.replyText).reprompt('¿Algo más?').getResponse();
  },
};

const Help: Alexa.RequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' && Alexa.getIntentName(h.requestEnvelope) === 'AMAZON.HelpIntent',
  handle: (h) =>
    h.responseBuilder
      .speak('Puede decir: ya tomé mi pastilla, ya comí, ya tomé agua, qué me toca, o necesito ayuda.')
      .reprompt('¿En qué le ayudo?')
      .getResponse(),
};

const Stop: Alexa.RequestHandler = {
  canHandle: (h) =>
    Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' &&
    ['AMAZON.StopIntent', 'AMAZON.CancelIntent'].includes(Alexa.getIntentName(h.requestEnvelope)),
  handle: (h) => h.responseBuilder.speak('Hasta luego. Aquí estoy cuando me necesite.').withShouldEndSession(true).getResponse(),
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
    return h.responseBuilder.speak('Perdón, tuve un problema. Inténtelo de nuevo en un momento.').getResponse();
  },
};

const skill = Alexa.SkillBuilders.custom()
  .addRequestHandlers(Launch, LinkIntent, VoiceIntents, Help, Stop, Fallback, SessionEnded)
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
