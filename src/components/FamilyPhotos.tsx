import { useCallback, useEffect, useRef, useState } from 'react';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { myIdentity } from '../lib/identity';
import { PhotoError, preparePhoto } from '../lib/photo';
import { useSession } from '../lib/session';
import { uploadUserFile } from '../lib/storage';
import { elderName, membersOf, type ElderLite } from '../lib/types';
import type { PhotoView } from '../../amplify/functions/media-url/logic';
import Icon from './Icon';

const parse = <T,>(d: unknown): T => (typeof d === 'string' ? JSON.parse(d) : d) as T;

/**
 * "Fotos de la familia" (/familia). Cualquiera de la familia sube fotos con un pie ("Sofi, tu nieta"); salen en la
 * tableta del modo Zulemom como salvapantallas. Cada quien borra las suyas y el administrador cualquiera (lo comprueba
 * removeFamilyPhoto en el servidor). La cuidadora solo las ve.
 */
export default function FamilyPhotos({ elder, canEdit }: { elder: ElderLite; canEdit: boolean }) {
  const client = getClient();
  const session = useSession();
  const { t } = useT();
  const [photos, setPhotos] = useState<PhotoView[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const who = elderName(elder);

  // `version` sube después de subir una foto para volver a pedir la lista.
  const [version, setVersion] = useState(0);
  const load = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    let alive = true;
    client.queries.familyPhotos({ elderId: elder.id }).then(({ data, errors }) => {
      if (!alive) return;
      if (errors?.length) setStatus(`${t('No se pudieron cargar las fotos', 'Could not load the photos')}: ${errors[0].message}`);
      else setPhotos(parse<PhotoView[]>(data) ?? []);
    });
    return () => {
      alive = false;
    };
  }, [client, elder.id, t, version]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  function pick(f: File | undefined) {
    setStatus('');
    if (!f) return;
    if (!f.type.startsWith('image/') && !/\.(heic|heif)$/i.test(f.name)) return setStatus(t('Ese archivo no es una foto.', 'That file is not a photo.'));
    setFile(f);
    setPreview(URL.createObjectURL(f));
  }

  function reset() {
    setFile(null);
    setPreview('');
    setCaption('');
    if (input.current) input.current.value = '';
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setStatus(t('Subiendo la foto…', 'Uploading the photo…'));
    try {
      const identity = await myIdentity(session);
      if (!identity) throw new Error(t('No se encontró su sesión.', 'Your session was not found.'));
      const { blob, width, height } = await preparePhoto(file);
      const key = await uploadUserFile('family-photos', `${crypto.randomUUID()}.jpg`, blob, 'image/jpeg');
      const { errors } = await client.models.FamilyPhoto.create({
        ...membersOf(elder),
        s3Key: key,
        caption: caption.trim() || null,
        uploadedByName: session.displayName ?? t('Familia', 'Family'),
        uploaderIdentity: identity,
        width,
        height,
      });
      if (errors?.length) throw new Error(errors[0].message);
      reset();
      setStatus(t(`Listo. ${who} la verá en su tableta.`, `Done. ${who} will see it on the tablet.`));
      void load();
    } catch (err) {
      const code = err instanceof PhotoError ? err.code : null;
      const msg =
        code === 'unsupported-format'
          ? t('Este navegador no puede leer ese formato (las fotos HEIC del iPhone solo se abren en Safari). Ábrala en Safari, o en el iPhone elija Ajustes › Cámara › Formatos › "Más compatible" para que se guarden como JPG.', "This browser can't read that format (iPhone HEIC photos only open in Safari). Use Safari, or on the iPhone choose Settings › Camera › Formats › \"Most Compatible\" to save them as JPG.")
          : code === 'too-big'
            ? t('La foto pesa más de 40 MB. Elija otra o recórtela.', 'The photo is larger than 40 MB. Pick another or crop it.')
            : code === 'not-an-image'
              ? t('Ese archivo no es una foto.', 'That file is not a photo.')
              : `${t('No se pudo subir la foto', 'Could not upload the photo')}: ${err instanceof Error ? err.message : String(err)}`;
      console.error('FamilyPhotos: no se pudo subir', err);
      setStatus(msg);
    } finally {
      setBusy(false);
    }
  }

  async function remove(p: PhotoView) {
    if (!window.confirm(t('¿Quitar esta foto? Ya no saldrá en la tableta.', 'Remove this photo? It will no longer show on the tablet.'))) return;
    const { errors } = await client.mutations.removeFamilyPhoto({ photoId: p.id });
    if (errors?.length) return setStatus(`${t('No se pudo quitar', 'Could not remove it')}: ${errors[0].message}`);
    setPhotos((xs) => xs.filter((x) => x.id !== p.id));
    setStatus(t('Foto quitada.', 'Photo removed.'));
  }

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
        <form className="photo-add" onSubmit={save} aria-label={t('Subir una foto', 'Upload a photo')}>
          <label className="photo-drop">
            {preview ? <img src={preview} alt="" /> : <Icon name="image" size={40} />}
            <span>{file ? t('Cambiar la foto', 'Change photo') : t('Elegir una foto', 'Choose a photo')}</span>
            <input ref={input} type="file" accept="image/*,.heic,.heif" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          <div className="photo-add-fields">
            <label>
              {t('¿Quién sale? (pie de foto)', "Who's in it? (caption)")}
              <input value={caption} maxLength={80} onChange={(e) => setCaption(e.target.value)} placeholder={t('Sofi, tu nieta, en su graduación', 'Sofi, your granddaughter, at her graduation')} />
            </label>
            <p className="cfg-hint">{t('Se reduce de tamaño y se le quita la ubicación antes de subirla.', 'It is resized and its location data removed before upload.')}</p>
            <p>
              <button type="submit" className="ui-btn ui-btn-primary" disabled={!file || busy}>
                <Icon name="upload" size={20} /> {busy ? t('Subiendo…', 'Uploading…') : t('Subir foto', 'Upload photo')}
              </button>{' '}
              {file && !busy && (
                <button type="button" className="ui-btn ui-btn-ghost" onClick={reset}>
                  {t('Cancelar', 'Cancel')}
                </button>
              )}
            </p>
          </div>
        </form>
      )}

      {photos.length === 0 ? (
        <p className="empty">{t('Todavía no hay fotos. Suba la primera: a la tableta le hace mucho bien.', 'No photos yet. Upload the first one.')}</p>
      ) : (
        <ul className="photo-grid">
          {photos.map((p) => (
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
      <p role="status" aria-live="polite">{status}</p>
    </div>
  );
}
