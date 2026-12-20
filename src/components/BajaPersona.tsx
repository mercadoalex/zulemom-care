import { useState } from 'react';
import { type BajaReason } from '../../amplify/functions/remove-elder/logic';
import { CONFIRM_PHRASE, isConfirmed } from '../../amplify/functions/shared/confirm';
import { getClient } from '../lib/client';
import { exportCircleData, type ExportResult } from '../lib/exportData';
import { friendlyError } from '../lib/friendlyError';
import { useT } from '../lib/i18n';
import { elderName, type ElderLite } from '../lib/types';
import Icon from './Icon';
import Modal from './Modal';
import SubmitButton from './SubmitButton';

const REASONS: BajaReason[] = ['DECEASED', 'NO_LONGER_NEEDS_CARE', 'OTHER'];

/**
 * "Dar de baja" a una persona (Configuración › Personas, solo el administrador). Reemplaza al antiguo "Quitar".
 * Paso 1: el motivo. Paso 2: se avisa qué se borra, se ofrece bajar una copia (ZIP) de esa persona y se confirma escribiendo
 * "Si entiendo". Se borra todo lo suyo (removeElder) y queda anotado en el historial. No se puede deshacer.
 */
export default function BajaPersona({ elder, open, onClose, onDone }: { elder: ElderLite; open: boolean; onClose: () => void; onDone: () => void }) {
  const { t, lang } = useT();
  const client = getClient();
  const name = elderName(elder);
  const [step, setStep] = useState<1 | 2>(1);
  const [reason, setReason] = useState<BajaReason | ''>('');
  const [reasonError, setReasonError] = useState('');
  const [copy, setCopy] = useState<ExportResult | null>(null);
  const [exporting, setExporting] = useState('');
  const [skipCopy, setSkipCopy] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setStep(1);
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
    setStep(2);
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
      const res = await client.mutations.removeElder({ elderId: elder.id, reason, confirm: text });
      if (res.errors?.length) return setError(`${t('No se pudo dar de baja', 'Could not remove')}: ${friendlyError(res.errors[0].message, t)} ${t('Puede intentarlo de nuevo.', 'You can try again.')}`);
      reset();
      onDone();
    } catch (err) {
      setError(`${t('No se pudo dar de baja', 'Could not remove')}: ${friendlyError(err instanceof Error ? err.message : undefined, t)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} title={t(`Dar de baja a ${name}`, `Remove ${name}`)} onClose={close} busy={busy || !!exporting}>
      {step === 1 ? (
        <form onSubmit={next} noValidate className="modal-form" aria-label={t('Motivo de la baja', 'Reason for the removal')}>
          <p className="cfg-hint"><span className="req" aria-hidden="true">*</span> {t('Obligatorio.', 'Required.')}</p>
          <fieldset className={`baja-reasons${reasonError ? ' has-error' : ''}`} aria-describedby={reasonError ? 'baja-reason-err' : undefined}>
            <legend>{t('¿Cuál es el motivo?', 'What is the reason?')} <span className="req" aria-hidden="true">*</span></legend>
            {REASONS.map((r) => (
              <label key={r} className="baja-reason">
                <input type="radio" name="baja-reason" value={r} checked={reason === r} onChange={() => { setReason(r); setReasonError(''); }} />
                <span>{lang === 'en' ? { DECEASED: 'She passed away', NO_LONGER_NEEDS_CARE: 'She no longer needs care at home (moved, recovered…)', OTHER: 'Another reason' }[r] : { DECEASED: 'Falleció', NO_LONGER_NEEDS_CARE: 'Ya no necesita cuidado en casa (se mudó, se recuperó…)', OTHER: 'Otro motivo' }[r]}</span>
              </label>
            ))}
            {reasonError && <p id="baja-reason-err" className="field-error" role="alert">{reasonError}</p>}
          </fieldset>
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
      ) : (
        <form onSubmit={remove} noValidate className="modal-form" aria-label={t('Confirmar la baja', 'Confirm the removal')}>
          <p>
            <strong>{t(`Se borrará a ${name} con todo lo suyo y ya no estará disponible en la aplicación:`, `${name} will be deleted with everything about her and will no longer be available in the app:`)}</strong>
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
            <button type="button" className="btn btn-secondary" disabled={busy || !!exporting} onClick={() => setStep(1)}>{t('Atrás', 'Back')}</button>
            <button type="button" className="btn btn-secondary" disabled={busy || !!exporting} onClick={close}>{t('Cancelar', 'Cancel')}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
