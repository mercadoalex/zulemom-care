import { useRef, useState } from 'react';
import { getClient } from '../lib/client';
import { friendlyError } from '../lib/friendlyError';
import { useT } from '../lib/i18n';
import { PhotoError, preparePhoto } from '../lib/photo';
import { uploadUserFile } from '../lib/storage';
import { useConfirm } from '../lib/confirm';

/**
 * Foto de una medicina (la caja o la pastilla), en Medicinas. Se prepara igual que las fotos de la familia (se endereza,
 * se reduce y pierde la ubicación GPS), se sube a medication-photos/ y media-url la liga a la medicina.
 */
export default function MedicationPhoto({ medicationId, name, url, canEdit, onChange }: { medicationId: string; name: string; url?: string; canEdit: boolean; onChange: () => void }) {
  const client = getClient();
  const { t } = useT();
  const ask = useConfirm();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  async function upload(file: File) {
    setBusy(true);
    setStatus(t('Subiendo la foto…', 'Uploading the photo…'));
    try {
      const { blob } = await preparePhoto(file);
      const key = await uploadUserFile('medication-photos', `${medicationId}-${crypto.randomUUID()}.jpg`, blob, 'image/jpeg');
      const { errors } = await client.mutations.setMedicationPhoto({ medicationId, s3Key: key });
      if (errors?.length) throw new Error(errors[0].message);
      setStatus(t('Foto guardada.', 'Photo saved.'));
      onChange();
    } catch (err) {
      const code = err instanceof PhotoError ? err.code : null;
      setStatus(
        code === 'unsupported-format'
          ? t('Este navegador no puede leer ese formato (las fotos HEIC del iPhone solo se abren en Safari).', 'This browser cannot read that format (iPhone HEIC photos only open in Safari).')
          : code === 'too-big'
            ? t('La foto pesa más de 40 MB.', 'The photo is larger than 40 MB.')
            : code === 'not-an-image'
              ? t('Ese archivo no es una foto.', 'That file is not a photo.')
              : `${t('No se pudo subir la foto', 'Could not upload the photo')}: ${friendlyError(err instanceof Error ? err.message : String(err), t)}`,
      );
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  async function remove() {
    if (!(await ask({ title: t(`¿Quitar la foto de ${name}?`, `Remove the photo of ${name}?`), body: t('Se borra la foto.', 'The photo is deleted.'), confirmLabel: t('Quitar foto', 'Remove photo'), danger: true, irreversible: true }))) return;
    setBusy(true);
    const { errors } = await client.mutations.removeMedicationPhoto({ medicationId });
    setBusy(false);
    if (errors?.length) return setStatus(`${t('No se pudo quitar', 'Could not remove it')}: ${friendlyError(errors[0].message, t)}`);
    setStatus(t('Foto quitada.', 'Photo removed.'));
    onChange();
  }

  if (!url && !canEdit) return null;
  return (
    <div className="med-photo">
      {url ? (
        <a href={url} target="_blank" rel="noreferrer" title={t(`Ver la foto de ${name} en grande`, `See the photo of ${name} larger`)}>
          <img src={url} alt={t(`Foto de ${name}`, `Photo of ${name}`)} className="med-thumb" />
        </a>
      ) : (
        <span className="med-thumb med-thumb-empty" aria-hidden="true">{t('Sin foto', 'No photo')}</span>
      )}
      {canEdit && (
        <span className="med-photo-actions">
          <label className={`btn file-btn${busy ? ' is-busy' : ''}`}>
            {url ? t('Cambiar foto', 'Change photo') : t('Agregar foto', 'Add photo')}
            <input ref={input} type="file" accept="image/*" capture="environment" hidden disabled={busy} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
          </label>
          {url && (
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void remove()}>
              {t('Quitar foto', 'Remove photo')}
            </button>
          )}
        </span>
      )}
      {status && <span role="status" className="cfg-hint">{status}</span>}
    </div>
  );
}
