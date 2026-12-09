import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getClient } from '../lib/client';
import { createRecognition, speakText } from '../lib/voice';

type Elder = { id: string; name: string };
type Phase = 'idle' | 'listening' | 'thinking';

/**
 * Pantalla de tableta junto a la cama: un botón gigante, texto enorme, casi sin UI.
 * Voz: Web Speech API (con texto como respaldo) -> voiceBrain -> Polly.
 */
export default function Zulemom() {
  const client = getClient();
  const [elders, setElders] = useState<Elder[]>([]);
  const [elderId, setElderId] = useState<string>('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState('Toque el botón y hable.');
  const [typed, setTyped] = useState('');
  const unlocked = useRef(false); // el navegador solo permite audio tras un toque
  const announced = useRef(new Set<string>());
  const hasSpeech = useRef(createRecognition() !== null);

  useEffect(() => {
    client.models.Elder.list().then(({ data }) => {
      setElders(data);
      if (data[0]) setElderId(data[0].id);
    });
  }, [client]);

  const say = useCallback(async (text: string) => {
    setMessage(text);
    if (unlocked.current) await speakText(text);
  }, []);

  const send = useCallback(
    async (utterance: string) => {
      if (!elderId || !utterance.trim()) return;
      setPhase('thinking');
      try {
        const { data, errors } = await client.mutations.voiceBrain({
          elderId,
          utterance,
          channel: 'web',
          locale: 'es-MX',
        });
        if (errors?.length || !data) throw new Error('voiceBrain falló');
        await say(data.replyText);
      } catch {
        await say('Perdón, no pude avisar. Inténtelo otra vez.');
      } finally {
        setPhase('idle');
      }
    },
    [client, elderId, say],
  );

  const onTalk = () => {
    unlocked.current = true;
    const rec = createRecognition();
    if (!rec) return;
    setPhase('listening');
    setMessage('La escucho…');
    rec.onresult = (e) => void send(e.results[0][0].transcript);
    rec.onerror = () => {
      setPhase('idle');
      setMessage('No la escuché bien. Toque otra vez.');
    };
    rec.onend = () => setPhase((p) => (p === 'listening' ? 'idle' : p));
    rec.start();
  };

  // Recordatorio proactivo: dosis PENDING en la hora actual.
  useEffect(() => {
    if (!elderId) return;
    const check = async () => {
      const now = Date.now();
      const { data } = await client.models.DoseEvent.listDoseEventByElderIdAndScheduledAt(
        {
          elderId,
          scheduledAt: { between: [new Date(now - 30 * 60_000).toISOString(), new Date(now + 5 * 60_000).toISOString()] },
        },
        { filter: { status: { eq: 'PENDING' } } },
      );
      const due = data.find((d) => !announced.current.has(d.id));
      if (!due) return;
      announced.current.add(due.id);
      const med = (await client.models.Medication.get({ id: due.medicationId })).data;
      await say(`Es hora de su pastilla${med ? `, ${med.name}` : ''}. Cuando la tome, toque el botón y diga: ya la tomé.`);
    };
    void check();
    const t = setInterval(() => void check(), 60_000);
    return () => clearInterval(t);
  }, [client, elderId, say]);

  return (
    <main className="zulemom" aria-live="polite">
      <p className="z-message">{message}</p>

      {hasSpeech.current ? (
        <button type="button" className="z-talk" onClick={onTalk} disabled={phase !== 'idle' || !elderId}>
          {phase === 'listening' ? 'Escuchando' : phase === 'thinking' ? 'Pensando' : 'Hablar'}
        </button>
      ) : (
        <form
          className="z-form"
          onSubmit={(e) => {
            e.preventDefault();
            unlocked.current = true;
            void send(typed);
            setTyped('');
          }}
        >
          <label htmlFor="z-text">Escriba aquí</label>
          <input id="z-text" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          <button type="submit" className="z-talk" disabled={phase !== 'idle' || !elderId}>
            Enviar
          </button>
        </form>
      )}

      {elders.length > 1 && (
        <label className="z-select">
          Persona
          <select value={elderId} onChange={(e) => setElderId(e.target.value)}>
            {elders.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {elders.length === 0 && <p className="z-small">Aún no hay una persona registrada. Pida ayuda a su familia.</p>}
      <Link className="z-exit" to="/familia">
        Salir
      </Link>
    </main>
  );
}
