/** Caché de voz (speak/logic.ts): una frase repetida no vuelve a Polly, y un fallo de la caché no deja sin voz. Se llama desde logic-test.ts. */
import { cacheKey, MAX_CHARS, normalizeText, speakText } from '../amplify/functions/speak/logic';

type Check = (name: string, ok: boolean, detail?: string) => void;

export async function speakTests(check: Check) {
  const store = new Map<string, Uint8Array>();
  let synth = 0;
  const logs: string[] = [];
  const deps = (over: object = {}) => ({
    voiceId: 'Mia',
    synthesize: async (t: string) => { synth++; return new TextEncoder().encode(`audio:${t}`); },
    getCached: async (k: string) => store.get(k) ?? null,
    putCached: async (k: string, b: Uint8Array) => void store.set(k, b),
    log: (m: string) => void logs.push(m),
    ...over,
  });
  const decode = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));

  const a = await speakText('¿Ya te tomaste tu pastilla?', deps());
  const b = await speakText('¿Ya te tomaste tu pastilla?', deps());
  check('voz: la primera vez genera con Polly y guarda; la segunda sale de la caché sin llamar a Polly', synth === 1 && a === b && store.size === 1 && decode(a) === 'audio:¿Ya te tomaste tu pastilla?' && logs.some((l) => l.includes('miss')) && logs.some((l) => l.includes('hit')));
  await speakText('  ¿Ya te   tomaste\n tu pastilla? ', deps());
  check('voz: espacios y saltos de línea de más son la misma frase', synth === 1 && normalizeText(' a   b\n c ') === 'a b c');
  await speakText('Rosa ya viene en camino.', deps());
  check('voz: otra frase genera otra vez y se guarda aparte', synth === 2 && store.size === 2);
  const kMia = await cacheKey('hola', 'Mia'), kAndres = await cacheKey('hola', 'Andres');
  check('voz: la clave cambia con la voz, es solo el resumen del texto y vive en speech-cache/', kMia !== kAndres && /^speech-cache\/[0-9a-f]{64}\.mp3$/.test(kMia) && !kMia.includes('hola'));
  const long = 'x'.repeat(MAX_CHARS + 100);
  await speakText(long, deps());
  check('voz: un texto largo se recorta al límite (mismo costo y misma clave)', normalizeText(long).length === MAX_CHARS);
  const before = synth;
  const broken = deps({ getCached: async () => { throw new Error('S3 caído'); }, putCached: async () => { throw new Error('S3 caído'); } });
  const c = await speakText('Frase nueva sin caché', broken);
  check('voz: si la caché falla (lectura y escritura), igual habla', synth === before + 1 && decode(c) === 'audio:Frase nueva sin caché' && logs.some((l) => l.includes('read failed')) && logs.some((l) => l.includes('write failed')));
  let threw = false;
  try { await speakText('   ', deps()); } catch { threw = true; }
  check('voz: un texto vacío es un error y no llama a Polly', threw && synth === before + 1);
  const noCache = await speakText('Sin caché configurada', { voiceId: 'Mia', synthesize: async () => new Uint8Array([1, 2, 3]) });
  check('voz: sin bucket configurado, funciona sin caché', noCache === btoa(String.fromCharCode(1, 2, 3)));
}
