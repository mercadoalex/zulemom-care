import { useState } from 'react';
import type { PhotoView } from '../../amplify/functions/media-url/logic';
import { MEMORIAL_LIMITS, validateMemorial, type MemorialErrors } from '../../amplify/functions/shared/memorial-validation';
import Field from './Field';
import { BAJA_REASON_CHOICES, type BajaReason } from '../../amplify/functions/remove-elder/logic';
import { BAJA_NOTE_MAX, bajaNoteError } from '../../amplify/functions/shared/baja-validation';
import { CONFIRM_PHRASE, isConfirmed } from '../../amplify/functions/shared/confirm';
import { getClient } from '../lib/client';
import { exportCircleData, type ExportResult } from '../lib/exportData';
import { friendlyError } from '../lib/friendlyError';
import { useT } from '../lib/i18n';
import { elderName, type ElderLite } from '../lib/types';
import Icon from './Icon';
import Modal from './Modal';
import SubmitButton from './SubmitButton';

const REASONS: readonly BajaReason[] = BAJA_REASON_CHOICES;
const REASON_LABEL: Partial<Record<BajaReason, { es: string; en: string }>> = {
  DECEASED: { es: 'Falleció', en: 'She passed away' },
  RECOVERED: { es: 'Se recuperó o ya no necesita ayuda', en: 'She recovered or no longer needs help' },
  MOVED_TO_RESIDENCE: { es: 'Se mudó a una residencia o casa hogar', en: 'She moved to a residence or nursing home' },
  ANOTHER_CAREGIVER: { es: 'Ahora la cuida otra persona o familia', en: 'She is now cared for by another person or family' },
  OTHER: { es: 'Otro motivo', en: 'Another reason' },
};

/**
 * "Dar de baja" a una persona (Configuración › Personas, solo el administrador). Reemplaza al antiguo "Quitar".
 * Paso 1: el motivo. Paso 2: se avisa qué se borra, se ofrece bajar una copia (ZIP) de esa persona y se confirma escribiendo
 * "Si entiendo". Se borra todo lo suyo (removeElder) y queda anotado en el historial. No se puede deshacer.
 */
export default function BajaPersona({ elder, isLast = false, open, onClose, onDone }: { elder: ElderLite; isLast?: boolean; open: boolean; onClose: () => void; onDone: (memorialId?: string) => void }) {
  const { t, lang } = useT();
  const client = getClient();
  const name = elderName(elder);
  const [step, setStep] = useState<'reason' | 'memorial' | 'confirm'>('reason');
  // Memorial (solo si falleció): se crea ANTES de la baja porque la baja borra todo lo suyo.
  const [makeMemorial, setMakeMemorial] = useState(true);
  const [deathDate, setDeathDate] = useState('');
  const [message, setMessage] = useState('');
  const [photoIds, setPhotoIds] = useState<string[]>([]);
  const [photos, setPhotos] = useState<PhotoView[] | null>(null);
  const [memErrors, setMemErrors] = useState<MemorialErrors>({});
  const [memorialId, setMemorialId] = useState('');
  const [reason, setReason] = useState<BajaReason | ''>('');
  // Solo con "Otro motivo": unas palabras opcionales que ayudan a mejorar. Queda en el historial del círculo.
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [copy, setCopy] = useState<ExportResult | null>(null);
  const [exporting, setExporting] = useState('');
  const [skipCopy, setSkipCopy] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setStep('reason');
    setMakeMemorial(true);
    setDeathDate('');
    setMessage('');
    setPhotoIds([]);
    setPhotos(null);
    setMemErrors({});
    setMemorialId('');
    setReason('');
    setReasonError('');
    setCopy(null);
    setExporting('');
    setSkipCopy(false);
    setText('');
    setError('');
  };
  const close = () => {
    if (busy || exporting) return;
    reset();
    onClose();
  };

  function next(e: React.FormEvent) {
    e.preventDefault();
    if (!reason) return setReasonError(t('Elija el motivo de la baja.', 'Choose the reason for the removal.'));
    setReasonError('');
    const bad = reason === 'OTHER' ? bajaNoteError(note) : null;
    if (bad) return setNoteError(lang === 'en' ? bad.en : bad.es);
    setNoteError('');
    if (reason === 'DECEASED') return void openMemorial();
    setStep('confirm');
  }

  async function openMemorial() {
    setStep('memorial');
    if (photos) return;
    try {
      const { data } = await client.queries.familyPhotos({ elderId: elder.id });
      setPhotos((typeof data === 'string' ? JSON.parse(data) : (data as PhotoView[] | null)) ?? []);
    } catch {
      setPhotos([]);
    }
  }

  const msg = (e?: { es: string; en: string }) => (e ? (lang === 'en' ? e.en : e.es) : '');
  const memInput = () => ({ deathDate, message, photoCount: photoIds.length, birthYear: elder.birthYear ?? null });

  function memNext(e: React.FormEvent) {
    e.preventDefault();
    if (makeMemorial) {
      const found = validateMemorial(memInput());
      if (Object.keys(found).length) {
        setMemErrors(found);
        return document.getElementById(found.deathDate ? 'f-deathDate' : found.message ? 'f-message' : 'f-photos')?.focus();
      }
    }
    setMemErrors({});
    setStep('confirm');
  }

  async function download() {
    setError('');
    setExporting(t('Reuniendo la información…', 'Gathering the information…'));
    try {
      const r = await exportCircleData(elder.careCircleId, lang, (p) =>
        setExporting(p.step === 'datos' ? t(`Reuniendo los datos… ${p.done} de ${p.total}`, `Gathering the data… ${p.done} of ${p.total}`) : t(`Bajando fotos y voces… ${p.done} de ${p.total}`, `Downloading photos and voices… ${p.done} of ${p.total}`)),
        { elderId: elder.id },
      );
      setCopy(r);
    } catch (err) {
      setError(`${t('No se pudo armar la copia', 'Could not build the copy')}: ${friendlyError(err instanceof Error ? err.message : undefined, t)}`);
    } finally {
      setExporting('');
    }
  }

  async function remove(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !reason) return;
    // Primero se valida aquí, antes de enviar: el servidor vuelve a comprobar el motivo y la frase.
    if (!copy && !skipCopy) return setError(t('Descargue la copia o marque que continúa sin ella.', 'Download the copy or check that you continue without it.'));
    if (!isConfirmed(text)) return setError(t(`Escriba la frase "${CONFIRM_PHRASE}" para confirmar.`, `Type the phrase "${CONFIRM_PHRASE}" to confirm.`));
    setError('');
    setBusy(true);
    try {
      // Primero el memorial (copia las fotos elegidas); si falla, no se borra nada.
      let createdId = memorialId;
      if (reason === 'DECEASED' && makeMemorial && !memorialId) {
        const m = await client.mutations.buildMemorial({ elderId: elder.id, deathDate: deathDate || null, message: message.trim() || null, photoIds });
        if (m.errors?.length) return setError(`${t('No se pudo crear el memorial. No se borró nada', 'Could not create the memorial. Nothing was deleted')}: ${friendlyError(m.errors[0].message, t)}`);
        const made = (typeof m.data === 'string' ? JSON.parse(m.data) : m.data) as { id?: string } | null;
        createdId = made?.id ?? 'ok';
        setMemorialId(createdId);
      }
      const res = await client.mutations.removeElder({ elderId: elder.id, reason, ...(reason === 'OTHER' && note.trim() ? { note: note.trim() } : {}), confirm: text });
      if (res.errors?.length) return setError(`${t('No se pudo dar de baja', 'Could not remove')}: ${friendlyError(res.errors[0].message, t)} ${t('Puede intentarlo de nuevo.', 'You can try again.')}`);
      reset();
      onDone(createdId && createdId !== 'ok' ? createdId : undefined);
    } catch (err) {
      setError(`${t('No se pudo dar de baja', 'Could not remove')}: ${friendlyError(err instanceof Error ? err.message : undefined, t)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} title={t(`Dar de baja a ${name}`, `Remove ${name}`)} onClose={close} busy={busy || !!exporting}>
      {step === 'reason' ? (
        <form onSubmit={next} noValidate className="modal-form" aria-label={t('Motivo de la baja', 'Reason for the removal')}>
          <p className="cfg-hint"><span className="req" aria-hidden="true">*</span> {t('Obligatorio.', 'Required.')}</p>
          <fieldset className={`baja-reasons${reasonError ? ' has-error' : ''}`} aria-describedby={reasonError ? 'baja-reason-err' : undefined}>
            <legend>{t('¿Cuál es el motivo?', 'What is the reason?')} <span className="req" aria-hidden="true">*</span></legend>
            {REASONS.map((r) => (
              <label key={r} className="baja-reason">
                <input type="radio" name="baja-reason" value={r} checked={reason === r} onChange={() => { setReason(r); setReasonError(''); }} />
                <span>{lang === 'en' ? REASON_LABEL[r]?.en : REASON_LABEL[r]?.es}</span>
              </label>
            ))}
            {reasonError && <p id="baja-reason-err" className="field-error" role="alert">{reasonError}</p>}
          </fieldset>
          {reason === 'OTHER' && (
            <div className={`field${noteError ? ' has-error' : ''}`}>
              <label htmlFor="f-baja-note">{t('Si quiere contarnos, nos ayuda a mejorar (opcional)', 'If you would like to tell us, it helps us improve (optional)')}</label>
              <textarea id="f-baja-note" name="note" rows={3} maxLength={BAJA_NOTE_MAX} value={note} aria-invalid={!!noteError} aria-describedby={noteError ? 'f-baja-note-err f-baja-note-hint' : 'f-baja-note-hint'} onChange={(e) => { setNote(e.target.value); if (noteError) setNoteError(''); }} />
              <p id="f-baja-note-hint" className="field-hint">{t(`Hasta ${BAJA_NOTE_MAX} caracteres (${note.length}). Queda en el historial de cambios del círculo, que solo ve la familia. No escriba datos de salud de otras personas.`, `Up to ${BAJA_NOTE_MAX} characters (${note.length}). It is kept in the circle's change history, which only the family sees. Do not write health details about other people.`)}</p>
              {noteError && <p id="f-baja-note-err" className="field-error" role="alert">{noteError}</p>}
            </div>
          )}
          {isLast && (
            <p className="cfg-hint" role="note">
              {t(
                'Es la última persona del círculo. Al darla de baja se conservan el equipo, el historial de cambios y los memoriales; después podrá registrar a otra persona en este mismo círculo. Si prefiere cerrarlo todo, use «Eliminar la cuenta» en Administrador.',
                'She is the last person in the circle. Removing her keeps the team, the change history and the memorials; afterwards you can register another person in this same circle. If you prefer to close everything, use “Delete the account” in Admin.',
              )}
            </p>
          )}
          {reason === 'DECEASED' && (
            <p className="baja-condolence" role="note">
              {t(`Lamentamos mucho la pérdida de ${name}. En el siguiente paso podrá descargar una copia de toda su información.`, `We are so sorry for the loss of ${name}. In the next step you can download a copy of all of her information.`)}
            </p>
          )}
          <div className="modal-actions">
            <button type="submit" className="btn">{t('Continuar', 'Continue')}</button>
            <button type="button" className="btn btn-secondary" onClick={close}>{t('Cancelar', 'Cancel')}</button>
          </div>
        </form>
      ) : step === 'memorial' ? (
        <form onSubmit={memNext} noValidate className="modal-form" aria-label={t('Memorial', 'Memorial')}>
          <p className="baja-condolence" role="note">{t(`Un memorial es un lugar para recordar a ${name}. Se queda mientras la cuenta esté activa, y la familia puede dejar mensajes. Se crea antes de dar de baja, porque la baja borra todo lo demás.`, `A memorial is a place to remember ${name}. It stays as long as the account is active, and the family can leave messages. It is created before the removal, because the removal deletes everything else.`)}</p>
          <label className="baja-skip">
            <input type="checkbox" checked={makeMemorial} onChange={(e) => setMakeMemorial(e.target.checked)} /> {t('Crear un memorial', 'Create a memorial')}
          </label>
          {makeMemorial && (
            <>
              <Field name="deathDate" label={t('Fecha en que nos dejó', 'Date she left us')} error={msg(memErrors.deathDate)} hint={t('Opcional.', 'Optional.')}>
                {(p) => <input {...p} type="date" name="deathDate" value={deathDate} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDeathDate(e.target.value)} />}
              </Field>
              <Field name="message" label={t('Unas palabras de la familia', 'A few words from the family')} error={msg(memErrors.message)} hint={t(`Opcional. Hasta ${MEMORIAL_LIMITS.message} caracteres (${message.length}).`, `Optional. Up to ${MEMORIAL_LIMITS.message} characters (${message.length}).`)}>
                {(p) => <textarea {...p} name="message" rows={5} maxLength={MEMORIAL_LIMITS.message} value={message} onChange={(e) => setMessage(e.target.value)} />}
              </Field>
              <fieldset className={`baja-photos${memErrors.photos ? ' has-error' : ''}`}>
                <legend>{t(`Fotos (hasta ${MEMORIAL_LIMITS.photos})`, `Photos (up to ${MEMORIAL_LIMITS.photos})`)}</legend>
                <p className="cfg-hint">{t('Elija entre las fotos de la familia. Su foto de perfil se incluye sola, si la tiene.', 'Choose among the family photos. Her profile photo is included automatically, if she has one.')}</p>
                {photos === null ? <p className="cfg-hint"><span className="spin" aria-hidden="true" /> {t('Cargando fotos…', 'Loading photos…')}</p> : photos.length === 0 ? <p className="cfg-hint">{t('No hay fotos de la familia todavía.', 'There are no family photos yet.')}</p> : (
                  <ul className="baja-photo-grid">
                    {photos.map((p) => {
                      const on = photoIds.includes(p.id);
                      return (
                        <li key={p.id}>
                          <label className={on ? 'on' : undefined}>
                            <input id={photoIds[0] === p.id ? 'f-photos' : undefined} type="checkbox" checked={on} onChange={() => setPhotoIds(on ? photoIds.filter((x) => x !== p.id) : [...photoIds, p.id])} />
                            <img src={p.url} alt={p.caption ?? t('Foto de la familia', 'Family photo')} loading="lazy" />
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <p className="cfg-hint">{t(`${photoIds.length} elegidas.`, `${photoIds.length} chosen.`)}</p>
                {memErrors.photos && <p className="field-error" role="alert">{msg(memErrors.photos)}</p>}
              </fieldset>
            </>
          )}
          <div className="modal-actions">
            <button type="submit" className="btn">{t('Continuar', 'Continue')}</button>
            <button type="button" className="btn btn-secondary" onClick={() => setStep('reason')}>{t('Atrás', 'Back')}</button>
            <button type="button" className="btn btn-secondary" onClick={close}>{t('Cancelar', 'Cancel')}</button>
          </div>
        </form>
      ) : (
        <form onSubmit={remove} noValidate className="modal-form" aria-label={t('Confirmar la baja', 'Confirm the removal')}>
          <p>
            <strong>{t(`Se borrará a ${name} con todo lo suyo y ya no estará disponible en la aplicación${reason === 'DECEASED' && makeMemorial ? ' (menos su memorial)' : ''}:`, `${name} will be deleted with everything about her and will no longer be available in the app${reason === 'DECEASED' && makeMemorial ? ' (except her memorial)' : ''}:`)}</strong>
          </p>
          <ul className="baja-list">
            <li>{t('medicinas, tomas, bitácora, presión y peso, cuidados en cama y aseo', 'medications, doses, log, blood pressure and weight, bed care and hygiene')}</li>
            <li>{t('sus fotos y mensajes de voz, las fotos de sus medicinas y su foto de perfil', 'her photos and voice messages, her medication photos and her profile photo')}</li>
            <li>{t('sus alertas, resúmenes, libros, programas de tele y llamadas', 'her alerts, summaries, books, TV schedule and calls')}</li>
          </ul>
          <p className="cfg-hint">{t('No se puede deshacer. Los recordatorios creados dentro de Alexa se quitan desde la app de Alexa. El equipo y las demás personas no se tocan.', 'This cannot be undone. Reminders created inside Alexa are removed from the Alexa app. The team and the other people are not touched.')}</p>

          <div className="baja-copy">
            <p><strong>{t('Antes de continuar, descargue una copia', 'Before you continue, download a copy')}</strong></p>
            <p className="cfg-hint">{t('Un ZIP con sus datos en tablas que abre Excel, un archivo completo y sus fotos y voces.', 'A ZIP with her data in tables that Excel opens, a complete file, and her photos and voices.')}</p>
            <button type="button" className="btn" disabled={!!exporting || busy} onClick={() => void download()}>
              {exporting ? <><span className="spin" aria-hidden="true" /> {t('Preparando…', 'Preparing…')}</> : <><Icon name="upload" size={18} /> {copy ? t('Descargar otra vez', 'Download again') : t('Descargar la copia (ZIP)', 'Download the copy (ZIP)')}</>}
            </button>
            {exporting && <p role="status" aria-live="polite" className="cfg-hint">{exporting}</p>}
            {copy && <p role="status" className="team-status">✓ {t(`Copia descargada: ${copy.fileName}.`, `Copy downloaded: ${copy.fileName}.`)}{copy.failed.length > 0 && ` ${t(`${copy.failed.length} archivos no se pudieron bajar.`, `${copy.failed.length} files could not be downloaded.`)}`}</p>}
            {!copy && (
              <label className="baja-skip">
                <input type="checkbox" checked={skipCopy} onChange={(e) => setSkipCopy(e.target.checked)} /> {t('Continúo sin descargar la copia', 'I continue without downloading the copy')}
              </label>
            )}
          </div>

          {error && <p className="form-error" role="alert">{error}</p>}
          <label className="cfg-field">
            <span className="cfg-label">{t(`Para confirmar, escriba: ${CONFIRM_PHRASE}`, `To confirm, type: ${CONFIRM_PHRASE}`)} <span className="req" aria-hidden="true">*</span></span>
            <input value={text} disabled={busy} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} placeholder={CONFIRM_PHRASE} onChange={(e) => setText(e.target.value)} onPaste={(e) => e.preventDefault()} onDrop={(e) => e.preventDefault()} />
          </label>
          <div className="modal-actions">
            <SubmitButton danger busy={busy} busyLabel={t('Dando de baja…', 'Removing…')}>{t(`Dar de baja a ${name}`, `Remove ${name}`)}</SubmitButton>
            <button type="button" className="btn btn-secondary" disabled={busy || !!exporting} onClick={() => setStep(reason === 'DECEASED' ? 'memorial' : 'reason')}>{t('Atrás', 'Back')}</button>
            <button type="button" className="btn btn-secondary" disabled={busy || !!exporting} onClick={close}>{t('Cancelar', 'Cancel')}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
