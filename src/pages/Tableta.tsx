import { useState } from 'react';
import { linkThisTablet } from '../lib/tabletLink';

/**
 * /tableta: se abre una sola vez en la tableta de la persona. Alguien de la familia escribe el código de
 * Configuración › Tableta y la tableta queda con su propia cuenta, que solo abre la pantalla de Zulemom. No pide
 * iniciar sesión: el código es la credencial (8 caracteres, vence en 15 minutos, se usa una vez).
 */
export default function Tableta() {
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
      setDone(`Listo. Esta tableta ya es de ${creds.elderName}.`);
      // Se recarga en la pantalla de la persona: la app ya entra con la cuenta de la tableta.
      setTimeout(() => window.location.assign('/zulemom'), 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo vincular');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="voy tableta">
      <img src="/logo.svg" alt="ZuleMom Care" className="voy-logo" />
      <h1 className="voy-title">Vincular esta tableta</h1>
      {__DEMO__ ? (
        <p className="voy-msg">En el modo demo no hay cuentas: abra directamente la pantalla de Zulemom (/zulemom).</p>
      ) : done ? (
        <p className="voy-done" role="status">{done}</p>
      ) : (
        <form onSubmit={(e) => void link(e)} className="tableta-form">
          <p className="voy-msg">
            Escriba el código que aparece en <strong>Configuración › Tableta</strong>, en el celular o la computadora de la familia.
          </p>
          <label htmlFor="t-code" className="sr-only">Código</label>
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
            {busy ? 'Vinculando…' : 'Vincular'}
          </button>
          {error && <p className="voy-hint" role="alert">{error}</p>}
        </form>
      )}
    </main>
  );
}
