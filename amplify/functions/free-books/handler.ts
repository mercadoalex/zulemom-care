import type { AppSyncResolverEvent } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/free-books';
import type { Schema } from '../../data/resource';
import { assertMember } from '../shared/auth';
import { fieldNameOf } from '../shared/appsync';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();

const API = 'https://librivox.org/api/feed/audiobooks';

type LvBook = {
  id: string;
  title: string;
  language?: string;
  totaltime?: string;
  num_sections?: string;
  authors?: { first_name?: string; last_name?: string }[];
  sections?: { title: string; listen_url: string }[];
};

const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'");
const authorOf = (b: LvBook) => (b.authors ?? []).map((a) => `${a.first_name ?? ''} ${a.last_name ?? ''}`.trim()).join(', ');

async function lv(params: Record<string, string>): Promise<LvBook[]> {
  const url = `${API}?${new URLSearchParams({ format: 'json', ...params })}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'zulemom-care/0.1 (hackathon; family audiobook picker)' } });
  if (!res.ok) throw new Error(`LibriVox respondió ${res.status}`);
  const json = (await res.json()) as { books?: LvBook[] };
  return json.books ?? [];
}

type Args = { query?: string; elderId?: string; librivoxId?: string };

export const handler = async (event: AppSyncResolverEvent<Args>) => {
  const field = fieldNameOf(event);

  if (field === 'searchFreeBooks') {
    const q = String(event.arguments.query ?? '').trim().slice(0, 80);
    if (q.length < 3) return [];
    // TODO: cachear resultados; LibriVox pide no abusar (ver /api/info) y puede responder 429.
    const books = await lv({ title: q, limit: '30', fields: '{id,title,authors,language,totaltime,num_sections}' });
    return books
      .filter((b) => b.language === 'Spanish')
      .map((b) => ({ id: b.id, title: decode(b.title), author: authorOf(b), totaltime: b.totaltime, sections: Number(b.num_sections) }));
  }

  if (field === 'addFreeBook') {
    const { elderId, librivoxId } = event.arguments;
    if (!elderId || !librivoxId || !/^\d+$/.test(librivoxId)) throw new Error('Parámetros inválidos');
    const { data: elder } = await client.models.Elder.get({ id: elderId });
    if (!elder) throw new Error('Persona no encontrada');
    assertMember(elder, event.identity, true);

    const [book] = await lv({ id: librivoxId, extended: '1' });
    const sections = book?.sections ?? [];
    if (!book || sections.length === 0) throw new Error('Libro no encontrado');
    // Alexa AudioPlayer exige HTTPS. TODO: comprobar en vivo que archive.org (que redirige a un nodo)
    // se reproduce en un Echo real; si no, resolver la URL final aquí antes de guardarla.
    const urls = sections.map((s) => s.listen_url.replace(/^http:\/\//, 'https://'));
    const { data, errors } = await client.models.BookProgress.create({
      careCircleId: elder.careCircleId,
      elderId,
      source: 'LIBRIVOX',
      externalId: librivoxId,
      title: decode(book.title),
      author: authorOf(book),
      chapterTitles: sections.map((s) => decode(s.title)),
      chapterUrls: urls,
      chapterIndex: 0,
      offsetMs: 0,
      completed: false,
      familyMembers: elder.familyMembers,
      caregiverMembers: elder.caregiverMembers,
    });
    if (errors?.length) throw new Error(errors[0].message);
    return { id: data?.id, title: decode(book.title), chapters: urls.length };
  }

  throw new Error(`Operación desconocida: ${field}`);
};
