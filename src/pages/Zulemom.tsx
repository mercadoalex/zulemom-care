import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getClient } from '../lib/client';
import IncomingCall from '../components/IncomingCall';
import { phoneEnabled } from '../lib/phone';
import { alexaPhrase, appliesOn, mxNow, startingText, type RoutineLike } from '../../amplify/functions/shared/tv';
import { hhmm } from '../lib/time';
import { createRecognition, playUrl, speakText, stopAudio } from '../lib/voice';

type Elder = { id: string; name: string };
type Phase = 'idle' | 'listening' | 'thinking' | 'playing';
type Suggestion = { id: string; title: string; suggestedByName: string; suggestedForTime?: string | null };

/**
 * Pantalla de tableta junto a la cama: botones gigantes, texto enorme, casi sin UI.
 * Voz: Web Speech API (texto como respaldo) -> voiceBrain -> Polly. Audios de la familia con <audio>.
 */
export default function Zulemom() {
  const client = getClient();
  const [elders, setElders] = useState<Elder[]>([]);
  const [elderId, setElderId] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState('Toque el botón y hable.');
  const [typed, setTyped] = useState('');
  // Demo mode only: type phrases even when the browser can speak (handy for demos and recordings).
  const [typing, setTyping] = useState(false);
  const unlocked = useRef(false); // el navegador solo permite audio tras un toque
  const announced = useRef(new Set<string>());
  const hasSpeech = useRef(createRecognition() !== null);

  useEffect(() => {
    client.models.Elder.list().then(({ data }) => {
      setElders(data);
      if (data[0]) setElderId(data[0].id);
    });
  }, [client]);

  // Al abrir: avisar (en texto) si hay un mensaje nuevo de la familia.
  useEffect(() => {
    if (!elderId) return;
    client.models.FamilyVoice.listFamilyVoiceByElderId({ elderId }, { filter: { playCount: { eq: 0 } } }).then(({ data }) => {
      const v = data.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      if (v) setMessage(`${v.recordedByName} le mandó un mensaje. Toque “Escuchar a mi familia”.`);
    });
  }, [client, elderId]);

  const say = useCallback(async (text: string) => {
    setMessage(text);
    if (unlocked.current) await speakText(text);
  }, []);

  const send = useCallback(
    async (utterance: string) => {
      if (!elderId || !utterance.trim()) return;
      setPhase('thinking');
      try {
        const { data, errors } = await client.mutations.voiceBrain({ elderId, utterance, channel: 'web', locale: 'es-MX' });
        if (errors?.length || !data) throw new Error('voiceBrain falló');
        await say(data.replyText);
        const play = data.actions.find((a) => a?.type === 'PLAY_AUDIO' && a.url);
        if (play?.url) {
          setPhase('playing');
          if (unlocked.current) await playUrl(play.url);
        }
      } catch {
        await say('Perdón, no pude hacerlo. Inténtelo otra vez.');
      } finally {
        setPhase('idle');
      }
    },
    [client, elderId, say],
  );

  const unlock = () => {
    unlocked.current = true;
  };

  const onTalk = () => {
    unlock();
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

  const onFamily = () => {
    unlock();
    void send('quiero oír a mi familia');
  };

  const onStop = () => {
    stopAudio();
    setPhase('idle');
    setMessage('Listo. Aquí estoy.');
  };

  // Recordatorios proactivos: dosis PENDING en la hora actual y libro sugerido a su hora.
  useEffect(() => {
    if (!elderId) return;
    const check = async () => {
      const now = Date.now();
      const { data } = await client.models.DoseEvent.listDoseEventByElderIdAndScheduledAt(
        { elderId, scheduledAt: { between: [new Date(now - 30 * 60_000).toISOString(), new Date(now + 5 * 60_000).toISOString()] } },
        { filter: { status: { eq: 'PENDING' } } },
      );
      const due = data.find((d) => !announced.current.has(d.id));
      if (due) {
        announced.current.add(due.id);
        const med = (await client.models.Medication.get({ id: due.medicationId })).data;
        await say(`Es hora de su pastilla${med ? `, ${med.name}` : ''}. Cuando la tome, toque el botón y diga: ya la tomé.`);
        return;
      }

      const { data: books } = await client.models.BookSuggestion.listBookSuggestionByElderId({ elderId }, { filter: { status: { eq: 'SUGGESTED' } } });
      const nowWindow = new Set([0, 1, 2, 3, 4].map((k) => hhmm(new Date(Date.now() - k * 60_000)))); // America/Mexico_City
      // Programa de tele a su hora: se anuncia en texto enorme (y en voz si ya hubo un primer toque).
      const { data: routines } = await client.models.TvRoutine.listTvRoutineByElderId({ elderId });
      const today = mxNow();
      const show = (routines as RoutineLike[]).find(
        (r) =>
          r.id &&
          r.active !== false &&
          r.scheduledTime &&
          nowWindow.has(r.scheduledTime) &&
          appliesOn(r, today.weekday) &&
          !announced.current.has(`${r.id}@${today.ymd}`),
      );
      if (show) {
        announced.current.add(`${show.id}@${today.ymd}`);
        await say(`${startingText(show.category)}. Diga: ${alexaPhrase(show.phrase)}`);
        return;
      }

      const book = (books as Suggestion[]).find((b) => b.suggestedForTime && nowWindow.has(b.suggestedForTime) && !announced.current.has(b.id));
      if (book) {
        announced.current.add(book.id);
        await say(`${book.suggestedByName} le recomendó ${book.title}. Para escucharlo, diga: Alexa, lee ${book.title}.`);
      }
    };
    void check();
    const t = setInterval(() => void check(), 60_000);
    return () => clearInterval(t);
  }, [client, elderId, say]);

  const busy = phase !== 'idle' || !elderId;

  return (
    <main className="zulemom" aria-live="polite">
      <p className="z-message">{message}</p>

      <div className="z-buttons">
        {phase === 'playing' ? (
          <button type="button" className="z-wide" onClick={onStop}>
            Parar
          </button>
        ) : (
          <button type="button" className="z-wide" onClick={onFamily} disabled={busy}>
            Escuchar a mi familia
          </button>
        )}

        {hasSpeech.current && !typing ? (
          <button type="button" className="z-talk" onClick={onTalk} disabled={busy}>
            {phase === 'listening' ? 'Escuchando' : phase === 'thinking' ? 'Pensando' : 'Hablar'}
          </button>
        ) : (
          <form
            className="z-form"
            onSubmit={(e) => {
              e.preventDefault();
              unlock();
              void send(typed);
              setTyped('');
            }}
          >
            <label htmlFor="z-text">Escriba aquí</label>
            <input id="z-text" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
            <button type="submit" className="z-wide" disabled={busy}>
              Enviar
            </button>
          </form>
        )}
      </div>

      {elders.length > 1 && (
        <label className="z-select">
          Persona
          <select value={elderId} onChange={(e) => setElderId(e.target.value)}>
            {elders.map((e) => (
              <option key={e.id} value={e.id}>{e.name}</option>
            ))}
          </select>
        </label>
      )}
      {elders.length === 0 && <p className="z-small">Aún no hay una persona registrada. Pida ayuda a su familia.</p>}
      {phoneEnabled && elderId && <IncomingCall elderId={elderId} />}
      {__DEMO__ && hasSpeech.current && (
        <button type="button" className="z-small z-toggle" onClick={() => setTyping((t) => !t)}>
          {typing ? 'Usar la voz' : 'Escribir una frase'}
        </button>
      )}
      <Link className="z-exit" to="/familia">Salir</Link>
    </main>
  );
}
