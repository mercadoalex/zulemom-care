import { Amplify } from 'aws-amplify';

// amplify_outputs.json lo generan `npx ampx sandbox` y `ampx pipeline-deploy`; no se versiona.
// import.meta.glob permite compilar (npm run build) aunque todavía no exista.
const found = import.meta.glob('../../amplify_outputs.json', { eager: true, import: 'default' });
const outputs = Object.values(found)[0] as Record<string, unknown> | undefined;

export const backendConfigured = outputs !== undefined;

// Demo mode never talks to a backend, even if amplify_outputs.json exists.
if (outputs && !__DEMO__) {
  Amplify.configure(outputs);
}
