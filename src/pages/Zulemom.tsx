import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getClient } from '../lib/client';
import IncomingCall from '../components/IncomingCall';
import PhotoScreensaver from '../components/PhotoScreensaver';
import type { PhotoView } from '../../amplify/functions/media-url/logic';
import { phoneEnabled } from '../lib/phone';
import { alexaPhrase, appliesOn, mxNow, startingText, type RoutineLike } from '../../amplify/functions/shared/tv';
import { hhmm } from '../lib/time';
import { findDoseToAsk } from '../../amplify/functions/shared/dose-ask';
import { newsOn } from '../../amplify/functions/shared/news';
import { ackSpeech, ackToTell, HELP_ANSWER_SEC } from '../../amplify/functions/shared/help';
import { createRecognition, playUrl, speakText, stopAudio } from '../lib/voice';
import { runAudiobookCommand } from '../lib/audiobook';
import { useWakeLock } from '../lib/wakeLock';
import type { AudiobookCommand } from '../../amplify/functions/shared/alexa-command';
import { elderName, membersOf } from '../lib/types';
import { useElder } from '../lib/useElder';
import { useRole } from '../lib/roles';
import { useT } from '../lib/i18n';
import NewBadge from '../components/NewBadge';
import { newPhotoCount, unheardVoiceCount } from '../../amplify/functions/shared/badges';
import { addressOf, pick } from '../../amplify/functions/shared/address';

/** Segundos de espera antes de avisar, para poder cancelar un toque sin querer. */
const SOS_SECONDS = 5;
/** Sin tocar la tableta este tiempo, salen las fotos de la familia (en el demo, antes, para mostrarlo). */
const IDLE_MS = __DEMO__ ? 20_000 : 2 * 60_000;
/** Las URLs de las fotos vencen en 1 h: se piden de nuevo cada 30 min. */
const PHOTOS_REFRESH_MS = 30 * 60_000;
/** Las noticias del día se vuelven a leer cada 15 min (alguien pudo agregar una). */
const NEWS_REFRESH_MS = 15 * 60_000;
/** Tras un toque, no se vuelve a preguntar por noticias nuevas antes de este tiempo (voice-brain no repite las ya dichas). */
const NEWS_CHECK_MS = 5 * 60_000;
type DoseAsk = { doseIds: string[]; question: string; unclear: number };
type Phase = 'idle' | 'listening' | 'thinking' | 'playing';
type Suggestion = { id: string; title: string; suggestedByName: string; suggestedForTime?: string | null };

/**
 * Pantalla de tableta junto a la cama: botones gigantes, texto enorme, casi sin UI.
 * Voz: Web Speech API (texto como respaldo) -> voiceBrain -> Polly. Audios de la familia con <audio>.
 */
export default function Zulemom() {
  const client = getClient();
  const { t } = useT();
  const { elders, elderId } = useElder();
  // De tú o de usted, según el ajuste de la persona (Configuración › Datos de la persona). u(tú, usted).
  const a = addressOf(elders.find((e) => e.id === elderId));
  const u = useMemo(() => pick(a), [a]);
  const role = useRole();
  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState(t(u('Toca el botón y habla.', 'Toque el botón y hable.'), 'Tap the button and speak.'));
  const [typed, setTyped] = useState('');
  // Demo mode only: type phrases even when the browser can speak (handy for demos and recordings).
  const [typing, setTyping] = useState(false);
  const unlocked = useRef(false); // el navegador solo permite audio tras un toque
  const announced = useRef(new Set<string>());
  const [ask, setAsk] = useState<DoseAsk | null>(null);
  const askRef = useRef<DoseAsk | null>(null);
  askRef.current = ask;
  const hasSpeech = useRef(createRecognition() !== null);
  // Audiolibro de Audible: la tableta le pide al Echo (en voz alta) el libro actual. Solo aparece si la familia marcó uno.
  const [book, setBook] = useState<{ id: string; title: string } | null>(null);
  const [bookBusy, setBookBusy] = useState(false);
  // Pantalla siempre encendida: es la tableta de emergencia junto a la cama.
  const wake = useWakeLock();
  // Botón de Urgencias: cuenta regresiva (cancelable) y luego una Alert URGENT, que dispara el SMS a la familia.
  const [sos, setSos] = useState<number | null>(null);
  // "Necesito ayuda": se le preguntó qué necesita; segundos que quedan antes de tratarlo como urgente.
  const [help, setHelp] = useState<number | null>(null);
  const helpRef = useRef(false);
  const [sosSent, setSosSent] = useState(false);
  // Fotos de la familia como salvapantallas.
  const [photos, setPhotos] = useState<PhotoView[]>([]);
  const [saver, setSaver] = useState(false);
  // Insignias: fotos que ella todavía no ha visto y mensajes de voz que todavía no ha oído.
  const [unheard, setUnheard] = useState(0);
  const [seenAt, setSeenAt] = useState<string | null>(null);
  const [callActive, setCallActive] = useState(false);
  const lastTouch = useRef(0);
  // Noticias de la familia: hay que decirlas en su primera interacción desde las 11:30 (voice-brain lo decide).
  const [todayNews, setTodayNews] = useState(0);
  const newsDue = useRef(false);
  const lastNewsCheck = useRef(0);
  const tellNews = useRef<() => Promise<void>>(async () => {});
  // Lo que nunca debe quedar tapado: pregunta de pastilla, cuenta regresiva de URGENCIA, llamada, voz o audio.
  const important = ask !== null || sos !== null || help !== null || callActive || phase !== 'idle';
  const importantRef = useRef(important);
  useEffect(() => {
    importantRef.current = important;
  }, [important]);

  // Al abrir: avisar (en texto) si hay un mensaje nuevo de la familia.
  useEffect(() => {
    if (!elderId) return;
    client.models.FamilyVoice.listFamilyVoiceByElderId({ elderId }, { filter: { playCount: { eq: 0 } } }).then(({ data }) => {
      const v = data.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      if (v) setMessage(u(`${v.recordedByName} te mandó un mensaje. Toca “Escuchar a mi familia”.`, `${v.recordedByName} le mandó un mensaje. Toque “Escuchar a mi familia”.`));
    });
  }, [client, elderId, u]);

  // Mensajes de voz sin oír: al abrir y cada minuto (no hace falta recargar la tableta cuando llega uno).
  const loadUnheard = useCallback(() => {
    if (!elderId) return;
    client.models.FamilyVoice.listFamilyVoiceByElderId({ elderId }, { filter: { playCount: { eq: 0 } } }).then(({ data }) => setUnheard(unheardVoiceCount(data)));
  }, [client, elderId]);
  useEffect(() => {
    loadUnheard();
    const timer = setInterval(loadUnheard, 60_000);
    return () => clearInterval(timer);
  }, [loadUnheard]);

  // Fotos nuevas: se comparan con la última vez que se mostraron en esta tableta. La primera vez no se marca nada.
  const seenKey = `zc.photosSeenAt.${elderId ?? ''}`;
  const newPhotos = newPhotoCount(photos, seenAt);
  const markSeen = useCallback(() => {
    // Al mostrarse las fotos (ella las pidió o salió el salvapantallas), ya las vio.
    const now = new Date().toISOString();
    try {
      localStorage.setItem(seenKey, now);
    } catch {
      /* sin almacenamiento: la insignia vuelve a aparecer, no pasa nada grave */
    }
    setSeenAt(now);
  }, [seenKey]);
  const markSeenRef = useRef(markSeen);
  useEffect(() => {
    markSeenRef.current = markSeen;
  }, [markSeen]);

  useEffect(() => {
    if (!elderId) return;
    const load = () =>
      client.queries.familyPhotos({ elderId }).then(({ data }) => {
        setPhotos(((typeof data === 'string' ? JSON.parse(data) : data) as PhotoView[] | null) ?? []);
        try {
          let at = localStorage.getItem(seenKey);
          if (!at) {
            at = new Date().toISOString();
            localStorage.setItem(seenKey, at);
          }
          setSeenAt(at);
        } catch {
          setSeenAt(null);
        }
      });
    void load();
    const t = setInterval(() => void load(), PHOTOS_REFRESH_MS);
    return () => clearInterval(t);
  }, [client, elderId, seenKey]);

  // Cualquier toque o tecla reinicia la espera. Cada 5 s se revisa si ya pasó el tiempo y no hay nada importante.
  // Si hay algo importante (la pregunta de la pastilla, una llamada...), las fotos se quitan y la espera vuelve a empezar
  // cuando termina, para no taparle la respuesta en cuanto acaba. Mientras tanto, el render ya no las muestra.
  useEffect(() => {
    const touch = () => {
      lastTouch.current = Date.now();
    };
    // Un toque o una tecla de ella: está despierta. También habilita el audio (el navegador lo exige).
    const interact = () => {
      touch();
      unlocked.current = true;
      if (Date.now() - lastNewsCheck.current >= NEWS_CHECK_MS) newsDue.current = true;
    };
    touch();
    const opts = { capture: true, passive: true } as const;
    window.addEventListener('pointerdown', interact, opts);
    window.addEventListener('keydown', interact, opts);
    const t = setInterval(() => {
      if (importantRef.current) {
        touch();
        setSaver(false);
      } else {
        // Noticias pendientes: solo cuando no hay nada importante (la medicina, una llamada o una voz van primero).
        if (newsDue.current) {
          newsDue.current = false;
          lastNewsCheck.current = Date.now();
          void tellNews.current();
        } else if (Date.now() - lastTouch.current >= IDLE_MS) {
          markSeenRef.current();
          setSaver(true);
        }
      }
    }, 5_000);
    return () => {
      window.removeEventListener('pointerdown', interact, opts);
      window.removeEventListener('keydown', interact, opts);
      clearInterval(t);
    };
  }, []);


  const dismissSaver = () => {
    lastTouch.current = Date.now();
    setSaver(false);
  };

  const say = useCallback(async (text: string) => {
    setMessage(text);
    if (unlocked.current) await speakText(text);
  }, []);

  // Libro actual de Audible (lo marca la familia en Familia › Entretenimiento). Se revisa al abrir y cada minuto.
  useEffect(() => {
    if (!elderId) return;
    const load = () =>
      client.models.BookSuggestion.listBookSuggestionByElderId({ elderId }).then(({ data }) => {
        const cur = data.find((b) => b.isCurrent && b.source === 'AUDIBLE');
        setBook(cur ? { id: cur.id, title: cur.title } : null);
      });
    void load();
    const timer = setInterval(() => void load(), 60_000);
    return () => clearInterval(timer);
  }, [client, elderId]);

  // Pide el libro (o lo pausa) en voz alta junto al Echo. OJO: nada de lo que dice la tableta aquí lleva la palabra "Alexa",
  // salvo la orden misma, para que el Echo no se confunda.
  const runAudiobook = useCallback(
    async (kind: AudiobookCommand, title: string) => {
      unlocked.current = true;
      setBookBusy(true);
      try {
        const verdict = await runAudiobookCommand(kind, title);
        if (kind === 'play' && verdict === 'silent') {
          await say(u('No pude confirmar que empezara tu audiolibro. Si quieres, avísale a tu familia.', 'No pude confirmar que empezara su audiolibro. Si quiere, avísele a su familia.'));
        }
      } catch {
        await say(u('No pude poner tu audiolibro. Inténtalo otra vez.', 'No pude poner su audiolibro. Inténtelo otra vez.'));
      } finally {
        setBookBusy(false);
      }
    },
    [say, u],
  );

  const send = useCallback(
    async (utterance: string) => {
      if (!elderId || !utterance.trim()) return;
      setPhase('thinking');
      const answeringHelp = helpRef.current;
      if (answeringHelp) {
        helpRef.current = false;
        setHelp(null);
      }
      try {
        const { data, errors } = await client.mutations.voiceBrain({ elderId, utterance, channel: 'web', locale: 'es-MX', ...(answeringHelp ? { helpPending: true } : {}) });
        if (errors?.length || !data) throw new Error('voiceBrain falló');
        // "Necesito ayuda": pregunta qué necesita y espera la respuesta (botones o voz) con una cuenta regresiva.
        if (data.actions.some((a) => a?.type === 'HELP_ASK')) {
          helpRef.current = true;
          setHelp(HELP_ANSWER_SEC);
        }
        await say(data.replyText);
        const cmd = data.actions.find((a) => a?.type === 'ALEXA_COMMAND' && a.title);
        if (cmd?.title) await runAudiobook(cmd.detail === 'pause' ? 'pause' : 'play', cmd.title);
        const play = data.actions.find((a) => a?.type === 'PLAY_AUDIO' && a.url);
        if (play?.url) {
          setPhase('playing');
          if (unlocked.current) await playUrl(play.url);
        }
      } catch {
        await say(u('Perdón, no pude hacerlo. Inténtalo otra vez.', 'Perdón, no pude hacerlo. Inténtelo otra vez.'));
      } finally {
        setPhase('idle');
      }
    },
    [client, elderId, say, u, runAudiobook],
  );

  // Noticias del día (para el botón "Noticias de hoy").
  useEffect(() => {
    if (!elderId) return;
    const load = () =>
      client.models.FamilyNews.listFamilyNewsByElderId({ elderId }).then(({ data }) => setTodayNews(newsOn(data, mxNow().ymd).length));
    void load();
    const t = setInterval(() => void load(), NEWS_REFRESH_MS);
    return () => clearInterval(t);
  }, [client, elderId]);

  // Las noticias que no se le han dicho hoy, desde las 11:30. Si no hay, voice-brain contesta vacío y no se dice nada.
  useEffect(() => {
    tellNews.current = async () => {
      if (!elderId) return;
      try {
        const { data } = await client.mutations.voiceBrain({ elderId, utterance: 'noticias de hoy', channel: 'web', locale: 'es-MX', intentHint: 'NEWS_TODAY' });
        if (data?.replyText && !importantRef.current) await say(data.replyText);
      } catch {
        // Sin red: se intenta en la siguiente interacción.
        lastNewsCheck.current = 0;
      }
    };
  }, [client, elderId, say]);

  const unlock = () => {
    unlocked.current = true;
  };

  const onTalk = () => {
    unlock();
    const rec = createRecognition();
    if (!rec) return;
    setPhase('listening');
    setMessage(t(u('Te escucho…', 'La escucho…'), "I'm listening…"));
    rec.onresult = (e) => void send(e.results[0][0].transcript);
    rec.onerror = () => {
      setPhase('idle');
      setMessage(t(u('No te escuché bien. Toca otra vez.', 'No la escuché bien. Toque otra vez.'), "I didn't hear you well. Tap again."));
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

  /** Respuesta (hablada o con un botón) a "¿ya te tomaste tu pastilla?": voiceBrain la interpreta y la registra. */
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
        await say(u('Perdón, no pude anotarlo. Toca el botón otra vez.', 'Perdón, no pude anotarlo. Toque el botón otra vez.'));
      } finally {
        setPhase((p) => (p === 'listening' ? p : 'idle'));
      }
    },
    [client, elderId, say, listenForDose, u],
  );

  const onDoseButton = (utterance: string) => {
    unlock();
    stopAudio();
    void answerDose(utterance);
  };

  const onFamily = () => {
    unlock();
    void send('quiero oír a mi familia').then(loadUnheard);
  };

  const sendSos = useCallback(async () => {
    const elder = elders.find((e) => e.id === elderId);
    if (!elder) return;
    try {
      const { errors } = await client.models.Alert.create({
        ...membersOf(elder),
        severity: 'URGENT',
        reason: `${elderName(elder)} pidió ayuda con el botón de Urgencias.`,
        resolved: false,
        need: 'URGENTE',
        routeTo: 'TODOS', // a la familia y a la cuidadora de turno
      });
      if (errors?.length) throw new Error('Alert.create falló');
      setSosSent(true);
      setTimeout(() => setSosSent(false), 30_000); // evita avisos repetidos por toques seguidos
      await say(u('Ya avisé a tu familia. Quédate tranquila, alguien se va a comunicar pronto.', 'Ya avisé a su familia. Quédese tranquila, alguien se comunicará pronto.'));
    } catch {
      await say(u('No pude avisar a tu familia. Pide ayuda en voz alta o llama a emergencias.', 'No pude avisar a su familia. Pida ayuda en voz alta o llame a emergencias.'));
    } finally {
      setSos(null);
    }
  }, [client, elders, elderId, say, u]);

  useEffect(() => {
    if (sos === null) return;
    // Cuenta SOS_SECONDS..1; al terminar el último segundo se envía el aviso.
    const t = setTimeout(() => (sos <= 1 ? void sendSos() : setSos(sos - 1)), 1000);
    return () => clearTimeout(t);
  }, [sos, sendSos]);

  // Sin respuesta a "¿Qué necesitas?": se trata como urgente (ante la duda, avisar de más).
  useEffect(() => {
    if (help === null) return;
    const t = setTimeout(() => (help <= 1 ? void send('sin respuesta') : setHelp(help - 1)), 1000);
    return () => clearTimeout(t);
  }, [help, send]);
  const onHelpButton = (utterance: string) => {
    unlock();
    void send(utterance);
  };

  // Alguien contestó "Ya voy" en el SMS: se le dice a ella ("Rosa ya viene"). Una vez por aviso (también para Alexa).
  useEffect(() => {
    if (!elderId) return;
    const KEY = 'zc.ack.told';
    const told = (): string[] => {
      try {
        return JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[];
      } catch {
        return [];
      }
    };
    const check = async () => {
      if (importantRef.current) return;
      const { data } = await client.models.Alert.listAlertByElderId({ elderId }, { filter: { ackAt: { attributeExists: true } } });
      const a = ackToTell(data.filter((x) => !told().includes(x.id)), new Date());
      if (!a?.ackByName) return;
      try {
        localStorage.setItem(KEY, JSON.stringify([...told(), a.id].slice(-50)));
      } catch {
        /* sin almacenamiento */
      }
      void client.models.Alert.update({ id: a.id, ackTold: true }).catch(() => undefined); // la cuidadora no puede; no importa
      await say(ackSpeech(a.ackByName));
    };
    void check();
    const t = setInterval(() => void check(), 20_000);
    return () => clearInterval(t);
  }, [client, elderId, say]);

  const onSos = () => {
    unlock();
    stopAudio();
    setSos(SOS_SECONDS);
  };

  const onSosCancel = () => {
    setSos(null);
    setMessage(t('Listo, no avisé a nadie. Aquí estoy.', "Done, I didn't notify anyone. I'm here."));
  };

  const onStop = () => {
    stopAudio();
    setPhase('idle');
    setMessage(t('Listo. Aquí estoy.', "Done. I'm here."));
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
        await say(`${startingText(show.category, a)}. ${u('Di', 'Diga')}: ${alexaPhrase(show.phrase)}`);
        return;
      }

      const book = (books as Suggestion[]).find((b) => b.suggestedForTime && nowWindow.has(b.suggestedForTime) && !announced.current.has(b.id));
      if (book) {
        announced.current.add(book.id);
        await say(u(`${book.suggestedByName} te recomendó ${book.title}. Para escucharlo, di: Alexa, lee ${book.title}.`, `${book.suggestedByName} le recomendó ${book.title}. Para escucharlo, diga: Alexa, lee ${book.title}.`));
      }
    };
    void check();
    const t = setInterval(() => void check(), 60_000);
    return () => clearInterval(t);
  }, [client, elderId, elders, say, listenForDose, answerDose, u, a]);

  const busy = phase !== 'idle' || !elderId;
  const questionOpen = ask !== null || help !== null;

  return (
    <main className={`zulemom${ask !== null || help !== null ? ' has-question' : ''}`} aria-live="polite">
      {/* Misma posición que "Salir" en el resto de la app: arriba a la derecha. */}
      {/* La tableta (cuenta TABLET) no sale de aquí: sin "Salir". */}
      {role !== 'TABLET' && <Link className="z-exit" to="/hoy">{t('Salir', 'Exit')}</Link>}
      {/* Un mensaje largo (varias noticias) baja un poco de tamaño para que "Hablar" no quede fuera de la pantalla. */}
      <p className={message.length > 110 ? 'z-message z-message-long' : 'z-message'}>{message}</p>

      {ask && (
        <div className="z-buttons z-dose" role="group" aria-label={t(u('Tu pastilla', 'Su pastilla'), 'Your pill')}>
          <button type="button" className="z-wide z-yes" onClick={() => onDoseButton('sí, ya me la tomé')} disabled={phase === 'thinking'}>
            {t('Sí, ya me la tomé', 'Yes, I took it')}
          </button>
          <button type="button" className="z-wide" onClick={() => onDoseButton('todavía no')} disabled={phase === 'thinking'}>
            {t('Todavía no', 'Not yet')}
          </button>
        </div>
      )}

      {help !== null && (
        <div className="z-buttons z-dose z-help" role="group" aria-label={t(u('¿Qué necesitas?', '¿Qué necesita?'), 'What do you need?')}>
          <button type="button" className="z-wide z-yes" onClick={() => onHelpButton('necesito algo')} disabled={phase === 'thinking'}>
            {t('Necesito algo', 'I need something')}
          </button>
          <button type="button" className="z-wide" onClick={() => onHelpButton('me siento mal')} disabled={phase === 'thinking'}>
            {t('Me siento mal', 'I feel sick')}
          </button>
          <button type="button" className="z-wide z-urgent" onClick={() => onHelpButton('es urgente')} disabled={phase === 'thinking'}>
            {t('Es urgente', "It's urgent")}
          </button>
          <p className="z-small">{t(u(`Si no me contestas, aviso a tu familia en ${help}…`, `Si no me contesta, aviso a su familia en ${help}…`), `If you don't answer, I'll notify your family in ${help}…`)}</p>
        </div>
      )}

      {/* Mientras hay una pregunta abierta (pastilla o "¿Qué necesita?"), solo se ven sus botones, "Hablar" y URGENCIA:
          así todo cabe en la pantalla sin desplazarla y no hay nada que distraiga de contestar. */}
      {!questionOpen && (
      <>
      {/* Fila de botones secundarios, más bajos: fotos y pedir que la cambien (también por voz: "necesito que me cambien"). */}
      <div className="z-buttons z-secondary">
        {photos.length > 0 && (
          <button type="button" className="z-wide z-photos" onClick={() => { markSeen(); setSaver(true); }} disabled={busy}>
            {t('Ver fotos de mi familia', 'See my family photos')}
            <NewBadge n={newPhotos} label={(n) => t(`${n} fotos nuevas`, `${n} new photos`)} />
          </button>
        )}
        {/* La medicina va primero: mientras se pregunta por una toma, no se ofrecen las noticias. */}
        {todayNews > 0 && !ask && (
          <button type="button" className="z-wide z-news" onClick={() => { unlock(); void send('¿qué hay de nuevo?'); }} disabled={busy}>
            {todayNews === 1 ? t('Noticia de hoy', "Today's news item") : t('Noticias de hoy', "Today's news")}
          </button>
        )}
        {book && !ask && (
          <>
            <button type="button" className="z-wide z-audiobook" onClick={() => void runAudiobook('play', book.title)} disabled={busy || bookBusy}>
              {bookBusy ? t('Un momento…', 'One moment…') : t('Mi audiolibro', 'My audiobook')}
            </button>
            <button type="button" className="z-wide" onClick={() => void runAudiobook('pause', book.title)} disabled={busy || bookBusy}>
              {t('Pausar audiolibro', 'Pause audiobook')}
            </button>
          </>
        )}
        <button type="button" className="z-wide z-change" onClick={() => { unlock(); void send('necesito que me cambien'); }} disabled={busy}>
          {t('Necesito que me cambien', 'I need to be changed')}
        </button>
      </div>

      </>
      )}

      <div className={`z-buttons z-main${questionOpen ? ' is-question' : ''}`}>
        {phase === 'playing' ? (
          <button type="button" className="z-wide" onClick={onStop}>
            {t('Parar', 'Stop')}
          </button>
        ) : (
          !questionOpen && (
            <button type="button" className="z-wide" onClick={onFamily} disabled={busy}>
              {t('Escuchar a mi familia', 'Listen to my family')}
              <NewBadge n={unheard} label={(n) => t(`${n} mensajes nuevos`, `${n} new messages`)} />
            </button>
          )
        )}

        {hasSpeech.current && !typing ? (
          <button type="button" className="z-talk" onClick={onTalk} disabled={busy}>
            {phase === 'listening' ? t('Escuchando', 'Listening') : phase === 'thinking' ? t('Pensando', 'Thinking') : t('Hablar', 'Speak')}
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
            <label htmlFor="z-text">{t(u('Escribe aquí', 'Escriba aquí'), 'Type here')}</label>
            <input id="z-text" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
            <button type="submit" className="z-wide" disabled={busy}>
              {t('Enviar', 'Send')}
            </button>
          </form>
        )}
      </div>

      {sos !== null ? (
        <div className="z-sos-confirm" role="alert">
          <p className="z-sos-count">{t(u(`Avisando a tu familia en ${sos}…`, `Avisando a su familia en ${sos}…`), `Notifying your family in ${sos}…`)}</p>
          <button type="button" className="z-wide z-sos-cancel" onClick={onSosCancel}>
            {t('Cancelar', 'Cancel')}
          </button>
        </div>
      ) : (
        <button type="button" className="z-sos" onClick={onSos} disabled={busy || sosSent}>
          {sosSent ? t(u('Tu familia ya está avisada', 'Su familia ya fue avisada'), 'Your family has been notified') : t('URGENCIA', 'EMERGENCY')}
        </button>
      )}

      {/* Sin menú de persona: la tableta es de UNA persona (la elegida al entrar al modo). Un menú pequeño confunde y, tocado
          por error, le preguntaría por las pastillas de otra persona. Para cambiarla, la familia sale y elige a otra. */}
      {elders.length === 0 && <p className="z-small">{t(u('Aún no hay una persona registrada. Pide ayuda a tu familia.', 'Aún no hay una persona registrada. Pida ayuda a su familia.'), 'No person has been registered yet. Ask your family for help.')}</p>}
      {phoneEnabled && elderId && <IncomingCall elderId={elderId} address={a} onActiveChange={setCallActive} />}
      {saver && !important && photos.length > 0 && <PhotoScreensaver photos={photos} address={a} onDismiss={dismissSaver} />}
      {wake.supported && wake.status === 'off' && (
        <button type="button" className="z-small z-toggle" onClick={() => { unlock(); void wake.request(); }}>
          {t('Toque aquí para mantener la pantalla encendida', 'Tap here to keep the screen on')}
        </button>
      )}
      {__DEMO__ && hasSpeech.current && (
        <button type="button" className="z-small z-toggle" onClick={() => setTyping((t) => !t)}>
          {typing ? t('Usar la voz', 'Use voice') : t('Escribir una frase', 'Type a phrase')}
        </button>
      )}
    </main>
  );
}
