import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { classifyCall } from '../../amplify/functions/voice-brain/callIntent';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { pick, type Address } from '../../amplify/functions/shared/address';
import { createPhoneClient, voiceHangupEnabled, type PhoneClient } from '../lib/phone';
import { createRecognition, speakText } from '../lib/voice';

type Stage = 'off' | 'ready' | 'asking' | 'connected';
type Who = { name: string; relationship?: string | null; known: boolean; number: string };

const LISTEN_MS = 20_000; // sin respuesta en ~20 s: se rechaza

/** Escucha una frase hasta `ms` milisegundos. Devuelve el texto, o null si hubo silencio. */
function listenOnce(ms: number): Promise<string | null> {
  return new Promise((resolve) => {
    const rec = createRecognition();
    if (!rec) return resolve(null);
    const timer = window.setTimeout(() => {
      rec.stop();
      resolve(null);
    }, ms);
    rec.onresult = (e) => {
      window.clearTimeout(timer);
      resolve(e.results[0][0].transcript);
    };
    rec.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    rec.start();
  });
}

/**
 * Llamada entrante en la tableta. NO contesta sola: anuncia quién llama y espera "contesta" por voz
 * (o el botón gigante). Sin respuesta, se rechaza y Asterisk la desvía (teléfono normal o buzón).
 */
/** `onActiveChange`: avisa cuando suena o hay una llamada en curso (el modo Zulemom quita las fotos). */
export default function IncomingCall({ elderId, onActiveChange, address = 'TU' }: { elderId: string; onActiveChange?: (active: boolean) => void; address?: Address }) {
  const client = getClient();
  const { t } = useT();
  const u = useMemo(() => pick(address), [address]);
  const phone = useRef<PhoneClient | null>(null);
  const flow = useRef(0); // invalida escuchas de llamadas anteriores
  const startedAt = useRef(0);
  const answered = useRef(false);
  const who = useRef<Who>({ name: '', known: false, number: '' });
  const [stage, setStage] = useState<Stage>('off');
  useEffect(() => {
    onActiveChange?.(stage === 'asking' || stage === 'connected');
  }, [stage, onActiveChange]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [seconds, setSeconds] = useState(0);

  const log = useCallback(
    (status: 'ANSWERED' | 'DECLINED' | 'MISSED', durationSec: number) =>
      client.mutations
        .logCall({ elderId, direction: 'IN', fromNumber: who.current.number, status, startedAt: new Date(startedAt.current).toISOString(), durationSec })
        .catch(() => undefined),
    [client, elderId],
  );

  const answerNow = useCallback(async () => {
    flow.current++;
    answered.current = true;
    await phone.current?.answer();
    startedAt.current = Date.now();
    setSeconds(0);
    setStage('connected');
    setText(who.current.known ? who.current.name : 'Llamada');
  }, []);

  const declineNow = useCallback(async () => {
    flow.current++;
    await phone.current?.decline();
  }, []);

  const handleIncoming = useCallback(
    async (number: string) => {
      const my = ++flow.current;
      answered.current = false;
      startedAt.current = Date.now();
      who.current = { name: '', known: false, number };
      setStage('asking');
      setText(u('Te llaman', 'Le llaman'));

      let policy = 'RING_TABLET_UNKNOWN';
      try {
        const { data } = await client.queries.resolveCaller({ elderId, phone: number });
        if (data) {
          policy = data.policy;
          who.current = { name: data.name ?? '', relationship: data.relationship, known: data.known, number };
        }
      } catch {
        // sin red: se anuncia como desconocido
      }
      if (policy === 'DIVERT') return void phone.current?.decline();

      const w = who.current;
      const phrase = w.known
        ? u(`Te llama ${w.name}${w.relationship ? `, tu ${w.relationship}` : ''}. ¿Quieres contestar?`, `Le llama ${w.name}${w.relationship ? `, su ${w.relationship}` : ''}. ¿Quiere contestar?`)
        : u('Te llama un número desconocido. ¿Quieres contestar?', 'Le llama un número desconocido. ¿Quiere contestar?');
      setText(phrase);
      await speakText(phrase); // resuelve al terminar: así el micrófono no oye al propio altavoz
      const deadline = Date.now() + LISTEN_MS;
      while (flow.current === my && Date.now() < deadline) {
        const heard = await listenOnce(deadline - Date.now());
        if (flow.current !== my) return;
        const intent = heard ? classifyCall(heard, 'incoming_call') : undefined;
        if (intent === 'ANSWER_CALL') return void answerNow();
        if (intent === 'DECLINE_CALL') return void declineNow();
      }
      if (flow.current === my) void declineNow(); // silencio: rechazar es lo seguro
    },
    [client, elderId, answerNow, declineNow, u],
  );

  const activate = async () => {
    setError('');
    try {
      // Pide el permiso del micrófono con un toque (los navegadores lo exigen).
      (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop());
      const p = createPhoneClient();
      if (!p) return setError(t(u('Falta configurar el teléfono de esta tableta. Pídele ayuda a tu familia.', 'Falta configurar el teléfono de esta tableta. Pida ayuda a su familia.'), 'This tablet\'s phone is not set up yet. Ask your family for help.'));
      phone.current = p;
      p.onIncoming((i) => void handleIncoming(i.fromNumber));
      p.onEnded((reason) => {
        flow.current++;
        const dur = answered.current ? Math.round((Date.now() - startedAt.current) / 1000) : 0;
        void log(answered.current ? 'ANSWERED' : reason === 'declined' ? 'DECLINED' : 'MISSED', dur);
        answered.current = false;
        setStage('ready');
        setText('');
      });
      await p.start();
      setStage('ready');
    } catch (e) {
      setError(e instanceof Error ? e.message : t('No se pudo conectar el teléfono', 'Could not connect the phone'));
    }
  };

  // Cronómetro de la llamada.
  useEffect(() => {
    if (stage !== 'connected') return;
    const t = setInterval(() => setSeconds(Math.round((Date.now() - startedAt.current) / 1000)), 1000);
    return () => clearInterval(t);
  }, [stage]);

  // Colgar por voz: opcional y apagado por defecto (ver config.ts).
  useEffect(() => {
    if (stage !== 'connected' || !voiceHangupEnabled) return;
    let alive = true;
    (async () => {
      while (alive) {
        const heard = await listenOnce(30_000);
        if (alive && heard && classifyCall(heard, 'in_call') === 'HANG_UP') void phone.current?.hangup();
      }
    })();
    return () => {
      alive = false;
    };
  }, [stage]);

  useEffect(() => () => void phone.current?.stop(), []);

  if (stage === 'off') {
    return (
      <div className="call-activate">
        <button type="button" className="z-wide" onClick={() => void activate()}>
          {t('Activar llamadas', 'Turn on calls')}
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
    );
  }
  if (stage === 'ready') return <p className="z-small">{t('Teléfono listo', 'Phone ready')}</p>;

  return (
    <div className="call-screen" role="alertdialog" aria-live="assertive" aria-label={t('Llamada', 'Call')}>
      <p className="call-text">{text}</p>
      {stage === 'asking' && (
        <div className="call-buttons">
          <button type="button" className="call-yes" onClick={() => void answerNow()}>
            {t('Contestar', 'Answer')}
          </button>
          <button type="button" className="call-no" onClick={() => void declineNow()}>
            {t('No contestar', "Don't answer")}
          </button>
        </div>
      )}
      {stage === 'connected' && (
        <>
          <p className="call-timer">
            {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}
          </p>
          <button type="button" className="call-no" onClick={() => void phone.current?.hangup()}>
            {t('Colgar', 'Hang up')}
          </button>
        </>
      )}
    </div>
  );
}
