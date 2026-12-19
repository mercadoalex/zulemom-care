import { useState } from 'react';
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
  const [done, setDone] = useState('');

  async function link(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const creds = await linkThisTablet(code);
      setDone(t(`Listo. Esta tableta ya es de ${creds.elderName}.`, `Done. This tablet now belongs to ${creds.elderName}.`));
      // Se recarga en la pantalla de la persona: la app ya entra con la cuenta de la tableta.
      setTimeout(() => window.location.assign('/zulemom'), 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('No se pudo vincular', 'Could not link it'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="voy tableta">
      <img src="/logo.svg" alt="ZuleMom Care" className="voy-logo" />
      <h1 className="voy-title">{t('Vincular esta tableta', 'Link this tablet')}</h1>
      {__DEMO__ ? (
        <p className="voy-msg">{t('En el modo demo no hay cuentas: abra directamente la pantalla de Zulemom (/zulemom).', "In demo mode there are no accounts: open Zulemom's screen directly (/zulemom).")}</p>
      ) : done ? (
        <p className="voy-done" role="status">{done}</p>
      ) : (
        <form onSubmit={(e) => void link(e)} className="tableta-form">
          <p className="voy-msg">
            {t('Escriba el código que aparece en ', 'Type the code shown in ')}<strong>{t('Configuración › Tableta', 'Settings › Tablet')}</strong>{t(', en el celular o la computadora de la familia.', ', on the family\'s phone or computer.')}
          </p>
          <label htmlFor="t-code" className="sr-only">{t('Código', 'Code')}</label>
          <input
            id="t-code"
            className="tableta-code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="K7QM-2XPA"
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={12}
            required
          />
          <button type="submit" className="voy-btn" disabled={busy || code.replace(/[\s-]/g, '').length < 8}>
            {busy ? t('Vinculando…', 'Linking…') : t('Vincular', 'Link')}
          </button>
          {error && <p className="voy-hint" role="alert">{error}</p>}
        </form>
      )}
    </main>
  );
}
