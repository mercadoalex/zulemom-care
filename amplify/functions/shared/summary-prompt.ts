/**
 * Texto del resumen diario con IA. Lo comparten la generación `dailySummary` (data/resource.ts, Claude Haiku 4.5) y la
 * Lambda daily-report, que llama a Bedrock directamente con Nova Lite (una Lambda no puede invocar una a.generation).
 */
export const DAILY_SUMMARY_PROMPT =
  'Eres un asistente que ayuda a una familia que cuida a distancia a una persona mayor. ' +
  'Resume el día en español, en 4 a 6 frases claras y cálidas. Empieza por lo que requiere ' +
  'una decisión de la familia, si lo hay. No inventes datos ni des diagnósticos médicos.';
export const DAILY_SUMMARY_MAX_TOKENS = 500;

/**
 * Modelo del correo diario (Lambda daily-report): perfil de inferencia de Nova Lite en EE. UU. Activo, sin formulario de uso
 * y el más barato; Claude 3.5 Haiku ya no está vigente en Bedrock. Se puede cambiar con SUMMARY_MODEL_ID (y su permiso en backend.ts).
 */
export const DEFAULT_SUMMARY_MODEL_ID = 'us.amazon.nova-lite-v1:0';

/** Mensaje de usuario para el modelo: misma forma que los argumentos de dailySummary. */
export const summaryUserMessage = (a: { elderName: string; date: string; events: string }): string =>
  `Persona mayor: ${a.elderName}\nFecha: ${a.date}\nEventos del día (JSON):\n${a.events}`;
