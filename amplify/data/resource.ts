import { type ClientSchema, a, defineData } from '@aws-amplify/backend';
import { checkDoses } from '../functions/check-doses/resource';
import { parsePrescription } from '../functions/parse-prescription/resource';
import { voiceBrain } from '../functions/voice-brain/resource';
import { speak } from '../functions/speak/resource';
import { alexaHandler } from '../functions/alexa-handler/resource';

/**
 * Modelo de autorización (detalle en docs/ARCHITECTURE.md):
 *
 * Cada registro lleva dos listas de miembros del CareCircle:
 *   - familyMembers:    acceso completo (FAMILY).
 *   - caregiverMembers: acceso limitado (CAREGIVER).
 * Los valores son identidades de Cognito en formato "sub::username".
 * Las listas se copian del CareCircle al crear cada registro hijo.
 *
 * Los grupos de Cognito FAMILY / CAREGIVER son el rol global y se usan en la UI
 * y en las operaciones sin registro (p. ej. parsePrescription). No se usan como regla
 * por modelo porque darían acceso a TODOS los círculos.
 */
const members = {
  familyMembers: a.string().array(),
  caregiverMembers: a.string().array(),
};

const schema = a
  .schema({
    CareCircle: a
      .model({
        name: a.string().required(),
        ...members,
      })
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers'),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    Elder: a
      .model({
        careCircleId: a.id().required(),
        name: a.string().required(),
        birthYear: a.integer(),
        notes: a.string(),
        ...members,
      })
      .secondaryIndexes((i) => [i('careCircleId')])
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers'),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    Medication: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        name: a.string().required(),
        dose: a.string(),
        instructions: a.string(),
        schedule: a.string().array(), // horas "HH:mm"
        active: a.boolean().default(true),
        sourcePrescriptionKey: a.string(),
        ...members,
      })
      .secondaryIndexes((i) => [i('elderId')])
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers'),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    DoseEvent: a
      .model({
        careCircleId: a.id().required(),
        medicationId: a.id().required(),
        elderId: a.id().required(),
        scheduledAt: a.datetime().required(),
        status: a.enum(['TAKEN', 'REFUSED', 'MISSED', 'PENDING']),
        recordedBy: a.string(),
        note: a.string(),
        ...members,
      })
      .secondaryIndexes((i) => [
        i('elderId').sortKeys(['scheduledAt']),
        i('status').sortKeys(['scheduledAt']).queryField('doseEventsByStatus'),
      ])
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers'),
        allow.ownersDefinedIn('caregiverMembers').to(['create', 'read', 'update']),
      ]),

    CareLog: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        type: a.enum(['MEAL', 'WATER', 'MOOD', 'SYMPTOM', 'NOTE']),
        value: a.string(),
        note: a.string(),
        recordedBy: a.string(),
        // createdAt lo genera Amplify automáticamente en todos los modelos.
        ...members,
      })
      .secondaryIndexes((i) => [i('elderId')])
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers'),
        allow.ownersDefinedIn('caregiverMembers').to(['create', 'read']),
      ]),

    Alert: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        severity: a.enum(['INFO', 'DECISION', 'URGENT']),
        reason: a.string().required(),
        resolved: a.boolean().default(false),
        resolvedBy: a.string(),
        ...members,
      })
      .secondaryIndexes((i) => [i('elderId')])
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers'),
        allow.ownersDefinedIn('caregiverMembers').to(['create', 'read']),
      ]),

    DailySummary: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        date: a.date().required(),
        text: a.string().required(),
        ...members,
      })
      .secondaryIndexes((i) => [i('elderId').sortKeys(['date'])])
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers'),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    /**
     * Vinculación de un dispositivo Alexa con un Elder mediante código de 6 dígitos.
     * La familia crea el registro (status PENDING); alexa-handler lo completa (LINKED).
     */
    AlexaLink: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        code: a.string().required(),
        expiresAt: a.datetime().required(),
        status: a.enum(['PENDING', 'LINKED', 'REVOKED']),
        alexaUserId: a.string(),
        deviceId: a.string(),
        ...members,
      })
      .secondaryIndexes((i) => [i('code'), i('deviceId'), i('elderId')])
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers'),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    // ---- Operaciones personalizadas -------------------------------------

    /** Lee una receta (clave S3) con Bedrock Nova y devuelve los medicamentos sugeridos. */
    parsePrescription: a
      .mutation()
      .arguments({ key: a.string().required() })
      .returns(a.json())
      .handler(a.handler.function(parsePrescription))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Cerebro de voz compartido (Modo Zulemom). Alexa lo invoca directamente. */
    voiceBrain: a
      .mutation()
      .arguments({
        elderId: a.id().required(),
        utterance: a.string().required(),
        channel: a.string().required(), // "web" | "alexa"
        locale: a.string().required(), // "es-MX"
      })
      .returns(a.ref('VoiceBrainResult'))
      .handler(a.handler.function(voiceBrain))
      .authorization((allow) => [allow.group('CAREGIVER'), allow.group('FAMILY')]),

    VoiceAction: a.customType({
      type: a.string().required(),
      id: a.string(),
      detail: a.string(),
    }),

    VoiceBrainResult: a.customType({
      replyText: a.string().required(),
      intent: a.string().required(),
      actions: a.ref('VoiceAction').array().required(),
    }),

    /** Texto a voz con Amazon Polly. Devuelve MP3 en base64. */
    speak: a
      .query()
      .arguments({ text: a.string().required() })
      .returns(a.string())
      .handler(a.handler.function(speak))
      .authorization((allow) => [allow.group('CAREGIVER'), allow.group('FAMILY')]),

    /**
     * Resumen diario con IA (AI Kit). a.generation() solo admite modelos Claude.
     * TODO: el cliente (o una función programada) arma `events` con DoseEvent y
     * CareLog del día y guarda el texto en DailySummary.
     */
    dailySummary: a
      .generation({
        aiModel: a.ai.model('Claude 3.5 Haiku'),
        systemPrompt:
          'Eres un asistente que ayuda a una familia que cuida a distancia a una persona mayor. ' +
          'Resume el día en español, en 4 a 6 frases claras y cálidas. Empieza por lo que requiere ' +
          'una decisión de la familia, si lo hay. No inventes datos ni des diagnósticos médicos.',
        inferenceConfiguration: { maxTokens: 500, temperature: 0.3 },
      })
      .arguments({
        elderName: a.string().required(),
        date: a.string().required(),
        events: a.string().required(), // JSON con tomas y registros del día
      })
      .returns(a.customType({ summary: a.string().required() }))
      .authorization((allow) => [allow.authenticated()]),
  })
  .authorization((allow) => [
    allow.resource(checkDoses),
    allow.resource(voiceBrain),
    allow.resource(alexaHandler),
  ]); // acceso por IAM a toda la API; voiceBrain verifica pertenencia a mano

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'userPool',
  },
});
