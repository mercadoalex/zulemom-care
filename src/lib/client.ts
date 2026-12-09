import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../amplify/data/resource';

/** Cliente tipado de Data. Usar solo si backendConfigured es true. */
export const getClient = () => generateClient<Schema>();
