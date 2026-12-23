import { useEffect, useRef, useState } from 'react';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { uploadUserFile } from '../lib/storage';
import { MAX_SECONDS, toMp3 } from '../lib/audio';
import { elderName, type ElderLite } from '../lib/types';
import { playUrl } from '../lib/voice';
import { myIdentity, sameUser } from '../lib/identity';
import { friendlyError } from '../lib/friendlyError';
import { validateVoice, VOICE_LIMITS, type VoiceField } from '../../amplify/functions/shared/media-validation';
import Field from './Field';
import FormStatus, { type Result } from './FormStatus';
import Modal from './Modal';
import SubmitButton from './SubmitButton';
import { useSession } from '../lib/session';
import { useAdmin } from '../lib/useAdmin';
import { useRole } from '../lib/roles';
import { useConfirm } from '../lib/confirm';

type Voice = { id: string; title: string; recordedByName: string; relationship?: string | null; durationSec?: number | null; playCount?: number | null; uploaderIdentity?: string | null; createdAt?: string };
type Stage = 'idle' | 'recording' | 'ready' | 'saving';

/** Graba (MediaRecorder) o sube un audio, lo convierte a MP3 y lo guarda como FamilyVoice. */
export default function VoiceRecorder({ elder }: { elder: ElderLite }) {
  const client = getClient();
  const { t, lang } = useT();
  const ask = useConfirm();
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
  const [result, setResult] = useState<Result>(null);
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<VoiceField | 'audio', string>>>({});
  const [formError, setFormError] = useState('');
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
    setFormError('');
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
      setFormError(t('No se pudo usar el micrófono. Revise el permiso del navegador o suba un archivo.', 'Could not use the microphone. Check the browser permission or upload a file.'));
    }
  }

  function stop() {
    window.clearInterval(timer.current);
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }

  const msg = (e?: { es: string; en: string }) => (e ? (lang === 'en' ? e.en : e.es) : undefined);
  const check = (field: VoiceField) => setErrors((prev) => ({ ...prev, [field]: msg(validateVoice({ name, relationship, message })[field]) }));

  function openForm() {
    setResult(null);
    setErrors({});
    setFormError('');
    setBlob(null);
    setPreviewUrl('');
    setStage('idle');
    if (!name) setName(session.displayName ?? '');
    setOpen(true);
  }

  function close() {
    if (stage === 'saving') return;
    stop();
    setOpen(false);
    setBlob(null);
    setPreviewUrl('');
    setStage('idle');
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (stage === 'saving') return;
    // Primero se valida aquí, antes de enviar: el servidor repite las mismas reglas.
    const found = validateVoice({ name, relationship, message });
    const keys = Object.keys(found) as VoiceField[];
    const noAudio = !blob;
    if (keys.length || noAudio) {
      setErrors({ ...Object.fromEntries(keys.map((k) => [k, msg(found[k])])), ...(noAudio ? { audio: t('Grabe un mensaje o suba un audio.', 'Record a message or upload an audio file.') } : {}) });
      setFormError(t('Revise los campos marcados antes de guardar.', 'Please fix the fields marked before saving.'));
      const first = (['name', 'relationship', 'message'] as VoiceField[]).find((k) => found[k]);
      document.getElementById(first ? `f-voice-${first}` : 'f-voice-audio')?.focus();
      return;
    }
    setFormError('');
    setStage('saving');
    try {
      const mp3 = await toMp3(blob);
      const path = await uploadUserFile('family-voices', `${crypto.randomUUID()}.mp3`, mp3.blob, 'audio/mpeg');
      // El servidor revisa el archivo (MP3, tamaño) y los datos, y lo registra (el título se guarda en español: lo oye ella).
      const res = await client.mutations.addFamilyVoice({ elderId: elder.id, fields: JSON.stringify({ name: name.trim(), relationship: relationship.trim() || null, message: message.trim() || null, durationSec: Math.max(1, Math.round(mp3.durationSec)), s3Key: path }) });
      if (res.errors?.length) throw new Error(res.errors[0].message);
      setResult({ kind: 'ok', text: t(`Guardado. ${elderName(elder)} ya puede escucharlo.`, `Saved. ${elderName(elder)} can listen to it now.`) });
      setBlob(null);
      setPreviewUrl('');
      setMessage('');
      setStage('idle');
      setOpen(false);
      void load();
    } catch (err) {
      setFormError(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(err instanceof Error ? err.message : undefined, t)}`);
      setStage('ready');
    }
  }

  // Borra quien lo grabó o el administrador (el servidor lo vuelve a comprobar y borra también el archivo).
  const canDelete = (v: Voice) => role === 'FAMILY' && (isAdmin || sameUser(v.uploaderIdentity, me));
  async function remove(v: Voice) {
    if (!(await ask({ title: t(`¿Borrar «${v.title}»?`, `Delete “${v.title}”?`), body: t(`${elderName(elder)} ya no podrá escucharlo.`, `${elderName(elder)} will no longer be able to listen to it.`), confirmLabel: t('Borrar mensaje', 'Delete message'), danger: true, irreversible: true }))) return;
    const { errors } = await client.mutations.removeFamilyVoice({ voiceId: v.id });
    if (errors?.length) return setResult({ kind: 'error', text: `${t('No se pudo borrar', 'Could not delete')}: ${friendlyError(errors[0].message, t)}` });
    setResult({ kind: 'ok', text: t('Mensaje borrado.', 'Message deleted.') });
    void load();
  }

  async function listen(v: Voice) {
    const { data, errors } = await client.queries.voiceUrl({ voiceId: v.id });
    if (errors?.length || !data) return setResult({ kind: 'error', text: t('No se pudo obtener el audio', 'Could not get the audio') });
    await playUrl(data).catch(() => setResult({ kind: 'error', text: t('No se pudo reproducir', 'Could not play it') }));
  }

  return (
    <div>
      <p>{t(`Graba un mensaje corto (hasta ${MAX_SECONDS} segundos). Se guarda como MP3.`, `Record a short message (up to ${MAX_SECONDS} seconds). It is saved as MP3.`)}</p>
      {role === 'FAMILY' && <p><button type="button" className="btn" onClick={openForm}>{t('Grabar un mensaje', 'Record a message')}</button></p>}
      <FormStatus result={result} />

      {/* Ventana modal (regla de formularios, .kiro/steering/formularios.md) */}
      <Modal open={open && role === 'FAMILY'} title={t('Mensaje de voz', 'Voice message')} onClose={close} busy={stage === 'saving'}>
        <form onSubmit={(e) => void save(e)} noValidate className="modal-form" aria-label={t('Mensaje de voz', 'Voice message')}>
          <p className="cfg-hint"><span className="req" aria-hidden="true">*</span> {t('Obligatorio.', 'Required.')}</p>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <Field name="voice-name" label={t('Su nombre', 'Your name')} required error={errors.name} hint={t(`Hasta ${VOICE_LIMITS.name} caracteres.`, `Up to ${VOICE_LIMITS.name} characters.`)}>
            {(p) => <input {...p} name="name" value={name} maxLength={VOICE_LIMITS.name} autoComplete="off" placeholder="Sofi" onChange={(e) => setName(e.target.value)} onBlur={() => check('name')} />}
          </Field>
          <Field name="voice-relationship" label={t('Parentesco', 'Relationship')} error={errors.relationship} hint={t('Opcional. Por ejemplo nieta o hijo.', 'Optional. For example granddaughter or son.')}>
            {(p) => <input {...p} name="relationship" value={relationship} maxLength={VOICE_LIMITS.relationship} autoComplete="off" placeholder={t('nieta', 'granddaughter')} onChange={(e) => setRelationship(e.target.value)} onBlur={() => check('relationship')} />}
          </Field>
          <Field name="voice-message" label={t('Nota', 'Note')} error={errors.message} hint={t(`Opcional. Hasta ${VOICE_LIMITS.message} caracteres.`, `Optional. Up to ${VOICE_LIMITS.message} characters.`)}>
            {(p) => <input {...p} name="message" value={message} maxLength={VOICE_LIMITS.message} autoComplete="off" onChange={(e) => setMessage(e.target.value)} onBlur={() => check('message')} />}
          </Field>
          <div className={`field${errors.audio ? ' has-error' : ''}`}>
            <p id="f-voice-audio-label">{t('Mensaje', 'Message')} <span className="req" aria-hidden="true">*</span></p>
            <p>
              {stage !== 'recording' ? (
                <button type="button" id="f-voice-audio" className="btn" onClick={() => void start()} disabled={stage === 'saving'} aria-describedby={errors.audio ? 'f-voice-audio-err' : undefined}>
                  {blob ? t('Grabar de nuevo', 'Record again') : t('Grabar', 'Record')}
                </button>
              ) : (
                <button type="button" id="f-voice-audio" className="btn" onClick={stop}>
                  {t('Parar', 'Stop')} ({seconds} s)
                </button>
              )}{' '}
              <label className="btn file-btn">
                {t('Subir audio', 'Upload audio')}
                <input type="file" accept="audio/*" hidden onChange={(e) => { if (e.target.files?.[0]) { setAudio(e.target.files[0]); setErrors((prev) => ({ ...prev, audio: undefined })); } }} />
              </label>
            </p>
            <p className="field-hint">{t(`Hasta ${MAX_SECONDS} segundos.`, `Up to ${MAX_SECONDS} seconds.`)}</p>
            {previewUrl && <p><audio controls src={previewUrl} aria-label={t('Vista previa del mensaje', 'Message preview')} /></p>}
            {errors.audio && <p id="f-voice-audio-err" className="field-error" role="alert">{errors.audio}</p>}
          </div>
          <div className="modal-actions">
            <SubmitButton busy={stage === 'saving'} busyLabel={t('Convirtiendo y guardando…', 'Converting and saving…')}>{t('Guardar', 'Save')}</SubmitButton>
            <button type="button" className="btn btn-secondary" disabled={stage === 'saving'} onClick={close}>{t('Cancelar', 'Cancel')}</button>
          </div>
        </form>
      </Modal>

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
