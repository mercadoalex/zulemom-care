import { useState } from 'react';
import { useT } from '../lib/i18n';
import FormStatus, { type Result } from './FormStatus';
import Icon from './Icon';

/** Compartir el enlace del memorial: copiar, WhatsApp y el menú de compartir del teléfono (si existe). */
export default function ShareMemorial({ url, name, disabled = false }: { url: string; name: string; disabled?: boolean }) {
  const { t } = useT();
  const [result, setResult] = useState<Result>(null);
  const text = t(`Un recuerdo de ${name}: `, `In memory of ${name}: `);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setResult({ kind: 'ok', text: t('Enlace copiado.', 'Link copied.') });
    } catch {
      setResult({ kind: 'error', text: t('No se pudo copiar. Seleccione el enlace y cópielo a mano.', 'Could not copy. Select the link and copy it by hand.') });
    }
  }
  async function share() {
    try {
      await navigator.share({ title: t(`Memorial de ${name}`, `Memorial for ${name}`), text, url });
    } catch (e) {
      if ((e as { name?: string }).name !== 'AbortError') setResult({ kind: 'error', text: t('No se pudo compartir.', 'Could not share.') });
    }
  }
  return (
    <div className="share-memorial">
      <label className="cfg-field">
        <span className="cfg-label">{t('Enlace para compartir', 'Link to share')}</span>
        <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-describedby="share-help" />
      </label>
      <p id="share-help" className="cfg-hint">{t('Cualquiera que tenga este enlace puede ver el memorial, sin iniciar sesión. No aparece en buscadores.', 'Anyone with this link can view the memorial, without signing in. It does not appear in search engines.')}</p>
      <div className="dose-actions">
        <button type="button" className="btn" disabled={disabled} onClick={() => void copy()}>{t('Copiar enlace', 'Copy link')}</button>
        <a className={`btn${disabled ? ' is-disabled' : ''}`} aria-disabled={disabled} href={disabled ? undefined : `https://wa.me/?text=${encodeURIComponent(text + url)}`} target="_blank" rel="noreferrer">
          <Icon name="upload" size={18} /> WhatsApp
        </a>
        {canShare && <button type="button" className="btn" disabled={disabled} onClick={() => void share()}>{t('Compartir…', 'Share…')}</button>}
      </div>
      <FormStatus result={result} />
    </div>
  );
}
