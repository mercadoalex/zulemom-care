import { defineFunction } from '@aws-amplify/backend';

/**
 * Reporte diario por correo. Se ejecuta todos los días a las 20:00 America/Mexico_City.
 *
 * NO usa la opción `schedule` de defineFunction: crea un schedule de EventBridge Scheduler con la zona fija en UTC
 * (no acepta otra), y 20:00 de CDMX cambiaría de hora UTC si México volviera al horario de verano. Aquí el schedule se
 * declara en amplify/backend.ts (CfnSchedule) con scheduleExpressionTimezone: 'America/Mexico_City'.
 * Ver docs/NOTIFICATIONS.md.
 */
export const dailyReport = defineFunction({
  name: 'daily-report',
  entry: './handler.ts',
  timeoutSeconds: 300,
  memoryMB: 512,
  runtime: 22,
  // Se agrupa con Data para evitar dependencias circulares (Data <-> función).
  resourceGroupName: 'data',
});
