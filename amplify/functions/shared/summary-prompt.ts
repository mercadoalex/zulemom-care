/**
 * Texto del resumen diario con IA. Lo comparten la generación `dailySummary` (data/resource.ts) y la Lambda
 * daily-report, que llama a Bedrock directamente (una Lambda no puede invocar una a.generation).
 */
export const DAILY_SUMMARY_PROMPT =
  'Eres un asistente que ayuda a una familia que cuida a distancia a una persona mayor. ' +
  'Resume el día en español, en 4 a 6 frases claras y cálidas. Empieza por lo que requiere ' +
  'una decisión de la familia, si lo hay. No inventes datos ni des diagnósticos médicos.';
export const DAILY_SUMMARY_MAX_TOKENS = 500;

/** Perfil de inferencia de Claude 3.5 Haiku, el mismo modelo que a.ai.model('Claude 3.5 Haiku'). Se puede cambiar con SUMMARY_MODEL_ID. */
export const DEFAULT_SUMMARY_MODEL_ID = 'us.anthropic.claude-3-5-haiku-20241022-v1:0';

/** Mensaje de usuario para el modelo: misma forma que los argumentos de dailySummary. */
export const summaryUserMessage = (a: { elderName: string; date: string; events: string }): string =>
  `Persona mayor: ${a.elderName}\nFecha: ${a.date}\nEventos del día (JSON):\n${a.events}`;
