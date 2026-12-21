import { Mp3Encoder } from '@breezystack/lamejs';
import { VOICE_LIMITS } from '../../amplify/functions/shared/media-validation';

export const MAX_SECONDS = VOICE_LIMITS.maxSeconds;
const RATE = 22050; // Hz. Alexa AudioPlayer admite MP3 de 16 a 48 kHz.
const KBPS = 64; // mono, voz

/**
 * Decodifica cualquier audio que el navegador entienda (webm/opus de Chrome, mp4/aac de Safari,
 * wav, m4a...) y lo codifica a MP3 mono 22,05 kHz 64 kbps: el único formato que Alexa AudioPlayer
 * reproduce con seguridad y que decodifican todos los navegadores. ~0,5 MB por minuto.
 */
export async function toMp3(input: Blob): Promise<{ blob: Blob; durationSec: number }> {
  const ctx = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(await input.arrayBuffer());
  } finally {
    void ctx.close();
  }
  if (decoded.duration > MAX_SECONDS + 1) throw new Error(`El audio dura más de ${MAX_SECONDS} segundos`);

  // Remuestreo y mezcla a mono con OfflineAudioContext.
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * RATE)), RATE);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const samples = (await off.startRendering()).getChannelData(0);

  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    pcm[i] = Math.max(-1, Math.min(1, samples[i])) * 0x7fff;
  }
  const enc = new Mp3Encoder(1, RATE, KBPS);
  const parts: BlobPart[] = [];
  for (let i = 0; i < pcm.length; i += 1152) {
    const out = enc.encodeBuffer(pcm.subarray(i, i + 1152));
    if (out.length) parts.push(new Uint8Array(out));
  }
  const tail = enc.flush();
  if (tail.length) parts.push(new Uint8Array(tail));
  return { blob: new Blob(parts, { type: 'audio/mpeg' }), durationSec: Math.round(decoded.duration) };
}
