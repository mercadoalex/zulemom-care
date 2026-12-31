export type Channel = 'web' | 'alexa';

export type Intent =
  | 'CONFIRM_DOSE'
  | 'REFUSE_DOSE'
  | 'LOG_MEAL'
  | 'LOG_WATER'
  | 'LOG_MOOD'
  | 'REPORT_SYMPTOM'
  | 'ASK_STATUS'
  | 'ASK_DOSE_TAKEN'
  | 'CALL_FAMILY'
  | 'NEED_CHANGE'
  | 'PLAY_FAMILY_VOICE'
  | 'ASK_BOOK_SUGGESTION'
  | 'RATE_BOOK'
  | 'RESUME_BOOK'
  | 'PLAY_AUDIOBOOK'
  | 'PAUSE_AUDIOBOOK'
  | 'BORED_SUGGEST'
  | 'ASK_TV_SCHEDULE'
  | 'ASK_NEWS'
  | 'ASK_CAREGIVER'
  | 'HELP_REPLY'
  | 'NEWS_TODAY'
  | 'ANSWER_CALL'
  | 'DECLINE_CALL'
  | 'HANG_UP'
  | 'DOSE_REPLY'
  | 'SMALL_TALK';

export const INTENTS: readonly Intent[] = [
  'CONFIRM_DOSE',
  'REFUSE_DOSE',
  'LOG_MEAL',
  'LOG_WATER',
  'LOG_MOOD',
  'REPORT_SYMPTOM',
  'ASK_STATUS',
  'ASK_DOSE_TAKEN',
  'CALL_FAMILY',
  'NEED_CHANGE',
  'PLAY_FAMILY_VOICE',
  'ASK_BOOK_SUGGESTION',
  'RATE_BOOK',
  'RESUME_BOOK',
  'PLAY_AUDIOBOOK',
  'PAUSE_AUDIOBOOK',
  'BORED_SUGGEST',
  'ASK_TV_SCHEDULE',
  'ASK_NEWS',
  'ASK_CAREGIVER',
  'HELP_REPLY',
  'NEWS_TODAY',
  'ANSWER_CALL',
  'DECLINE_CALL',
  'HANG_UP',
  'DOSE_REPLY',
  'SMALL_TALK',
];

export type VoiceBrainInput = {
  elderId: string;
  utterance: string;
  channel: Channel;
  locale: string; // "es-MX"
  /** Opcional: Alexa ya resuelve la intención; evita clasificar de nuevo. */
  intentHint?: Intent;
  /** Contexto de telefonía: habilita ANSWER_CALL / DECLINE_CALL (incoming_call) y HANG_UP (in_call). */
  context?: 'incoming_call' | 'in_call';
  /** Solo invocación directa (Alexa): reproducir un elemento concreto (FamilyVoice.id o BookProgress.id). */
  targetId?: string;
  /** Solo Alexa: continuar desde este punto (pausa/reanudar). */
  offsetMs?: number;
  /** Solo Alexa: "siguiente" entre voces; no repetir esta. */
  excludeId?: string;
  /** Solo Alexa: +1 siguiente capítulo, -1 anterior. */
  chapterDelta?: number;
  /** Respuesta a la pregunta de confirmación: las dosis por las que se preguntó (misma hora). */
  doseIds?: string[];
  /** Veces seguidas que no se entendió la respuesta (la primera vez, 0). */
  unclearCount?: number;
  /** Respuesta a "¿qué necesitas?" (después de "necesito ayuda"). */
  helpPending?: boolean;
};

export type VoiceAction = {
  type: 'DOSE_RECORDED' | 'CARELOG_CREATED' | 'BEDCARE_CREATED' | 'ALERT_CREATED' | 'PLAY_AUDIO' | 'BOOK_RATED' | 'CALL_ANSWER' | 'CALL_DECLINE' | 'CALL_HANGUP' | 'DOSE_SNOOZED' | 'DOSE_REASK' | 'DOSE_CLOSED' | 'NEWS_TOLD' | 'HELP_ASK' | 'ALEXA_COMMAND';
  id?: string;
  detail?: string;
  /** PLAY_AUDIO: URL HTTPS del MP3. */
  url?: string;
  title?: string;
  /** PLAY_AUDIO: token opaco para AudioPlayer: "fv:<voiceId>" o "bk:<progressId>:<capitulo>:<offsetInicial>". */
  token?: string;
  offsetMs?: number;
};

export type VoiceBrainOutput = {
  replyText: string;
  actions: VoiceAction[];
  intent: Intent;
};
