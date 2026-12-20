import { buildExportFiles, exportFileName, safeName, type ExportElder, type Lang } from '../../amplify/functions/shared/export-data';
import { ELDER_MODELS } from '../../amplify/functions/shared/membership';
import { listAll } from '../../amplify/functions/shared/notify-log';
import { getClient } from './client';
import { label } from './i18n';
import { createZip, type ZipEntry } from './zip';

type Row = Record<string, unknown>;
type Page = { data: Row[] | null; nextToken?: string | null; errors?: readonly { message: string }[] | null };
type Models = Record<string, Record<string, (arg: Record<string, unknown>, opts?: Record<string, unknown>) => Promise<Page>>>;

/** Lo que no se copia: son claves de acceso (ver shared/export-data.ts). */
const SKIP_MODELS = new Set(['AlexaLink', 'TabletLink']);
/** Lo que cuelga del círculo y vale la pena guardar. */
const CIRCLE_EXTRA: [string, string][] = [['ChangeLog', 'listChangeLogByCareCircleIdAndAt'], ['BackupContact', 'listBackupContactByCareCircleId']];

export type ExportProgress = { step: string; done: number; total: number };
export type ExportResult = { fileName: string; bytes: number; files: number; failed: string[]; counts: Record<string, number> };

const parse = <T,>(v: unknown): T | null => (typeof v === 'string' ? (JSON.parse(v) as T) : ((v as T | null) ?? null));
const day = (iso: unknown) => (typeof iso === 'string' ? iso.slice(0, 10) : '');

/** Descarga una URL firmada como bytes. */
async function fetchBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Corre `fn` sobre cada elemento, de a `n` a la vez. */
async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}

/**
 * Junta todo lo de un círculo en un ZIP (datos, tablas y archivos) y lo baja. La familia lee estos modelos con sus
 * permisos de siempre; no pasa nada por el servidor. Un archivo que no se pueda bajar no detiene la copia: queda anotado.
 */
export async function exportCircleData(careCircleId: string, lang: Lang, onProgress: (p: ExportProgress) => void, opts: { elderId?: string } = {}): Promise<ExportResult> {
  const client = getClient();
  const models = client.models as unknown as Models;
  const list = (model: string, query: string, key: Record<string, unknown>) => listAll<Row>((nextToken) => models[model][query](key, { nextToken }) as never, model);

  onProgress({ step: 'datos', done: 0, total: 1 });
  const circle = (await client.models.CareCircle.get({ id: careCircleId })).data as Row | null;
  // De una sola persona: solo lo suyo (no el equipo ni el historial del círculo, que son de otras personas).
  const one = !!opts.elderId;
  const team = one ? [] : await list('CareMember', 'listCareMemberByCareCircleId', { careCircleId });
  const circleModels: Record<string, Row[]> = {};
  if (!one) for (const [model, query] of CIRCLE_EXTRA) circleModels[model] = await list(model, query, { careCircleId });
  const elderRows = (await list('Elder', 'listElderByCareCircleId', { careCircleId })).filter((e) => !opts.elderId || e.id === opts.elderId);

  const counts: Record<string, number> = {};
  const elders: ExportElder[] = [];
  let step = 0;
  const total = elderRows.length * ELDER_MODELS.filter((m) => !SKIP_MODELS.has(m.model)).length;
  for (const elder of elderRows) {
    const bundle: Record<string, Row[]> = {};
    for (const m of ELDER_MODELS) {
      if (SKIP_MODELS.has(m.model)) continue;
      bundle[m.model] = await list(m.model, m.query, { elderId: elder.id });
      counts[m.model] = (counts[m.model] ?? 0) + bundle[m.model].length;
      onProgress({ step: 'datos', done: ++step, total });
    }
    elders.push({ elder, models: bundle });
  }

  // --- Fotos y voces ---
  const used = new Set<string>();
  type Job = { path: string; url: () => Promise<string | undefined> };
  const jobs: Job[] = [];
  const multi = elders.length > 1;
  for (const { elder, models: m } of elders) {
    const folder = multi ? `${safeName(String(elder.displayName ?? elder.name), new Set())}/` : '';
    jobs.push(
      ...((await client.queries.familyPhotos({ elderId: String(elder.id) }).then(({ data }) => parse<{ id: string; url: string; caption: string | null; uploadedByName: string; createdAt: string }[]>(data) ?? [])).map((p) => ({
        path: `${folder}fotos/${safeName(`${day(p.createdAt)}-${p.uploadedByName}-${String(p.id).slice(0, 6)}.jpg`, used)}`,
        url: async () => p.url,
      }))),
    );
    for (const v of m.FamilyVoice ?? []) {
      jobs.push({
        path: `${folder}voces/${safeName(`${day(v.createdAt)}-${String(v.title ?? 'voz')}-${String(v.id).slice(0, 6)}.mp3`, used)}`,
        url: async () => {
          const { data } = await client.queries.voiceUrl({ voiceId: String(v.id) });
          return typeof data === 'string' ? data : undefined;
        },
      });
    }
    // Su foto de perfil.
    const rawProfile = (await client.queries.elderPhoto({ elderId: String(elder.id) })).data;
    let profile: string | null = null;
    if (typeof rawProfile === 'string') {
      try {
        const p = JSON.parse(rawProfile) as unknown;
        profile = typeof p === 'string' ? p : null;
      } catch {
        profile = rawProfile; // ya es la URL
      }
    }
    if (profile) jobs.push({ path: `${folder}foto-de-perfil.jpg`, url: async () => profile });
    const medPhotos = parse<Record<string, string>>((await client.queries.medicationPhotos({ elderId: String(elder.id) })).data) ?? {};
    for (const med of m.Medication ?? []) {
      if (medPhotos[String(med.id)]) jobs.push({ path: `${folder}medicinas/${safeName(`${String(med.name)}.jpg`, used)}`, url: async () => medPhotos[String(med.id)] });
    }
  }

  const entries: ZipEntry[] = [];
  const failed: string[] = [];
  let done = 0;
  onProgress({ step: 'archivos', done, total: jobs.length });
  await pool(jobs, 3, async (job) => {
    try {
      const url = await job.url();
      if (!url) throw new Error('sin enlace');
      entries.push({ name: job.path, data: await fetchBytes(url) });
    } catch {
      failed.push(job.path);
    }
    onProgress({ step: 'archivos', done: ++done, total: jobs.length });
  });

  const enc = new TextEncoder();
  const now = new Date();
  const texts = buildExportFiles({ circle, team, circleModels, elders, files: { included: entries.map((e) => e.name), failed }, now, lang, translate: (es) => label(lang, es) });
  const all = [...texts.map((t) => ({ name: t.name, data: enc.encode(t.text) })), ...entries.sort((a, b) => a.name.localeCompare(b.name))];
  const zip = createZip(all, now);

  const fileName = exportFileName(now, lang, one ? String(elderRows[0]?.displayName ?? elderRows[0]?.name ?? '') : undefined);
  const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: 'application/zip' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return { fileName, bytes: zip.length, files: entries.length, failed, counts };
}
