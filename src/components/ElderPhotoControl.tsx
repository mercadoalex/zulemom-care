import { useRef, useState } from 'react';
import { getClient } from '../lib/client';
import { friendlyError } from '../lib/friendlyError';
import { useT } from '../lib/i18n';
import { PhotoError, preparePhoto } from '../lib/photo';
import { uploadUserFile } from '../lib/storage';
import ElderAvatar from './ElderAvatar';
import FormStatus, { type Result } from './FormStatus';
import { useConfirm } from '../lib/confirm';

/**
 * La foto de la persona, en Datos de la persona. Se prepara igual que las demás (se endereza, se reduce y pierde la
 * ubicación GPS), se sube a elder-photos/ y media-url la liga a la persona (solo el administrador). Muestra progreso y resultado.
 */
export default function ElderPhotoControl({ elderId, name, url, onChange }: { elderId: string; name: string; url?: string; onChange: () => void }) {
  const client = getClient();
  const { t } = useT();
  const ask = useConfirm();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);

  async function upload(file: File) {
    setBusy(true);
    setResult(null);
    try {
      const { blob } = await preparePhoto(file);
      const key = await uploadUserFile('elder-photos', `${elderId}-${crypto.randomUUID()}.jpg`, blob, 'image/jpeg');
      const { errors } = await client.mutations.setElderPhoto({ elderId, s3Key: key });
      if (errors?.length) throw new Error(errors[0].message);
      setResult({ kind: 'ok', text: t('Foto guardada.', 'Photo saved.') });
      onChange();
    } catch (err) {
      const code = err instanceof PhotoError ? err.code : null;
      const text =
        code === 'unsupported-format'
          ? t('Este navegador no puede leer ese formato (las fotos HEIC del iPhone solo se abren en Safari).', 'This browser cannot read that format (iPhone HEIC photos only open in Safari).')
          : code === 'too-big'
            ? t('La foto pesa más de 40 MB.', 'The photo is larger than 40 MB.')
            : code === 'not-an-image'
              ? t('Ese archivo no es una foto.', 'That file is not a photo.')
              : `${t('No se pudo subir la foto', 'Could not upload the photo')}: ${friendlyError(err instanceof Error ? err.message : undefined, t)}`;
      setResult({ kind: 'error', text });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  async function remove() {
    if (!(await ask({ title: t(`¿Quitar la foto de ${name}?`, `Remove the photo of ${name}?`), body: t('Se borra la foto.', 'The photo is deleted.'), confirmLabel: t('Quitar foto', 'Remove photo'), danger: true, irreversible: true }))) return;
    setBusy(true);
    setResult(null);
    const { errors } = await client.mutations.removeElderPhoto({ elderId });
    setBusy(false);
    if (errors?.length) return setResult({ kind: 'error', text: `${t('No se pudo quitar', 'Could not remove it')}: ${friendlyError(errors[0].message, t)}` });
    setResult({ kind: 'ok', text: t('Foto quitada.', 'Photo removed.') });
    onChange();
  }

  return (
    <div className="elder-photo">
      <ElderAvatar name={name} url={url} size={96} />
      <div>
        <p className="cfg-hint">
          {url
            ? t('Así la ven quienes cuidan. Pierde su ubicación GPS antes de subirse.', 'This is how caregivers see her. It loses its GPS location before upload.')
            : t('Con una foto, quien llega a cuidar sabe de antemano a quién va a atender. Es opcional.', 'With a photo, whoever comes to care for her knows in advance who she is. Optional.')}
        </p>
        <span className="elder-photo-actions">
          <label className={`btn file-btn${busy ? ' is-busy' : ''}`}>
            {busy ? <><span className="spin" aria-hidden="true" /> {t('Subiendo…', 'Uploading…')}</> : url ? t('Cambiar foto', 'Change photo') : t('Agregar foto', 'Add photo')}
            <input ref={input} type="file" accept="image/*" hidden disabled={busy} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
          </label>
          {url && (
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void remove()}>
              {t('Quitar foto', 'Remove photo')}
            </button>
          )}
        </span>
        <FormStatus result={result} />
      </div>
    </div>
  );
}
