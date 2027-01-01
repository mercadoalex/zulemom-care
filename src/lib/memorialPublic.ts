import type { MemorialView } from '../../amplify/functions/media-url/memorial';

export type { MemorialView };
type Candle = { candleCount: number; already: boolean };
export type CandleSignInput = { name?: string; place?: string };
type Impl = { view: (token: string) => Promise<MemorialView>; candle: (token: string, visitor: string, sign: CandleSignInput) => Promise<Candle> };

// La URL de la Function URL pública sale de amplify_outputs.json (custom.memorialPublicUrl, ver backend.ts).
const found = import.meta.glob('../../amplify_outputs.json', { eager: true, import: 'default' });
const outputs = Object.values(found)[0] as { custom?: { memorialPublicUrl?: string } } | undefined;

let override: Impl | undefined;
/** Modo demo: se contesta en memoria, sin AWS. */
export const setMemorialPublicOverride = (impl: Impl) => {
  override = impl;
};

const base = () => {
  const b = outputs?.custom?.memorialPublicUrl;
  if (!b) throw new Error('La app todavía no tiene configurado el enlace de los memoriales.');
  return b.replace(/\/$/, '');
};

/** El memorial de un enlace público. Sin sesión: el enlace es la credencial. */
export async function getMemorial(token: string): Promise<MemorialView> {
  if (override) return override.view(token);
  const res = await fetch(`${base()}/?t=${encodeURIComponent(token)}`);
  const body = (await res.json()) as MemorialView & { error?: string };
  if (!res.ok || body.error) throw new Error(body.error ?? 'No se pudo abrir el memorial.');
  return body;
}

/** Enciende una vela (una por visitante y por día; el servidor lo comprueba). */
export async function lightCandleCall(token: string, visitor: string, sign: CandleSignInput = {}): Promise<Candle> {
  if (override) return override.candle(token, visitor, sign);
  const res = await fetch(base(), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, visitor, ...sign }) });
  const body = (await res.json()) as Candle & { error?: string };
  if (!res.ok || body.error) throw new Error(body.error ?? 'No se pudo encender la vela.');
  return body;
}
