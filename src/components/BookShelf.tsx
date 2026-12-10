import { useEffect, useState } from 'react';
import { getClient } from '../lib/client';
import { membersOf, elderName, type ElderLite } from '../lib/types';

type Suggestion = { id: string; title: string; suggestedByName: string; status?: string | null; note?: string | null; alexaPhrase?: string | null };
const STATUS: Record<string, string> = { SUGGESTED: 'Sugerido', STARTED: 'Empezado', LIKED: 'Le gustó', DISLIKED: 'No le gustó' };

/** Estante de la persona mayor: la familia sugiere libros (Audible o libres). Alexa los reproduce. */
export default function BookShelf({ elder }: { elder: ElderLite }) {
  const client = getClient();
  const [items, setItems] = useState<Suggestion[]>([]);
  const [form, setForm] = useState({ title: '', author: '', by: '', note: '', time: '', source: 'AUDIBLE' as 'AUDIBLE' | 'FREE' });
  const [error, setError] = useState('');

  const load = () => client.models.BookSuggestion.listBookSuggestionByElderId({ elderId: elder.id }).then(({ data }) => setItems(data));
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elder.id]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const { errors } = await client.models.BookSuggestion.create({
      ...membersOf(elder),
      title: form.title.trim(),
      author: form.author.trim() || undefined,
      suggestedByName: form.by.trim(),
      note: form.note.trim() || undefined,
      source: form.source,
      status: 'SUGGESTED',
      suggestedForTime: /^\d{2}:\d{2}$/.test(form.time) ? form.time : undefined,
      alexaPhrase: `Alexa, lee ${form.title.trim()}`,
    });
    if (errors?.length) return setError(errors[0].message);
    setForm({ ...form, title: '', author: '', note: '', time: '' });
    void load();
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <div>
      <p>
        Audible no tiene API: aquí solo se sugiere. Compre el libro en la cuenta de Amazon del Echo de {elderName(elder)} y ella
        dirá “Alexa, lee &lt;título&gt;”.
      </p>
      <form onSubmit={(e) => void add(e)}>
        <p>
          <label>Título <input required value={form.title} onChange={set('title')} /></label>{' '}
          <label>Autor <input value={form.author} onChange={set('author')} /></label>
        </p>
        <p>
          <label>De parte de <input required value={form.by} onChange={set('by')} placeholder="Alejandro" /></label>{' '}
          <label>Hora sugerida <input type="time" value={form.time} onChange={set('time')} /></label>{' '}
          <label>
            Origen{' '}
            <select value={form.source} onChange={set('source')}>
              <option value="AUDIBLE">Audible</option>
              <option value="FREE">Libre</option>
            </select>
          </label>
        </p>
        <p>
          <label>Nota <input value={form.note} onChange={set('note')} placeholder="Mamá, este te va a encantar" size={40} /></label>
        </p>
        <button className="btn" type="submit">Agregar al estante</button>
      </form>
      {error && <p role="alert">{error}</p>}
      <ul>
        {items.map((b) => (
          <li key={b.id}>
            <strong>{b.title}</strong> de {b.suggestedByName}: {STATUS[b.status ?? 'SUGGESTED']}. <em>{b.alexaPhrase}</em>
          </li>
        ))}
      </ul>
    </div>
  );
}
