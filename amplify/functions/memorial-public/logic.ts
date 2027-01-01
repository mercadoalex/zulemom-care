import type { DataClient } from '../shared/notify-log';
import { must } from '../shared/data';
import { buildMemorialView, type MemorialView } from '../media-url/memorial';

export type PublicDeps = { signUrl: (key: string) => Promise<string>; now?: () => Date };

/** Lo mismo para "no existe" y "el enlace está apagado": no se revela cuál de los dos es. */
const NOT_FOUND = 'No se encontró este memorial.';
/** Velas que se guardan en el registro (las más recientes) y tope por día: un abuso no llena la base. */
const KEEP_CANDLES = 300;
const MAX_PER_DAY = 200;
const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;

type Candle = { d: string; v: string };

async function find(client: DataClient, token: unknown) {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) throw new Error(NOT_FOUND);
  const { data } = must(await client.models.Memorial.listMemorialByShareToken({ shareToken: token }), 'Memorial');
  const m = data?.[0];
  if (!m || m.shared === false) throw new Error(NOT_FOUND);
  return m;
}

/** El memorial para quien abre el enlace: sin el token ni datos de quien escribió cada mensaje. */
export async function viewByToken(client: DataClient, deps: PublicDeps, token: unknown): Promise<MemorialView> {
  const m = await find(client, token);
  return buildMemorialView(m as never, deps.signUrl, false);
}

/** Resumen irreversible del visitante (16 hex de SHA-256): se guarda eso, nunca el identificador. */
async function hashVisitor(visitor: string, memorialId: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${memorialId}:${visitor}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Enciende una vela. Una por visitante y por día (UTC); `already` dice que ya había encendido la de hoy. */
export async function lightCandle(client: DataClient, deps: PublicDeps, token: unknown, visitor: unknown): Promise<{ candleCount: number; already: boolean }> {
  if (typeof visitor !== 'string' || visitor.length < 8 || visitor.length > 80) throw new Error('No se pudo encender la vela.');
  const m = await find(client, token);
  const day = (deps.now?.() ?? new Date()).toISOString().slice(0, 10);
  const v = await hashVisitor(visitor, m.id);
  const raw = typeof m.candles === 'string' ? (JSON.parse(m.candles) as unknown) : m.candles;
  const candles: Candle[] = Array.isArray(raw) ? (raw as Candle[]) : [];
  const count = Number(m.candleCount ?? 0);
  if (candles.some((c) => c.d === day && c.v === v)) return { candleCount: count, already: true };
  if (candles.filter((c) => c.d === day).length >= MAX_PER_DAY) throw new Error('Hoy ya se encendieron muchas velas. Vuelva mañana.');
  const next = [...candles, { d: day, v }].slice(-KEEP_CANDLES);
  const res = await client.models.Memorial.update({ id: m.id, candles: JSON.stringify(next), candleCount: count + 1 } as never);
  if (res.errors?.length) throw new Error('No se pudo encender la vela.');
  return { candleCount: count + 1, already: false };
}
