import { useState } from 'react';
import { getClient } from '../lib/client';
import { friendlyError } from '../lib/friendlyError';
import { useT } from '../lib/i18n';
import { useSession } from '../lib/session';
import { type ElderLite } from '../lib/types';
import { CONFIRM_PHRASE, isConfirmed } from '../../amplify/functions/shared/confirm';
import Icon from './Icon';

type Totals = { records: number; files: number; accounts: number };

/**
 * "Eliminar la cuenta y todos los datos" (Configuración › Administrador, solo el administrador). Borra el círculo completo:
 * todas las personas con su historial, el equipo, los avisos, los archivos y las cuentas de acceso. No se puede deshacer.
 * Para evitar accidentes hay que ESCRIBIR "Si entiendo" (no se puede pegar) y tocar el botón rojo. El servidor vuelve a
 * comprobar la frase (deleteCircle). Si no alcanza en el tiempo de AppSync, la pantalla repite hasta que termine.
 */
export default function DeleteAccount({ elder }: { elder: ElderLite }) {
  const { t } = useT();
  const client = getClient();
  const session = useSession();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [done, setDone] = useState<Totals | null>(null);
  const ready = isConfirmed(text) && !busy;

  async function remove() {
    setBusy(true);
    setStatus(t('Eliminando… no cierre esta ventana.', 'Deleting… do not close this window.'));
    const totals: Totals = { records: 0, files: 0, accounts: 0 };
    try {
      // Cada llamada trabaja unos 20 s y dice si terminó; se repite hasta que `done` sea verdadero.
      for (let round = 0; round < 60; round++) {
        const res = await client.mutations.deleteCircle({ careCircleId: elder.careCircleId, confirm: text });
        if (res.errors?.length) throw new Error(res.errors[0].message);
        const r = (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as { done?: boolean; deletedRecords?: number; deletedFiles?: number; deletedAccounts?: number } | null;
        totals.records += r?.deletedRecords ?? 0;
        totals.files += r?.deletedFiles ?? 0;
        totals.accounts += r?.deletedAccounts ?? 0;
        setStatus(t(`Eliminando… ${totals.records} registros y ${totals.files} archivos hasta ahora.`, `Deleting… ${totals.records} records and ${totals.files} files so far.`));
        if (r?.done) return setDone(totals);
      }
      throw new Error(t('Tardó demasiado.', 'It took too long.'));
    } catch (e) {
      const started = totals.records + totals.files + totals.accounts > 0;
      setStatus(`${t('No se pudo terminar', 'Could not finish')}: ${friendlyError(e instanceof Error ? e.message : String(e), t)} ${started ? t('Lo que ya se borró no se recupera. Vuelva a tocar Eliminar para continuar.', 'What was already deleted cannot be recovered. Press Delete again to continue.') : t('No se borró nada.', 'Nothing was deleted.')}`);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="ui-card cfg-danger" role="status">
        <h3>{t('La cuenta se eliminó', 'The account was deleted')}</h3>
        <p>{t(`Se borraron ${done.records} registros, ${done.files} archivos y ${done.accounts} cuentas de acceso.`, `${done.records} records, ${done.files} files and ${done.accounts} sign-in accounts were deleted.`)}</p>
        <p className="cfg-hint">{t('Las copias de seguridad de la base de datos se borran solas en unas semanas (hasta 35 días). Gracias por usar Zulemom Care.', 'Database backups expire on their own within a few weeks (up to 35 days). Thank you for using Zulemom Care.')}</p>
        <p>
          <button type="button" className="ui-btn ui-btn-primary" onClick={() => (session.signOut ? session.signOut() : window.location.assign('/'))}>
            {t('Salir', 'Sign out')}
          </button>
        </p>
      </div>
    );
  }

  return (
    <div className="ui-card cfg-danger">
      <h3><Icon name="trash" size={22} /> {t('Eliminar la cuenta y todos los datos', 'Delete the account and all data')}</h3>
      <p>
        {t(
          'Se borra TODO y no se puede deshacer: todas las personas con su historial (medicinas, tomas, bitácora, presión, cuidados), las fotos y voces de la familia, las fotos de medicinas y de recetas, el equipo, los avisos, el historial de cambios y las cuentas de inicio de sesión de la familia, la cuidadora y las tabletas.',
          'EVERYTHING is deleted and this cannot be undone: every person with their history (medications, doses, log, blood pressure, care), family photos and voices, medication and prescription photos, the team, notifications, the change history and the sign-in accounts of family, caregivers and tablets.',
        )}
      </p>
      <p className="cfg-hint">
        {t(
          'Una cuenta que también esté en otra familia se conserva. Los recordatorios que se hayan creado dentro de Alexa se borran desde la app de Alexa.',
          'An account that is also in another family is kept. Reminders created inside Alexa are removed from the Alexa app.',
        )}
      </p>
      <p className="cfg-hint">
        <strong>{t('Antes de eliminar:', 'Before deleting:')}</strong>{' '}
        {t('descarga una copia de tus datos (el recuadro de arriba). Después no se puede recuperar nada.', 'download a copy of your data (the box above). Afterwards nothing can be recovered.')}
      </p>
      <label className="cfg-field">
        <span className="cfg-label">{t(`Para confirmar, escriba: ${CONFIRM_PHRASE}`, `To confirm, type: ${CONFIRM_PHRASE}`)}</span>
        <input
          value={text}
          disabled={busy}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder={CONFIRM_PHRASE}
          onChange={(e) => setText(e.target.value)}
          // Se escribe, no se pega: así no se confirma por un descuido.
          onPaste={(e) => e.preventDefault()}
          onDrop={(e) => e.preventDefault()}
          aria-describedby="delete-help"
        />
      </label>
      <p id="delete-help" className="cfg-hint">{t('Hay que escribirlo a mano; no se puede pegar.', 'It has to be typed by hand; pasting is disabled.')}</p>
      <p>
        <button type="button" className="ui-btn ui-btn-danger" disabled={!ready} onClick={() => void remove()}>
          <Icon name="trash" size={18} /> {busy ? t('Eliminando…', 'Deleting…') : t('Eliminar', 'Delete')}
        </button>
      </p>
      <p role="status" aria-live="polite">{status}</p>
    </div>
  );
}
