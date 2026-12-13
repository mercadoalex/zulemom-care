import { useRef, useState } from 'react';
import { getClient } from '../lib/client';
import { PhotoError, preparePhoto } from '../lib/photo';
import { uploadUserFile } from '../lib/storage';

/**
 * Foto de una medicina (la caja o la pastilla), en Medicinas. Se prepara igual que las fotos de la familia (se endereza,
 * se reduce y pierde la ubicación GPS), se sube a medication-photos/ y media-url la liga a la medicina.
 */
export default function MedicationPhoto({ medicationId, name, url, canEdit, onChange }: { medicationId: string; name: string; url?: string; canEdit: boolean; onChange: () => void }) {
  const client = getClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  async function upload(file: File) {
    setBusy(true);
    setStatus('Subiendo la foto…');
    try {
      const { blob } = await preparePhoto(file);
      const key = await uploadUserFile('medication-photos', `${medicationId}-${crypto.randomUUID()}.jpg`, blob, 'image/jpeg');
      const { errors } = await client.mutations.setMedicationPhoto({ medicationId, s3Key: key });
      if (errors?.length) throw new Error(errors[0].message);
      setStatus('Foto guardada.');
      onChange();
    } catch (err) {
      const code = err instanceof PhotoError ? err.code : null;
      setStatus(
        code === 'unsupported-format'
          ? 'Este navegador no puede leer ese formato (las fotos HEIC del iPhone solo se abren en Safari).'
          : code === 'too-big'
            ? 'La foto pesa más de 40 MB.'
            : code === 'not-an-image'
              ? 'Ese archivo no es una foto.'
              : `No se pudo subir la foto: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  async function remove() {
    if (!window.confirm(`¿Quitar la foto de ${name}?`)) return;
    setBusy(true);
    const { errors } = await client.mutations.removeMedicationPhoto({ medicationId });
    setBusy(false);
    if (errors?.length) return setStatus(`No se pudo quitar: ${errors[0].message}`);
    setStatus('Foto quitada.');
    onChange();
  }

  if (!url && !canEdit) return null;
  return (
    <div className="med-photo">
      {url ? (
        <a href={url} target="_blank" rel="noreferrer" title={`Ver la foto de ${name} en grande`}>
          <img src={url} alt={`Foto de ${name}`} className="med-thumb" />
        </a>
      ) : (
        <span className="med-thumb med-thumb-empty" aria-hidden="true">Sin foto</span>
      )}
      {canEdit && (
        <span className="med-photo-actions">
          <label className={`btn file-btn${busy ? ' is-busy' : ''}`}>
            {url ? 'Cambiar foto' : 'Agregar foto'}
            <input ref={input} type="file" accept="image/*" capture="environment" hidden disabled={busy} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
          </label>
          {url && (
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void remove()}>
              Quitar foto
            </button>
          )}
        </span>
      )}
      {status && <span role="status" className="cfg-hint">{status}</span>}
    </div>
  );
}
