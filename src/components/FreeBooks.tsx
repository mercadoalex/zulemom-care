import { useState } from 'react';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import type { ElderLite } from '../lib/types';

type Result = { id: string; title: string; author: string; totaltime?: string; sections: number };

/** Audiolibros en español de dominio público (LibriVox). Los reproduce Alexa: "sigue con mi libro". */
export default function FreeBooks({ elder }: { elder: ElderLite }) {
  const client = getClient();
  const { t } = useT();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [status, setStatus] = useState('');

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setStatus(t('Buscando…', 'Searching…'));
    const { data, errors } = await client.queries.searchFreeBooks({ query: q });
    if (errors?.length) return setStatus(t('No se pudo buscar', 'Could not search'));
    const list = (data ?? []) as unknown as Result[];
    setResults(list);
    setStatus(list.length ? '' : t('Sin resultados en español.', 'No results in Spanish.'));
  }

  async function add(r: Result) {
    const { errors } = await client.mutations.addFreeBook({ elderId: elder.id, librivoxId: r.id });
    setStatus(errors?.length ? t('No se pudo agregar', 'Could not add it') : t(`Agregado: ${r.title}`, `Added: ${r.title}`));
  }

  return (
    <div>
      <p>{t('Grabaciones de LibriVox, de dominio público. Fuente: librivox.org.', 'LibriVox recordings, in the public domain (Spanish-language audiobooks). Source: librivox.org.')}</p>
      <form onSubmit={(e) => void search(e)}>
        <label>{t('Título', 'Title')} <input value={q} onChange={(e) => setQ(e.target.value)} minLength={3} required /></label>{' '}
        <button className="btn" type="submit">{t('Buscar', 'Search')}</button>
      </form>
      <p role="status">{status}</p>
      <ul>
        {results.map((r) => (
          <li key={r.id}>
            {r.title}, {r.author} ({r.totaltime}, {r.sections} {t('capítulos', 'chapters')}){' '}
            <button type="button" className="btn" onClick={() => void add(r)}>{t('Agregar', 'Add')}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
