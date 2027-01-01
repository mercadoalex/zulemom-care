import { useState } from 'react';
import { useT } from '../lib/i18n';
import Modal from './Modal';
import type { MemorialView } from '../../amplify/functions/media-url/memorial';
import { lifeSpan } from '../lib/lifeSpan';
import ElderAvatar from './ElderAvatar';
import Icon from './Icon';

/**
 * El memorial, tal como se ve: foto, nombre, años, mensaje de la familia, fotos, mensajes y velas. Lo usa la familia
 * dentro de la app y (en la siguiente entrega) la página pública que se comparte con un enlace.
 */
/** `onPin`: solo para el administrador (Familia › Memoriales): destacar un mensaje o quitarle el destacado. `pinBusy`: el que se está guardando. */
export default function MemorialCard({ view, onCandle, candleSlot, onPin, pinBusy, onRemove, canRemoveAll = false }: { view: MemorialView; onCandle?: () => void; candleSlot?: React.ReactNode; onPin?: (tributeId: string, pinned: boolean) => void; pinBusy?: string | null; onRemove?: (tributeId: string) => void; canRemoveAll?: boolean }) {
  const { t, lang } = useT();
  const span = lifeSpan(view);
  // Todas las fotos en orden (la principal primero) para verlas en grande; `shown` es la que está abierta.
  const photos = [...(view.profilePhotoUrl ? [view.profilePhotoUrl] : []), ...view.photoUrls];
  const [shown, setShown] = useState<number | null>(null);
  // El destacado va hasta arriba (antes de las fotos); los demás, debajo de las fotos en el orden en que se escribieron.
  const pinned = view.tributes.find((x) => x.pinned) ?? null;
  const others = view.tributes.filter((x) => x !== pinned);
  const tribute = (x: MemorialView['tributes'][number]) => (
    <li key={x.id} className={x.pinned ? 'is-pinned' : undefined}>
      {x.pinned && <p className="memorial-pin-tag"><Icon name="pin" size={18} /> {t('Mensaje destacado', 'Pinned message')}</p>}
      <p>{x.text}</p>
      <p className="memorial-by">— {x.author}</p>
      {(onPin || (onRemove && (canRemoveAll || x.mine))) && (
        <div className="memorial-tribute-actions">
          {onPin && (
            <button type="button" className="btn btn-secondary memorial-pin-btn" disabled={!!pinBusy} onClick={() => onPin(x.id, !x.pinned)}>
              {pinBusy === x.id ? <span className="spin" aria-hidden="true" /> : <Icon name="pin" size={18} />} {x.pinned ? t('Quitar destacado', 'Unpin') : t('Destacar', 'Pin')}
            </button>
          )}
          {onRemove && (canRemoveAll || x.mine) && (
            <button type="button" className="btn btn-secondary memorial-pin-btn" disabled={!!pinBusy} onClick={() => onRemove(x.id)}>
              <Icon name="trash" size={18} /> {t('Borrar', 'Delete')}
            </button>
          )}
        </div>
      )}
    </li>
  );
  const go = (d: number) => setShown((i) => (i === null ? i : (i + d + photos.length) % photos.length));
  const date = view.deathDate
    ? new Date(`${view.deathDate}T12:00:00Z`).toLocaleDateString(lang === 'en' ? 'en-US' : 'es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    : '';
  return (
    <article className="memorial" aria-label={t(`Memorial de ${view.name}`, `Memorial for ${view.name}`)}>
      <header className="memorial-head">
        {view.profilePhotoUrl ? (
          <button type="button" className="memorial-photo-btn memorial-avatar-btn" aria-label={t('Ver la foto en grande', 'View the photo larger')} onClick={() => setShown(0)}>
            <ElderAvatar name={view.name} url={view.profilePhotoUrl} size={128} />
          </button>
        ) : (
          <ElderAvatar name={view.name} size={128} />
        )}
        <h2>{view.name}</h2>
        {view.fullName && view.fullName !== view.name && <p className="memorial-full">{view.fullName}</p>}
        {span && <p className="memorial-years">{span}</p>}
        {date && <p className="memorial-date">{t(`Nos dejó el ${date}`, `She left us on ${date}`)}</p>}
      </header>
      {view.message && <blockquote className="memorial-message">{view.message}</blockquote>}
      {pinned && (
        <section className="memorial-tributes memorial-pinned" aria-label={t('Mensaje destacado', 'Pinned message')}>
          <ul>{tribute(pinned)}</ul>
        </section>
      )}
      {view.photoUrls.length > 0 && (
        <ul className="memorial-gallery" aria-label={t('Fotos', 'Photos')}>
          {view.photoUrls.map((u, i) => (
            <li key={i}>
              <button type="button" className="memorial-photo-btn" aria-label={t(`Ver la foto ${i + 1} en grande`, `View photo ${i + 1} larger`)} onClick={() => setShown(i + (view.profilePhotoUrl ? 1 : 0))}>
                <img src={u} alt={t(`Foto ${i + 1} de ${view.name}`, `Photo ${i + 1} of ${view.name}`)} loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {others.length > 0 && (
        <section className="memorial-tributes" aria-label={t('Mensajes de la familia', 'Messages from the family')}>
          <h3>{t('Mensajes de la familia', 'Messages from the family')}</h3>
          <ul>{others.map(tribute)}</ul>
        </section>
      )}
      <section className="memorial-candles" aria-label={t('Velas', 'Candles')}>
        <p className="memorial-flames" aria-hidden="true">
          {Array.from({ length: Math.max(1, Math.min(view.candleCount, 12)) }, (_, i) => <Icon key={i} name="flame" size={36} className={view.candleCount ? 'flame-on' : 'flame-off'} />)}
        </p>
        <p>{view.candleCount > 0 ? t(`${view.candleCount} ${view.candleCount === 1 ? 'vela encendida' : 'velas encendidas'}`, `${view.candleCount} ${view.candleCount === 1 ? 'candle lit' : 'candles lit'}`) : t('Todavía no hay velas encendidas', 'No candles lit yet')}</p>
        {onCandle && <button type="button" className="btn" onClick={onCandle}>{t('Encender una vela', 'Light a candle')}</button>}
        {candleSlot}
        {view.candles && view.candles.length > 0 && (
          <details className="memorial-candle-list">
            <summary>{t('Quién encendió una vela', 'Who lit a candle')} ({view.candles.length})</summary>
            <p className="cfg-hint">{t('Solo la familia ve esta lista.', 'Only the family sees this list.')}</p>
            <ul>
              {view.candles.map((c, i) => (
                <li key={i}>
                  <span>{c.name || c.place ? [c.name, c.place].filter(Boolean).join(', ') : t('Alguien encendió una vela', 'Someone lit a candle')}</span>
                  <span className="memorial-by">{new Date(c.at.length === 10 ? `${c.at}T12:00:00Z` : c.at).toLocaleString(lang === 'en' ? 'en-US' : 'es-MX', c.at.length === 10 ? { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' } : { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Mexico_City' })}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
      <Modal open={shown !== null} title={shown !== null ? t(`Foto ${shown + 1} de ${photos.length}`, `Photo ${shown + 1} of ${photos.length}`) : ''} onClose={() => setShown(null)}>
        {shown !== null && (
          <div
            className="photo-viewer"
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') go(1);
              if (e.key === 'ArrowLeft') go(-1);
            }}
          >
            <img src={photos[shown]} alt={t(`Foto ${shown + 1} de ${view.name}`, `Photo ${shown + 1} of ${view.name}`)} />
            {photos.length > 1 && (
              <div className="modal-actions">
                <button type="button" className="btn btn-secondary" onClick={() => go(-1)}>‹ {t('Anterior', 'Previous')}</button>
                <button type="button" className="btn btn-secondary" onClick={() => go(1)}>{t('Siguiente', 'Next')} ›</button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </article>
  );
}
