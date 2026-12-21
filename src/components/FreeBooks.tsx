import { useState } from 'react';
import { getClient } from '../lib/client';
import { friendlyError } from '../lib/friendlyError';
import { useT } from '../lib/i18n';
import type { ElderLite } from '../lib/types';
import Field from './Field';
import FormStatus, { type Result } from './FormStatus';
import SubmitButton from './SubmitButton';

type Book = { id: string; title: string; author: string; totaltime?: string; sections: number };
const QUERY_MIN = 3;
const QUERY_MAX = 80;

/**
 * Audiolibros en español de dominio público (LibriVox). Los reproduce Alexa: "sigue con mi libro". Es un buscador (no
 * guarda datos al buscar), así que no lleva modal; sí valida antes de enviar, muestra progreso y el resultado.
 */
export default function FreeBooks({ elder }: { elder: ElderLite }) {
  const client = getClient();
  const { t } = useT();
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const [results, setResults] = useState<Book[]>([]);
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState('');
  const [result, setResult] = useState<Result>(null);

  const check = (v: string) => {
    const s = v.trim();
    if (!s) return t('Escriba el título o el autor que busca.', 'Enter the title or author you are looking for.');
    if (s.length < QUERY_MIN) return t(`Escriba al menos ${QUERY_MIN} letras.`, `Enter at least ${QUERY_MIN} letters.`);
    if (s.length > QUERY_MAX) return t(`Máximo ${QUERY_MAX} caracteres.`, `At most ${QUERY_MAX} characters.`);
    return '';
  };

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (searching) return;
    const bad = check(q);
    setError(bad);
    if (bad) return document.getElementById('f-freebook-q')?.focus();
    setSearching(true);
    setResult(null);
    try {
      const { data, errors } = await client.queries.searchFreeBooks({ query: q.trim() });
      if (errors?.length) return setResult({ kind: 'error', text: `${t('No se pudo buscar', 'Could not search')}: ${friendlyError(errors[0].message, t)}` });
      const list = (data ?? []) as unknown as Book[];
      setResults(list);
      setResult(list.length ? { kind: 'ok', text: list.length === 1 ? t('1 resultado.', '1 result.') : t(`${list.length} resultados.`, `${list.length} results.`) } : { kind: 'error', text: t('Sin resultados en español. Pruebe con otra palabra.', 'No results in Spanish. Try another word.') });
    } finally {
      setSearching(false);
    }
  }

  async function add(r: Book) {
    if (adding) return;
    setAdding(r.id);
    try {
      const { errors } = await client.mutations.addFreeBook({ elderId: elder.id, librivoxId: r.id });
      setResult(errors?.length ? { kind: 'error', text: `${t('No se pudo agregar', 'Could not add it')}: ${friendlyError(errors[0].message, t)}` } : { kind: 'ok', text: t(`Agregado: ${r.title}`, `Added: ${r.title}`) });
    } finally {
      setAdding('');
    }
  }

  return (
    <div>
      <p>{t('Grabaciones de LibriVox, de dominio público. Fuente: librivox.org.', 'LibriVox recordings, in the public domain (Spanish-language audiobooks). Source: librivox.org.')}</p>
      <form onSubmit={(e) => void search(e)} noValidate aria-label={t('Buscar libros libres', 'Search free books')}>
        <Field name="freebook-q" label={t('Título o autor', 'Title or author')} error={error || undefined} hint={t(`De ${QUERY_MIN} a ${QUERY_MAX} caracteres.`, `${QUERY_MIN} to ${QUERY_MAX} characters.`)}>
          {(p) => <input {...p} name="q" value={q} maxLength={QUERY_MAX} autoComplete="off" onChange={(e) => { setQ(e.target.value); if (error) setError(check(e.target.value)); }} onBlur={() => q && setError(check(q))} />}
        </Field>
        <p><SubmitButton busy={searching} busyLabel={t('Buscando…', 'Searching…')}>{t('Buscar', 'Search')}</SubmitButton></p>
      </form>
      <FormStatus result={result} />
      <ul>
        {results.map((r) => (
          <li key={r.id}>
            {r.title}, {r.author} ({r.totaltime}, {r.sections} {t('capítulos', 'chapters')}){' '}
            <button type="button" className="btn" disabled={!!adding} aria-busy={adding === r.id} onClick={() => void add(r)}>
              {adding === r.id ? t('Agregando…', 'Adding…') : t('Agregar', 'Add')}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
