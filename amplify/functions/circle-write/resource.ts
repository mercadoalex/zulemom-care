import { defineFunction } from '@aws-amplify/backend';

/**
 * saveElder, saveMedication, saveMember, transferAdmin y renameMe: las escrituras de los datos de la persona y del equipo de cuidado, con la
 * comprobación de quién llama (administrador del círculo). Ver docs/ARCHITECTURE.md, "Administrador".
 */
export const circleWrite = defineFunction({
  // Log group dentro de la pila (se borra con ella, sin huérfanos) y con vencimiento: ver docs/ARCHITECTURE.md.
  logging: { retention: '1 month' },
  name: 'circle-write',
  entry: './handler.ts',
  timeoutSeconds: 15,
  runtime: 22,
  resourceGroupName: 'data',
});
