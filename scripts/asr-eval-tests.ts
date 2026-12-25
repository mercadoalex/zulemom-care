/**
 * Pruebas del estudio de voz (scripts/asr-eval): CSV, error de palabras, evaluación y que las 40 frases de referencia
 * sigan entendiéndose bien sobre texto limpio (si un cambio en classify() rompe una, el estudio quedaría mal calibrado).
 * Se llama desde logic-test.ts.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluar, informe, leerFrases, leerTranscripciones, parseCsv, toCsv, wer } from './asr-eval/lib';
import { classify } from '../amplify/functions/voice-brain/classify';

type Check = (name: string, ok: boolean, detail?: string) => void;

export function asrEvalTests(check: Check) {
  const frases = leerFrases(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'asr-eval', 'frases.csv'), 'utf8'));
  check('estudio de voz: hay 40 frases con id único', frases.length === 40 && new Set(frases.map((f) => f.id)).size === 40);
  const mal = frases.filter((f) => classify(f.texto) !== f.intencion);
  check('estudio de voz: sobre texto limpio, las 40 frases se entienden como se espera', mal.length === 0, mal.map((f) => `${f.id} ${f.texto}`).join('; '));
  check('estudio de voz: hay frases de alarma (dolor de pecho, falta de aire, caída)', ['18', '19', '20'].every((id) => frases.find((f) => f.id === id)));

  check('csv: comillas y comas', JSON.stringify(parseCsv('id,texto\n01,"hola, ""mundo"""\n')) === JSON.stringify([['id', 'texto'], ['01', 'hola, "mundo"']]));
  check('csv: ida y vuelta', toCsv(parseCsv('a,"b,c"\n1,2\n')) === 'a,"b,c"\n1,2\n');
  check('wer: iguales = 0, sin acentos ni signos', wer('¿Ya me tomé la pastilla?', 'ya me tome la pastilla') === 0);
  check('wer: una sustitución de 4 palabras = 25 %', wer('ya comí mucho hoy', 'ya comí poco hoy') === 0.25);
  check('wer: borrar todo = 100 %, vacío contra vacío = 0', wer('ya comí', '') === 1 && wer('', '') === 0);

  const trans = leerTranscripciones('id,texto\n01,ya me tome la pastilla\n04,no quiero tomar la pastilla\n18,me duele el pecho\n19,no puedo respirar\n20,me quedé\n');
  const r = evaluar('prueba', frases, trans);
  check('evaluar: cuenta solo las frases transcritas y lista las faltantes', r.filas.length === 5 && r.faltantes.length === 35);
  check('evaluar: frase 20 mal entendida pierde la alarma de caída', r.alarmas === 3 && r.alarmasDetectadas === 2 && r.filas.find((x) => x.id === '20')!.intencionOk === false);
  check('evaluar: intenciones correctas = 4 de 5', r.intencionesOk === 4);
  const md = informe([r]);
  check('informe: tabla con el sistema y la intención que falló', md.includes('| prueba | 5 |') && md.includes('REPORT_SYMPTOM →'));
}
