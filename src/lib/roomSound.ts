/**
 * ¿Se oyó algo en el cuarto después de la orden? La tableta mide el VOLUMEN con su micrófono durante unos segundos y lo
 * compara con el ruido de antes. NO graba ni envía audio: solo calcula un número cada décima de segundo.
 * No prueba que sea el audiolibro (una tele encendida da un falso positivo): dice "se oyó audio", y la prueba guiada
 * (la familia confirma que sonó) sigue siendo la que dice "sonó".
 */
export type SoundVerdict = 'heard' | 'silent' | 'unknown';

const median = (xs: number[]) => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/** Umbral: el triple del ruido de fondo, y nunca menos que un mínimo. Se oyó si una cuarta parte de las lecturas lo pasa. */
export const MIN_THRESHOLD = 0.02;
export function decideHeard(baseline: number[], after: number[]): SoundVerdict {
  if (after.length === 0) return 'unknown';
  const threshold = Math.max(median(baseline) * 3, MIN_THRESHOLD);
  const loud = after.filter((v) => v > threshold).length;
  return loud >= Math.max(3, Math.ceil(after.length * 0.25)) ? 'heard' : 'silent';
}

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

/** Lecturas de volumen (RMS 0..1) cada 100 ms durante `ms`. */
async function sample(analyser: AnalyserNode, ms: number): Promise<number[]> {
  const buf = new Float32Array(analyser.fftSize);
  const out: number[] = [];
  const end = performance.now() + ms;
  while (performance.now() < end) {
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const x of buf) sum += x * x;
    out.push(Math.sqrt(sum / buf.length));
    await sleep(100);
  }
  return out;
}

/**
 * Mide el ruido de fondo, ejecuta `act` (decir la orden), espera a que Alexa conteste y escucha `listenMs`.
 * Sin permiso de micrófono ejecuta `act` igual y devuelve 'unknown'.
 */
export async function listenAround(act: () => Promise<void>, opts: { baselineMs?: number; waitMs?: number; listenMs?: number } = {}): Promise<SoundVerdict> {
  const { baselineMs = 1500, waitMs = 3000, listenMs = 10_000 } = opts;
  let stream: MediaStream | null = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch {
    await act();
    return 'unknown';
  }
  const ctx = new AudioContext();
  try {
    await ctx.resume();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const baseline = await sample(analyser, baselineMs);
    await act();
    await sleep(waitMs);
    const after = await sample(analyser, listenMs);
    return decideHeard(baseline, after);
  } finally {
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close();
  }
}
