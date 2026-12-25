/**
 * Compara sistemas de reconocimiento de voz con las frases de referencia (docs/ESTUDIO_VOZ.md).
 *
 *   npx tsx scripts/asr-eval/evaluar.ts <carpeta>
 *
 * Lee <carpeta>/transcripciones-<sistema>.csv (columnas id,texto), uno por sistema, y escribe <carpeta>/informe.md.
 * Los audios no entran aquí: solo texto. La carpeta debe estar fuera del repositorio (o en estudio-voz/, que git ignora).
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluar, informe, leerFrases, leerTranscripciones } from './lib';

const carpeta = process.argv[2];
if (!carpeta) {
  console.error('Uso: npx tsx scripts/asr-eval/evaluar.ts <carpeta con transcripciones-*.csv>');
  process.exit(1);
}
const frases = leerFrases(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'frases.csv'), 'utf8'));
const archivos = readdirSync(carpeta).filter((f) => /^transcripciones-.+\.csv$/.test(f)).sort();
if (archivos.length === 0) {
  console.error(`No hay transcripciones-*.csv en ${resolve(carpeta)}`);
  process.exit(1);
}
const resultados = archivos.map((f) => evaluar(f.replace(/^transcripciones-/, '').replace(/\.csv$/, ''), frases, leerTranscripciones(readFileSync(join(carpeta, f), 'utf8'))));
const md = informe(resultados);
writeFileSync(join(carpeta, 'informe.md'), md);
console.log(md);
console.log(`Escrito: ${join(resolve(carpeta), 'informe.md')}`);
