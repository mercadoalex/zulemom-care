import { useState } from 'react';
import { normalizeTabletCode } from '../../amplify/functions/shared/tablet';
import Field from '../components/Field';
import SubmitButton from '../components/SubmitButton';
import { friendlyError } from '../lib/friendlyError';
import { useT } from '../lib/i18n';
import { linkThisTablet } from '../lib/tabletLink';

/**
 * /tableta: se abre una sola vez en la tableta de la persona. Alguien de la familia escribe el código de
 * Configuración › Tableta y la tableta queda con su propia cuenta, que solo abre la pantalla de Zulemom. No pide
 * iniciar sesión: el código es la credencial (8 caracteres, vence en 15 minutos, se usa una vez).
 */
export default function Tableta() {
  const { t } = useT();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [codeError, setCodeError] = useState('');
  const [done, setDone] = useState('');

  // El código lleva 8 letras y números (sin O, I, L, 0 ni 1); el servidor repite la revisión.
  const checkCode = (v: string) => {
    if (!v.trim()) return t('Escriba el código.', 'Enter the code.');
    return normalizeTabletCode(v) ? '' : t('El código tiene 8 letras y números, por ejemplo K7QM-2XPA. Revise que no falte ninguno.', 'The code has 8 letters and numbers, for example K7QM-2XPA. Check none is missing.');
  };

  async function link(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const bad = checkCode(code);
    setCodeError(bad);
    if (bad) return document.getElementById('f-tablet-code')?.focus();
    setBusy(true);
    setError('');
    try {
      const creds = await linkThisTablet(code);
      setDone(t(`Listo. Esta tableta ya es de ${creds.elderName}.`, `Done. This tablet now belongs to ${creds.elderName}.`));
      // Se recarga en la pantalla de la persona: la app ya entra con la cuenta de la tableta.
      setTimeout(() => window.location.assign('/zulemom'), 1500);
    } catch (err) {
      setError(`${t('No se pudo vincular', 'Could not link it')}: ${friendlyError(err instanceof Error ? err.message : undefined, t)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="voy tableta">
      <img src="/logo.png" alt="ZuleMom Care" className="voy-logo" />
      <h1 className="voy-title">{t('Vincular esta tableta', 'Link this tablet')}</h1>
      {__DEMO__ ? (
        <p className="voy-msg">{t('En el modo demo no hay cuentas: abra directamente la pantalla de Zulemom (/zulemom).', "In demo mode there are no accounts: open Zulemom's screen directly (/zulemom).")}</p>
      ) : done ? (
        <p className="voy-done" role="status">{done}</p>
      ) : (
        <form onSubmit={(e) => void link(e)} noValidate className="tableta-form" aria-label={t('Vincular esta tableta', 'Link this tablet')}>
          <p className="voy-msg">
            {t('Escriba el código que aparece en ', 'Type the code shown in ')}<strong>{t('Configuración › Tableta', 'Settings › Tablet')}</strong>{t(', en el celular o la computadora de la familia.', ', on the family\'s phone or computer.')}
          </p>
          <Field name="tablet-code" label={t('Código', 'Code')} required error={codeError || undefined}>
            {(p) => (
              <input
                {...p}
                className="tableta-code"
                value={code}
                onChange={(e) => { setCode(e.target.value.toUpperCase()); if (codeError) setCodeError(checkCode(e.target.value)); }}
                onBlur={() => code && setCodeError(checkCode(code))}
                placeholder="K7QM-2XPA"
                autoComplete="one-time-code"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={12}
              />
            )}
          </Field>
          <SubmitButton busy={busy} busyLabel={t('Vinculando…', 'Linking…')}>{t('Vincular', 'Link')}</SubmitButton>
          {error && <p className="voy-hint" role="alert">{error}</p>}
        </form>
      )}
    </main>
  );
}
