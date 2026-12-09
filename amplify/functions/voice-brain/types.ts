export type Channel = 'web' | 'alexa';

export type Intent =
  | 'CONFIRM_DOSE'
  | 'REFUSE_DOSE'
  | 'LOG_MEAL'
  | 'LOG_WATER'
  | 'REPORT_SYMPTOM'
  | 'ASK_STATUS'
  | 'CALL_FAMILY'
  | 'SMALL_TALK';

export const INTENTS: readonly Intent[] = [
  'CONFIRM_DOSE',
  'REFUSE_DOSE',
  'LOG_MEAL',
  'LOG_WATER',
  'REPORT_SYMPTOM',
  'ASK_STATUS',
  'CALL_FAMILY',
  'SMALL_TALK',
];

export type VoiceBrainInput = {
  elderId: string;
  utterance: string;
  channel: Channel;
  locale: string; // "es-MX"
  /** Opcional: Alexa ya resuelve la intención; evita clasificar de nuevo. */
  intentHint?: Intent;
};

export type VoiceAction = {
  type: 'DOSE_RECORDED' | 'CARELOG_CREATED' | 'ALERT_CREATED';
  id?: string;
  detail?: string;
};

export type VoiceBrainOutput = {
  replyText: string;
  actions: VoiceAction[];
  intent: Intent;
};
