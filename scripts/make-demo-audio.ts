/**
 * Generates the placeholder clips for demo mode (src/demo/audio/*.mp3): short, soft two-note chimes,
 * mono 22.05 kHz 64 kbps (the format the app records). They stand in for real family recordings;
 * recordings made in /familia during the demo replace them. Run: npx tsx scripts/make-demo-audio.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { Mp3Encoder } from '@breezystack/lamejs';

const RATE = 22050;
const clips: Record<string, number[]> = {
  'sofi-1': [659.25, 783.99, 1046.5], // E5 G5 C6: bright
  'sofi-2': [587.33, 739.99, 880.0], // D5 F#5 A5
  'alejandro-1': [261.63, 329.63, 392.0], // C4 E4 G4: warmer
};

function chime(freqs: number[]): Int16Array {
  const noteSec = 0.8;
  const pcm = new Int16Array(Math.round(RATE * (noteSec * freqs.length + 0.6)));
  freqs.forEach((f, n) => {
    const start = Math.round(n * noteSec * RATE);
    for (let i = 0; i < RATE * 1.4 && start + i < pcm.length; i++) {
      const t = i / RATE;
      const env = Math.min(1, t / 0.02) * Math.exp(-3 * t); // soft attack, bell-like decay
      const s = Math.sin(2 * Math.PI * f * t) * 0.6 + Math.sin(4 * Math.PI * f * t) * 0.15;
      pcm[start + i] = Math.max(-32767, Math.min(32767, pcm[start + i] + s * env * 9000));
    }
  });
  return pcm;
}

mkdirSync('src/demo/audio', { recursive: true });
for (const [name, freqs] of Object.entries(clips)) {
  const enc = new Mp3Encoder(1, RATE, 64);
  const pcm = chime(freqs);
  const parts: Uint8Array[] = [];
  for (let i = 0; i < pcm.length; i += 1152) parts.push(new Uint8Array(enc.encodeBuffer(pcm.subarray(i, i + 1152))));
  parts.push(new Uint8Array(enc.flush()));
  const out = Buffer.concat(parts);
  writeFileSync(`src/demo/audio/${name}.mp3`, out);
  console.log(`${name}.mp3 ${out.length} bytes, ${(pcm.length / RATE).toFixed(1)} s`);
}
