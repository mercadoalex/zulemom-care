import { useState } from 'react';
import { getClient } from '../lib/client';
import type { ElderLite } from '../lib/types';

type Result = { id: string; title: string; author: string; totaltime?: string; sections: number };

/** Audiolibros en español de dominio público (LibriVox). Los reproduce Alexa: "sigue con mi libro". */
export default function FreeBooks({ elder }: { elder: ElderLite }) {
  const client = getClient();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [status, setStatus] = useState('');

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setStatus('Buscando…');
    const { data, errors } = await client.queries.searchFreeBooks({ query: q });
    if (errors?.length) return setStatus('No se pudo buscar');
    const list = (data ?? []) as unknown as Result[];
    setResults(list);
    setStatus(list.length ? '' : 'Sin resultados en español.');
  }

  async function add(r: Result) {
    const { errors } = await client.mutations.addFreeBook({ elderId: elder.id, librivoxId: r.id });
    setStatus(errors?.length ? 'No se pudo agregar' : `Agregado: ${r.title}`);
  }

  return (
    <div>
      <p>Grabaciones de LibriVox, de dominio público. Fuente: librivox.org.</p>
      <form onSubmit={(e) => void search(e)}>
        <label>Título <input value={q} onChange={(e) => setQ(e.target.value)} minLength={3} required /></label>{' '}
        <button className="btn" type="submit">Buscar</button>
      </form>
      <p role="status">{status}</p>
      <ul>
        {results.map((r) => (
          <li key={r.id}>
            {r.title}, {r.author} ({r.totaltime}, {r.sections} capítulos){' '}
            <button type="button" className="btn" onClick={() => void add(r)}>Agregar</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
