import type { AckView } from '../../amplify/functions/help-ack/logic';

export type { AckView };
type AckFn = (token: string, confirm: boolean) => Promise<AckView>;

// La URL de la Function URL "Ya voy" sale de amplify_outputs.json (custom.helpAckUrl, ver backend.ts).
const found = import.meta.glob('../../amplify_outputs.json', { eager: true, import: 'default' });
const outputs = Object.values(found)[0] as { custom?: { helpAckUrl?: string } } | undefined;

let override: AckFn | undefined;
/** Demo mode only: contestar en memoria, sin AWS. */
export const setAckOverride = (fn: AckFn) => {
  override = fn;
};

/** "Ya voy": `confirm` = false solo consulta; true anota quién va. Sin sesión: el enlace del SMS es la credencial. */
export async function ackHelpCall(token: string, confirm: boolean): Promise<AckView> {
  if (override) return override(token, confirm);
  const base = outputs?.custom?.helpAckUrl;
  if (!base) throw new Error('La app todavía no tiene configurado el enlace "Ya voy".');
  const res = confirm
    ? await fetch(base, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) })
    : await fetch(`${base.replace(/\/$/, '')}/?t=${encodeURIComponent(token)}`);
  const body = (await res.json()) as AckView & { error?: string };
  if (!res.ok || body.error) throw new Error(body.error ?? 'No se pudo');
  return body;
}
