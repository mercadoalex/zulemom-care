import { useEffect, useRef, useState } from 'react';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { uploadUserFile } from '../lib/storage';
import { MAX_SECONDS, toMp3 } from '../lib/audio';
import { elderName, membersOf, type ElderLite } from '../lib/types';
import { playUrl } from '../lib/voice';
import { myIdentity, sameUser } from '../lib/identity';
import { useSession } from '../lib/session';
import { useAdmin } from '../lib/useAdmin';
import { useRole } from '../lib/roles';

type Voice = { id: string; title: string; recordedByName: string; relationship?: string | null; durationSec?: number | null; playCount?: number | null; uploaderIdentity?: string | null; createdAt?: string };
type Stage = 'idle' | 'recording' | 'ready' | 'saving';

/** Graba (MediaRecorder) o sube un audio, lo convierte a MP3 y lo guarda como FamilyVoice. */
export default function VoiceRecorder({ elder }: { elder: ElderLite }) {
  const client = getClient();
  const { t } = useT();
  const session = useSession();
  const role = useRole();
  const { isAdmin } = useAdmin();
  const [me, setMe] = useState<string | null>(null);
  useEffect(() => {
    void myIdentity(session).then((x) => setMe(x ?? null));
  }, [session]);
  const [stage, setStage] = useState<Stage>('idle');
  const [seconds, setSeconds] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [name, setName] = useState('');
  const [relationship, setRelationship] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState('');
  const [voices, setVoices] = useState<Voice[]>([]);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number>(0);

  const load = () =>
    client.models.FamilyVoice.listFamilyVoiceByElderId({ elderId: elder.id }).then(({ data }) => setVoices([...data].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))));
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elder.id]);
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const setAudio = (b: Blob) => {
    setBlob(b);
    setPreviewUrl(URL.createObjectURL(b));
    setStage('ready');
  };

  async function start() {
    setStatus('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setAudio(new Blob(chunks, { type: rec.mimeType }));
      };
      rec.start();
      recorder.current = rec;
      setSeconds(0);
      setStage('recording');
      timer.current = window.setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= MAX_SECONDS) stop();
          return s + 1;
        });
      }, 1000);
    } catch {
      setStatus(t('No se pudo usar el micrófono. Revise el permiso del navegador o suba un archivo.', 'Could not use the microphone. Check the browser permission or upload a file.'));
    }
  }

  function stop() {
    window.clearInterval(timer.current);
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }

  async function save() {
    if (!blob || !name.trim()) {
      setStatus(t('Escriba su nombre y grabe un mensaje.', 'Enter your name and record a message.'));
      return;
    }
    setStage('saving');
    setStatus(t('Convirtiendo y guardando…', 'Converting and saving…'));
    try {
      const mp3 = await toMp3(blob);
      const file = `${crypto.randomUUID()}.mp3`;
      const path = await uploadUserFile('family-voices', file, mp3.blob, 'audio/mpeg');
      const uploaderIdentity = await myIdentity(session);
      const { errors } = await client.models.FamilyVoice.create({
        ...membersOf(elder),
        uploaderIdentity,
        title: `Mensaje de ${name.trim()}`, // se guarda en español: es dato de la casa (lo oye ella), no texto de pantalla
        recordedByName: name.trim(),
        relationship: relationship.trim() || undefined,
        durationSec: mp3.durationSec,
        s3Key: path,
        message: message.trim() || undefined,
        playCount: 0,
      });
      if (errors?.length) throw new Error(errors[0].message);
      setStatus(t(`Guardado. ${elderName(elder)} ya puede escucharlo.`, `Saved. ${elderName(elder)} can listen to it now.`));
      setBlob(null);
      setPreviewUrl('');
      setMessage('');
      setStage('idle');
      void load();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : t('No se pudo guardar', 'Could not save'));
      setStage('ready');
    }
  }

  // Borra quien lo grabó o el administrador (el servidor lo vuelve a comprobar y borra también el archivo).
  const canDelete = (v: Voice) => role === 'FAMILY' && (isAdmin || sameUser(v.uploaderIdentity, me));
  async function remove(v: Voice) {
    if (!window.confirm(t(`¿Borrar «${v.title}»? ${elderName(elder)} ya no podrá escucharlo.`, `Delete “${v.title}”? ${elderName(elder)} will no longer be able to listen to it.`))) return;
    const { errors } = await client.mutations.removeFamilyVoice({ voiceId: v.id });
    if (errors?.length) return setStatus(`${t('No se pudo borrar', 'Could not delete')}: ${errors[0].message}`);
    setStatus(t('Mensaje borrado.', 'Message deleted.'));
    void load();
  }

  async function listen(v: Voice) {
    const { data, errors } = await client.queries.voiceUrl({ voiceId: v.id });
    if (errors?.length || !data) return setStatus(t('No se pudo obtener el audio', 'Could not get the audio'));
    await playUrl(data).catch(() => setStatus(t('No se pudo reproducir', 'Could not play it')));
  }

  return (
    <div>
      <p>{t(`Graba un mensaje corto (hasta ${MAX_SECONDS} segundos). Se guarda como MP3.`, `Record a short message (up to ${MAX_SECONDS} seconds). It is saved as MP3.`)}</p>
      <p>
        <label>
          {t('Su nombre', 'Your name')} <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Sofi', 'Sofi')} />
        </label>{' '}
        <label>
          {t('Parentesco', 'Relationship')} <input value={relationship} onChange={(e) => setRelationship(e.target.value)} placeholder={t('nieta', 'granddaughter')} />
        </label>
      </p>
      <p>
        <label>
          {t('Nota (opcional)', 'Note (optional)')} <input value={message} onChange={(e) => setMessage(e.target.value)} />
        </label>
      </p>
      <p>
        {stage !== 'recording' ? (
          <button type="button" className="btn" onClick={() => void start()} disabled={stage === 'saving'}>
            {t('Grabar', 'Record')}
          </button>
        ) : (
          <button type="button" className="btn" onClick={stop}>
            {t('Parar', 'Stop')} ({seconds} s)
          </button>
        )}{' '}
        <label className="btn file-btn">
          {t('Subir audio', 'Upload audio')}
          <input
            type="file"
            accept="audio/*"
            hidden
            onChange={(e) => e.target.files?.[0] && setAudio(e.target.files[0])}
          />
        </label>
      </p>
      {previewUrl && (
        <p>
          <audio controls src={previewUrl} />{' '}
          <button type="button" className="btn" onClick={() => void save()} disabled={stage === 'saving'}>
            {t('Guardar', 'Save')}
          </button>
        </p>
      )}
      <p role="status">{status}</p>

      <h3>{t('Mensajes guardados', 'Saved messages')}</h3>
      {voices.length === 0 && <p className="empty">{t('Todavía no hay mensajes.', 'No messages yet.')}</p>}
      <ul>
        {voices.map((v) => (
          <li key={v.id}>
            {v.title}
            {v.relationship ? ` (${v.relationship})` : ''}, {v.durationSec ?? '?'} s, {t(`escuchado ${v.playCount ?? 0} veces`, `played ${v.playCount ?? 0} times`)}{' '}
            <button type="button" className="btn" onClick={() => void listen(v)}>
              {t('Escuchar', 'Listen')}
            </button>{' '}
            {canDelete(v) && (
              <button type="button" className="btn btn-secondary" onClick={() => void remove(v)}>
                {t('Borrar', 'Delete')}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
