import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getClient } from '../lib/client';
import IncomingCall from '../components/IncomingCall';
import { phoneEnabled } from '../lib/phone';
import { alexaPhrase, appliesOn, mxNow, startingText, type RoutineLike } from '../../amplify/functions/shared/tv';
import { hhmm } from '../lib/time';
import { findDoseToAsk } from '../../amplify/functions/shared/dose-ask';
import { createRecognition, playUrl, speakText, stopAudio } from '../lib/voice';

type Elder = { id: string; name: string; displayName?: string | null };
type DoseAsk = { doseIds: string[]; question: string; unclear: number };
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
  const [ask, setAsk] = useState<DoseAsk | null>(null);
  const askRef = useRef<DoseAsk | null>(null);
  askRef.current = ask;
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

  /** Escucha la respuesta a la pregunta de la pastilla. Si el navegador no deja iniciar el micrófono, quedan los botones. */
  const listenForDose = useCallback(
    (answer: (utterance: string) => void) => {
      const rec = createRecognition();
      if (!rec || !unlocked.current) return;
      let got = false;
      rec.onresult = (e) => {
        got = true;
        answer(e.results[0][0].transcript);
      };
      rec.onerror = () => undefined;
      rec.onend = () => {
        if (!got) setPhase((p) => (p === 'listening' ? 'idle' : p));
      };
      try {
        setPhase('listening');
        rec.start();
      } catch {
        setPhase('idle');
      }
    },
    [],
  );

  /** Respuesta (hablada o con un botón) a "¿ya se tomó su pastilla?": voiceBrain la interpreta y la registra. */
  const answerDose = useCallback(
    async (utterance: string) => {
      const cur = askRef.current;
      if (!cur || !elderId) return;
      setPhase('thinking');
      try {
        const { data, errors } = await client.mutations.voiceBrain({
          elderId,
          utterance,
          channel: 'web',
          locale: 'es-MX',
          doseIds: cur.doseIds,
          unclearCount: cur.unclear,
        });
        if (errors?.length || !data) throw new Error('voiceBrain falló');
        const reask = data.actions.some((a) => a?.type === 'DOSE_REASK');
        if (reask) {
          const next = { ...cur, unclear: cur.unclear + 1 };
          askRef.current = next;
          setAsk(next);
          await say(data.replyText);
          listenForDose((u) => void answerDose(u));
          return;
        }
        setAsk(null);
        await say(data.replyText);
      } catch {
        await say('Perdón, no pude anotarlo. Toque el botón otra vez.');
      } finally {
        setPhase((p) => (p === 'listening' ? p : 'idle'));
      }
    },
    [client, elderId, say, listenForDose],
  );

  const onDoseButton = (utterance: string) => {
    unlock();
    stopAudio();
    void answerDose(utterance);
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
      // Pastilla: de 5 min antes a 60 min después de la hora, sin insistir (ver shared/dose-confirm.ts).
      const elder = elders.find((e) => e.id === elderId);
      const found = elder ? await findDoseToAsk(client, elder) : null;
      if (!found) {
        if (askRef.current) setAsk(null); // alguien más la registró, o se acabó la ventana
      } else {
        const key = `${found.doseIds.join(',')}:${found.snoozeCount}`;
        if (!announced.current.has(key)) {
          announced.current.add(key);
          const next = { doseIds: found.doseIds, question: found.question, unclear: 0 };
          askRef.current = next;
          setAsk(next);
          await say(found.question);
          listenForDose((u) => void answerDose(u));
        }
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
  }, [client, elderId, elders, say, listenForDose, answerDose]);

  const busy = phase !== 'idle' || !elderId;

  return (
    <main className="zulemom" aria-live="polite">
      <p className="z-message">{message}</p>

      {ask && (
        <div className="z-buttons z-dose" role="group" aria-label="Su pastilla">
          <button type="button" className="z-wide z-yes" onClick={() => onDoseButton('sí, ya me la tomé')} disabled={phase === 'thinking'}>
            Sí, ya me la tomé
          </button>
          <button type="button" className="z-wide" onClick={() => onDoseButton('todavía no')} disabled={phase === 'thinking'}>
            Todavía no
          </button>
        </div>
      )}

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
