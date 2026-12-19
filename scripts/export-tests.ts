/**
 * Copia de los datos (shared/export-data.ts y src/lib/zip.ts): que las tablas salgan bien (acentos, comas, fórmulas), que
 * no se exporte nada secreto y que el ZIP lo abra cualquier programa. Se llama desde logic-test.ts.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildExportFiles, cleanRow, csvCell, exportFileName, safeName, toCsv, when } from '../amplify/functions/shared/export-data';
import { crc32, createZip } from '../src/lib/zip';

type Check = (name: string, ok: boolean, detail?: string) => void;

export function exportTests(check: Check) {
  // --- CSV ---
  check('csv: comas, comillas y saltos de línea van entre comillas', csvCell('a, b') === '"a, b"' && csvCell('dijo "hola"') === '"dijo ""hola"""' && csvCell('uno\ndos') === '"uno\ndos"' && csvCell('simple') === 'simple');
  check('csv: listas, vacíos y números', csvCell(['08:00', '21:00']) === '08:00 / 21:00' && csvCell(null) === '' && csvCell(undefined) === '' && csvCell(120) === '120' && csvCell(-3.5) === '-3.5' && csvCell(false) === 'false');
  check('csv: lo que parece fórmula de Excel se vuelve texto', csvCell('=HYPERLINK("http://x")').startsWith("\"'=") && csvCell('+52 55') === "'+52 55" && csvCell('@usuario') === "'@usuario" && csvCell('-cmd') === "'-cmd" && csvCell('-12') === '-12');
  const csv = toCsv(['A', 'B'], [['x', 'y, z'], [1, null]]);
  check('csv: BOM para Excel, saltos de Windows y una fila por registro', csv.startsWith('\uFEFFA,B\r\n') && csv.endsWith('\r\n') && csv.split('\r\n').length === 4 && csv.includes('x,"y, z"'));

  // --- Qué no se exporta ---
  const dirty = { id: 'a1', name: 'Zulemom', familyMembers: ['x::x'], caregiverMembers: ['y::y'], cognitoSub: 's', cognitoUsername: 'u', code: 'AAAA-1111', reminderTokens: '{"09:00":{}}', adminIdentity: 'x::x', uploaderIdentity: 'x', owner: 'o', notes: null, sourcePrescriptionKey: 'prescriptions/a/b.jpg', dose: '50 mg' };
  check('no se exportan claves, identidades ni listas de miembros', JSON.stringify(cleanRow(dirty)) === '{"id":"a1","name":"Zulemom","dose":"50 mg"}', JSON.stringify(cleanRow(dirty)));

  // --- Los archivos de texto ---
  const med = { id: 'm1', name: 'Losartán', dose: '50 mg', purpose: 'la presión', schedule: ['09:00', '21:00'], active: true, familyMembers: ['x'] };
  const elder = { id: 'e1', name: 'Zulemom', displayName: 'Zulemom', cognitoSub: 'zzz' };
  const data = {
    circle: { id: 'c1', name: 'Familia', adminIdentity: 'x::x' },
    team: [{ id: 't1', displayName: 'Rosa', role: 'CAREGIVER', email: 'rosa@x.mx', phoneE164: '+525670003895', active: true, workDays: [1, 3, 5], workFrom: '09:00', workTo: '16:00', cognitoSub: 'secreto' }],
    circleModels: { ChangeLog: [{ at: '2026-12-19T15:10:00Z', actorName: 'Gaby', text: 'cambió la dosis de Losartán: 50 mg → 100 mg', textEn: 'changed the dose of Losartán: 50 mg → 100 mg' }] },
    elders: [{
      elder,
      models: {
        Medication: [med],
        DoseEvent: [
          { id: 'd2', medicationId: 'm1', scheduledAt: '2026-12-19T15:00:00Z', status: 'PENDING' },
          { id: 'd1', medicationId: 'm1', scheduledAt: '2026-12-18T15:00:00Z', status: 'TAKEN', recordedBy: 't1', recordedAt: '2026-12-18T15:05:00Z', note: '=SUMA(1)' },
        ],
        VitalReading: [{ measuredAt: '2026-12-19T15:00:00Z', systolic: 150, diastolic: 88, pulse: 80, recordedBy: 'voz' }],
        CareLog: [{ type: 'MOOD', moodValue: 'CONTENTA', recordedAt: '2026-12-19T16:00:00Z', recordedBy: 't1', text: 'Se rió, mucho' }],
        BedCareEvent: [{ kind: 'POSTURA', position: 'DERECHO', doneAt: '2026-12-19T17:00:00Z', recordedBy: 't1' }],
        Alert: [{ createdAt: '2026-12-19T18:00:00Z', severity: 'DECISION', reason: 'Zulemom necesita algo', resolved: true, resolvedBy: 'Rosa' }],
        FamilyVoice: [{ id: 'v1' }],
        FamilyPhoto: [{ id: 'p1' }, { id: 'p2' }],
      },
    }],
    now: new Date('2026-12-19T20:00:00Z'),
    files: { included: ['voces/a.mp3'], failed: ['fotos/b.jpg'] },
  };
  const es = buildExportFiles(data);
  const byName = (list: typeof es, n: string) => list.find((f) => f.name === n)?.text ?? '';
  const names = es.map((f) => f.name).sort().join();
  check('archivos: datos.json, 8 tablas y el LEEME', names === ['LEEME.txt', 'alertas.csv', 'bitacora.csv', 'cuidados_en_cama.csv', 'datos.json', 'equipo.csv', 'historial_de_cambios.csv', 'medicinas.csv', 'presion_y_peso.csv', 'tomas.csv'].sort().join(), names);
  const json = JSON.parse(byName(es, 'datos.json'));
  check('datos.json: por persona, sin secretos', json.elders[0].Medication[0].name === 'Losartán' && !JSON.stringify(json).match(/secreto|zzz|adminIdentity|familyMembers|cognito/) && json.exportedAt === '2026-12-19T20:00:00.000Z' && json.team[0].phoneE164 === '+525670003895');
  const tomas = byName(es, 'tomas.csv').split('\r\n');
  check('tomas.csv: en orden, con la medicina, quién y la hora de la ciudad de México', tomas[1] === "2026-12-18 09:00,Losartán,Tomada,Rosa,2026-12-18 09:05,'=SUMA(1)" && tomas[2].startsWith('2026-12-19 09:00,Losartán,Pendiente,,'), tomas.slice(0, 3).join(' | '));
  check('presion_y_peso.csv: "por voz" y los números', byName(es, 'presion_y_peso.csv').includes('2026-12-19 09:00,150,88,80,,por voz'));
  check('bitacora.csv: la etiqueta legible, con la coma del texto entre comillas', byName(es, 'bitacora.csv').includes('"Ánimo: Contenta — Se rió, mucho",Rosa'));
  check('cuidados_en_cama.csv y alertas.csv', byName(es, 'cuidados_en_cama.csv').includes('2026-12-19 11:00,Cambio de postura: lado derecho,Rosa') && byName(es, 'alertas.csv').includes('2026-12-19 12:00,DECISION,Zulemom necesita algo,Sí,Rosa'));
  check('equipo.csv: teléfonos y horario', byName(es, 'equipo.csv').includes('Rosa,Cuidadora,,rosa@x.mx,+525670003895,Sí,1 / 3 / 5,09:00,16:00'));
  check('historial_de_cambios.csv: en español', byName(es, 'historial_de_cambios.csv').includes('2026-12-19 09:10,Gaby,cambió la dosis de Losartán: 50 mg → 100 mg'));
  const readme = byName(es, 'LEEME.txt');
  check('LEEME: resumen, archivos que faltaron y la advertencia de privacidad', /1 medicinas, 2 tomas, 1 mediciones/.test(readme) && /2 fotos y 1 mensajes de voz; 1 archivos incluidos/.test(readme) && readme.includes('- fotos/b.jpg') && /datos de salud y teléfonos/.test(readme) && /2026-12-19 14:00/.test(readme));

  const en = buildExportFiles({ ...data, lang: 'en', translate: (s) => (s === 'Contenta' ? 'Happy' : s === 'Ánimo' ? 'Mood' : s) });
  check('en inglés: nombres de archivo, encabezados y el historial en inglés', en.map((f) => f.name).includes('doses.csv') && en.map((f) => f.name).includes('README.txt') && byName(en, 'doses.csv').startsWith('\uFEFFScheduled time,Medication,Status,Logged by') && byName(en, 'change_history.csv').includes('changed the dose of Losartán') && byName(en, 'doses.csv').includes('Taken,Rosa'));
  check('nombre de la copia', exportFileName(new Date('2026-12-19T20:00:00Z')) === 'ZuleMom-Care-copia-2026-12-19.zip' && exportFileName(new Date('2026-12-19T20:00:00Z'), 'en') === 'ZuleMom-Care-copy-2026-12-19.zip');
  const two = buildExportFiles({ ...data, elders: [...data.elders, { elder: { id: 'e2', name: 'Pepe', displayName: 'Don Pepe' }, models: { Medication: [{ id: 'm2', name: 'Aspirina' }] } }] });
  check('con dos personas, las tablas llevan una columna "Persona"', byName(two, 'medicinas.csv').split('\r\n')[0] === '\uFEFFPersona,Medicina,Dosis,Para qué es,Indicaciones,Horas,Activa' && byName(two, 'medicinas.csv').includes('Don Pepe,Aspirina'));
  check('when(): la hora de la casa y fechas raras', when('2026-12-19T03:00:00Z') === '2026-12-18 21:00' && when(undefined) === '' && when('no es fecha') === 'no es fecha');

  // --- Nombres seguros dentro del ZIP ---
  const used = new Set<string>();
  const a = safeName('2026-12-19-Sofi/../niña-ab12.mp3', used);
  const b = safeName('2026-12-19-Sofi/../niña-ab12.mp3', used);
  check('nombres: sin rutas ni caracteres raros, y sin repetirse', !/[\\/]/.test(a) && a === '2026-12-19-Sofi_.._nina-ab12.mp3' && b === '2026-12-19-Sofi_.._nina-ab12-2.mp3' && safeName('...', new Set()) === 'archivo');

  // --- ZIP ---
  const enc = new TextEncoder();
  check('crc32: valores conocidos', crc32(enc.encode('123456789')) === 0xcbf43926 && crc32(new Uint8Array(0)) === 0);
  const entries = [
    { name: 'LEEME.txt', data: enc.encode('Hola') },
    { name: 'voces/niña-é.mp3', data: Uint8Array.from({ length: 70_000 }, (_, i) => (i * 7) % 256) },
    { name: 'vacio.txt', data: new Uint8Array(0) },
  ];
  const zip = createZip(entries, new Date(2026, 11, 19, 14, 30, 10));
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  check('zip: encabezado, fin del directorio y cantidad de archivos', dv.getUint32(0, true) === 0x04034b50 && dv.getUint32(zip.length - 22, true) === 0x06054b50 && dv.getUint16(zip.length - 22 + 10, true) === 3);
  const dir = dv.getUint32(zip.length - 22 + 16, true);
  let p = dir;
  const found: string[] = [];
  let crcOk = true;
  for (let i = 0; i < 3; i++) {
    const crc = dv.getUint32(p + 16, true), size = dv.getUint32(p + 24, true), nameLen = dv.getUint16(p + 28, true), local = dv.getUint32(p + 42, true);
    found.push(new TextDecoder().decode(zip.subarray(p + 46, p + 46 + nameLen)));
    const dataAt = local + 30 + dv.getUint16(local + 26, true);
    crcOk &&= crc32(zip.subarray(dataAt, dataAt + size)) === crc && size === entries[i].data.length;
    p += 46 + nameLen;
  }
  check('zip: nombres en UTF-8 y cada archivo con su CRC y tamaño', found.join() === 'LEEME.txt,voces/niña-é.mp3,vacio.txt' && crcOk, found.join());

  // Que lo abra un programa de verdad (Python, que trae zipfile). Si no hay Python, no se prueba.
  let tool = 'sin python';
  const dirTmp = mkdtempSync(join(tmpdir(), 'zc-zip-'));
  try {
    writeFileSync(join(dirTmp, 'a.zip'), zip);
    tool = execFileSync('python3', ['-c', "import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print('|'.join(z.namelist()), z.read('LEEME.txt').decode(), len(z.read('voces/niña-é.mp3')))", join(dirTmp, 'a.zip')], { encoding: 'utf8' }).trim();
  } catch (e) {
    tool = /ENOENT/.test(String(e)) ? 'sin python' : `error: ${String(e).slice(0, 200)}`;
  } finally {
    rmSync(dirTmp, { recursive: true, force: true });
  }
  check('zip: lo abre Python (zipfile) sin errores', tool === 'sin python' || tool === 'LEEME.txt|voces/niña-é.mp3|vacio.txt Hola 70000', tool);
}
