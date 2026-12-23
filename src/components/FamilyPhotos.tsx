import { useCallback, useEffect, useRef, useState } from 'react';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { myIdentity } from '../lib/identity';
import { PhotoError, preparePhoto } from '../lib/photo';
import { useSession } from '../lib/session';
import { uploadUserFile } from '../lib/storage';
import { elderName, type ElderLite } from '../lib/types';
import type { PhotoView } from '../../amplify/functions/media-url/logic';
import { friendlyError } from '../lib/friendlyError';
import { PHOTO_LIMITS, validatePhoto } from '../../amplify/functions/shared/media-validation';
import Field from './Field';
import FormStatus, { type Result } from './FormStatus';
import Icon from './Icon';
import Modal from './Modal';
import SubmitButton from './SubmitButton';
import { useConfirm } from '../lib/confirm';

const parse = <T,>(d: unknown): T => (typeof d === 'string' ? JSON.parse(d) : d) as T;

/**
 * "Fotos de la familia" (/familia). Cualquiera de la familia sube fotos con un pie ("Sofi, tu nieta"); salen en la
 * tableta del modo Zulemom como salvapantallas. Cada quien borra las suyas y el administrador cualquiera (lo comprueba
 * removeFamilyPhoto en el servidor). La cuidadora solo las ve.
 */
export default function FamilyPhotos({ elder, canEdit }: { elder: ElderLite; canEdit: boolean }) {
  const client = getClient();
  const session = useSession();
  const { t, lang } = useT();
  const ask = useConfirm();
  const [photos, setPhotos] = useState<PhotoView[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [fileError, setFileError] = useState('');
  const [captionError, setCaptionError] = useState('');
  const [formError, setFormError] = useState('');
  const [result, setResult] = useState<Result>(null);
  // Fotos recién subidas que el servidor todavía no devuelve: la lista por índice tarda un instante en ponerse al día.
  const [pending, setPending] = useState<PhotoView[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const who = elderName(elder);

  // `version` sube después de subir una foto para volver a pedir la lista.
  const [version, setVersion] = useState(0);
  const load = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    let alive = true;
    client.queries.familyPhotos({ elderId: elder.id }).then(({ data, errors }) => {
      if (!alive) return;
      if (errors?.length) setResult({ kind: 'error', text: `${t('No se pudieron cargar las fotos', 'Could not load the photos')}: ${friendlyError(errors[0].message, t)}` });
      else {
        const fresh = parse<PhotoView[]>(data) ?? [];
        setPhotos(fresh);
        // Las que ya llegaron del servidor dejan de ser "pendientes".
        setPending((xs) => xs.filter((x) => !fresh.some((f) => f.id === x.id)));
      }
    });
    return () => {
      alive = false;
    };
  }, [client, elder.id, t, version]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  function openForm() {
    setResult(null);
    setFileError('');
    setCaptionError('');
    setFormError('');
    setOpen(true);
  }

  function pick(f: File | undefined) {
    setFormError('');
    if (!f) return;
    if (!f.type.startsWith('image/') && !/\.(heic|heif)$/i.test(f.name)) {
      setFile(null);
      setPreview('');
      return setFileError(t('Ese archivo no es una foto.', 'That file is not a photo.'));
    }
    setFileError('');
    setFile(f);
    setPreview(URL.createObjectURL(f));
  }

  function reset() {
    setFile(null);
    setPreview('');
    setCaption('');
    if (input.current) input.current.value = '';
  }

  const close = () => {
    if (busy) return;
    setOpen(false);
    reset();
  };

  const captionMsg = (c: string) => {
    const e = validatePhoto({ caption: c }).caption;
    return e ? (lang === 'en' ? e.en : e.es) : '';
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    // Primero se valida aquí, antes de enviar: el servidor repite las mismas reglas.
    const fe = file ? '' : t('Elija una foto.', 'Choose a photo.');
    const ce = captionMsg(caption);
    setFileError(fe);
    setCaptionError(ce);
    if (fe || ce) {
      setFormError(t('Revise el campo marcado antes de subir.', 'Please fix the field marked before uploading.'));
      document.getElementById(fe ? 'f-photo-file' : 'f-photo-caption')?.focus();
      return;
    }
    setFormError('');
    setBusy(true);
    try {
      const identity = await myIdentity(session);
      if (!identity) throw new Error(t('No se encontró su sesión.', 'Your session was not found.'));
      const { blob, width, height } = await preparePhoto(file as File);
      const key = await uploadUserFile('family-photos', `${crypto.randomUUID()}.jpg`, blob, 'image/jpeg');
      // El servidor revisa el archivo (JPEG, tamaño), el pie y el límite, y lo registra.
      const res = await client.mutations.addFamilyPhoto({ elderId: elder.id, s3Key: key, caption: caption.trim() || null, uploadedByName: session.displayName ?? t('Familia', 'Family'), width, height });
      if (res.errors?.length) throw new Error(res.errors[0].message);
      const createdId = (parse<{ id?: string }>(res.data) ?? {}).id;
      // Se muestra de inmediato con la foto local; después se reemplaza por la del servidor (con reintentos, porque el índice tarda).
      if (createdId) {
        const local = URL.createObjectURL(blob);
        setPending((xs) => [{ id: createdId, url: local, caption: caption.trim() || null, uploadedByName: session.displayName ?? t('Familia', 'Family'), createdAt: new Date().toISOString(), width, height, canDelete: true }, ...xs]);
      }
      reset();
      setOpen(false);
      setResult({ kind: 'ok', text: t(`Listo. ${who} la verá en su tableta.`, `Done. ${who} will see it on the tablet.`) });
      void load();
      for (const ms of [1500, 4000, 9000]) setTimeout(load, ms);
    } catch (err) {
      const code = err instanceof PhotoError ? err.code : null;
      const msg =
        code === 'unsupported-format'
          ? t('Este navegador no puede leer ese formato (las fotos HEIC del iPhone solo se abren en Safari). Ábrala en Safari, o en el iPhone elija Ajustes › Cámara › Formatos › "Más compatible" para que se guarden como JPG.', "This browser can't read that format (iPhone HEIC photos only open in Safari). Use Safari, or on the iPhone choose Settings › Camera › Formats › \"Most Compatible\" to save them as JPG.")
          : code === 'too-big'
            ? t('La foto pesa más de 40 MB. Elija otra o recórtela.', 'The photo is larger than 40 MB. Pick another or crop it.')
            : code === 'not-an-image'
              ? t('Ese archivo no es una foto.', 'That file is not a photo.')
              : `${t('No se pudo subir la foto', 'Could not upload the photo')}: ${friendlyError(err instanceof Error ? err.message : String(err), t)}`;
      console.error('FamilyPhotos: no se pudo subir', err);
      setFormError(msg);
    } finally {
      setBusy(false);
    }
  }

  async function remove(p: PhotoView) {
    if (!(await ask({ title: t('¿Quitar esta foto?', 'Remove this photo?'), body: t('Ya no saldrá en la tableta.', 'It will no longer show on the tablet.'), confirmLabel: t('Quitar foto', 'Remove photo'), danger: true, irreversible: true }))) return;
    const { errors } = await client.mutations.removeFamilyPhoto({ photoId: p.id });
    if (errors?.length) return setResult({ kind: 'error', text: `${t('No se pudo quitar', 'Could not remove it')}: ${friendlyError(errors[0].message, t)}` });
    setPhotos((xs) => xs.filter((x) => x.id !== p.id));
    setPending((xs) => xs.filter((x) => x.id !== p.id));
    setResult({ kind: 'ok', text: t('Foto quitada.', 'Photo removed.') });
  }

  // Primero las recién subidas (aún sin confirmar por el servidor), luego las demás.
  const all = [...pending.filter((x) => !photos.some((f) => f.id === x.id)), ...photos];

  return (
    <div className="photos">
      <p className="photos-intro">
        {t(
          `Cuando nadie usa la tableta, ${who} ve estas fotos en pantalla completa, con el pie en letra grande. Un toque las quita. Nunca tapan una pregunta de pastilla, una llamada ni el botón de URGENCIA.`,
          `When nobody is using the tablet, ${who} sees these photos full screen, with the caption in large type. One tap dismisses them. They never cover a pill question, a call or the URGENCY button.`,
        )}
      </p>

      {!canEdit && (
        <p className="cfg-hint">{t('Las fotos las sube la familia. Con esta cuenta solo se ven.', 'Photos are uploaded by family members. With this account you can only view them.')}</p>
      )}
      {canEdit && (
        <p>
          <button type="button" className="ui-btn ui-btn-primary" onClick={openForm}>
            <Icon name="upload" size={20} /> {t('Subir una foto', 'Upload a photo')}
          </button>
        </p>
      )}
      <FormStatus result={result} />
      {/* Ventana modal (regla de formularios, .kiro/steering/formularios.md) */}
      <Modal open={open && canEdit} title={t('Subir una foto', 'Upload a photo')} onClose={close} busy={busy}>
        <form onSubmit={(e) => void save(e)} noValidate className="modal-form" aria-label={t('Subir una foto', 'Upload a photo')}>
          <p className="cfg-hint"><span className="req" aria-hidden="true">*</span> {t('Obligatorio.', 'Required.')}</p>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          {preview && <img className="photo-preview" src={preview} alt={t('Vista previa de la foto elegida', 'Preview of the chosen photo')} style={{ maxWidth: '100%', maxHeight: 240, objectFit: 'contain' }} />}
          <Field name="photo-file" label={file ? t('Cambiar la foto', 'Change photo') : t('Foto', 'Photo')} required error={fileError || undefined} hint={t('Se reduce de tamaño y se le quita la ubicación antes de subirla.', 'It is resized and its location data removed before upload.')}>
            {(p) => <input {...p} ref={input} type="file" name="photo" accept="image/*,.heic,.heif" onChange={(e) => pick(e.target.files?.[0])} />}
          </Field>
          <Field name="photo-caption" label={t('¿Quién sale? (pie de foto)', "Who's in it? (caption)")} error={captionError || undefined} hint={t(`Opcional. Hasta ${PHOTO_LIMITS.caption} caracteres. Sale en letra grande en la tableta.`, `Optional. Up to ${PHOTO_LIMITS.caption} characters. It shows in large type on the tablet.`)}>
            {(p) => <input {...p} name="caption" value={caption} maxLength={PHOTO_LIMITS.caption} autoComplete="off" placeholder={t('Sofi, tu nieta, en su graduación', 'Sofi, your granddaughter, at her graduation')} onChange={(e) => setCaption(e.target.value)} onBlur={() => setCaptionError(captionMsg(caption))} />}
          </Field>
          <div className="modal-actions">
            <SubmitButton busy={busy} busyLabel={t('Subiendo…', 'Uploading…')}>{t('Subir foto', 'Upload photo')}</SubmitButton>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={close}>{t('Cancelar', 'Cancel')}</button>
          </div>
        </form>
      </Modal>

      {all.length === 0 ? (
        <p className="empty">{t('Todavía no hay fotos. Suba la primera: a la tableta le hace mucho bien.', 'No photos yet. Upload the first one.')}</p>
      ) : (
        <ul className="photo-grid">
          {all.map((p) => (
            <li key={p.id}>
              <figure>
                <img src={p.url} alt={p.caption ?? t('Foto de la familia', 'Family photo')} loading="lazy" />
                <figcaption>
                  <strong>{p.caption || t('Sin pie de foto', 'No caption')}</strong>
                  <span>{t('Subió', 'By')} {p.uploadedByName}</span>
                </figcaption>
              </figure>
              {p.canDelete && (
                <button type="button" className="photo-del" onClick={() => void remove(p)} aria-label={t(`Quitar la foto ${p.caption ?? ''}`, `Remove photo ${p.caption ?? ''}`)}>
                  <Icon name="trash" size={20} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
