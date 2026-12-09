import { loadSipSettings, phoneMock } from './config';
import { MockPhoneClient } from './mockClient';
import { SipPhoneClient } from './sipClient';
import type { PhoneClient } from './types';

export * from './config';
export * from './types';

/** Devuelve el cliente de teléfono, o null si falta configurar esta tableta. */
export function createPhoneClient(): PhoneClient | null {
  if (phoneMock) return new MockPhoneClient();
  const settings = loadSipSettings();
  return settings ? new SipPhoneClient(settings) : null;
}
