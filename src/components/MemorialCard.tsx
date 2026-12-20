import { useT } from '../lib/i18n';
import type { MemorialView } from '../../amplify/functions/media-url/memorial';
import { lifeSpan } from '../lib/lifeSpan';
import ElderAvatar from './ElderAvatar';
import Icon from './Icon';

/**
 * El memorial, tal como se ve: foto, nombre, años, mensaje de la familia, fotos, mensajes y velas. Lo usa la familia
 * dentro de la app y (en la siguiente entrega) la página pública que se comparte con un enlace.
 */
export default function MemorialCard({ view, onCandle, candleSlot }: { view: MemorialView; onCandle?: () => void; candleSlot?: React.ReactNode }) {
  const { t, lang } = useT();
  const span = lifeSpan(view);
  const date = view.deathDate
    ? new Date(`${view.deathDate}T12:00:00Z`).toLocaleDateString(lang === 'en' ? 'en-US' : 'es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    : '';
  return (
    <article className="memorial" aria-label={t(`Memorial de ${view.name}`, `Memorial for ${view.name}`)}>
      <header className="memorial-head">
        <ElderAvatar name={view.name} url={view.profilePhotoUrl ?? undefined} size={128} />
        <h2>{view.name}</h2>
        {view.fullName && view.fullName !== view.name && <p className="memorial-full">{view.fullName}</p>}
        {span && <p className="memorial-years">{span}</p>}
        {date && <p className="memorial-date">{t(`Nos dejó el ${date}`, `She left us on ${date}`)}</p>}
      </header>
      {view.message && <blockquote className="memorial-message">{view.message}</blockquote>}
      {view.photoUrls.length > 0 && (
        <ul className="memorial-gallery" aria-label={t('Fotos', 'Photos')}>
          {view.photoUrls.map((u, i) => (
            <li key={i}><img src={u} alt={t(`Foto ${i + 1} de ${view.name}`, `Photo ${i + 1} of ${view.name}`)} loading="lazy" /></li>
          ))}
        </ul>
      )}
      {view.tributes.length > 0 && (
        <section className="memorial-tributes" aria-label={t('Mensajes de la familia', 'Messages from the family')}>
          <h3>{t('Mensajes de la familia', 'Messages from the family')}</h3>
          <ul>
            {view.tributes.map((x) => (
              <li key={x.id}>
                <p>{x.text}</p>
                <p className="memorial-by">— {x.author}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="memorial-candles" aria-label={t('Velas', 'Candles')}>
        <p className="memorial-flames" aria-hidden="true">
          {Array.from({ length: Math.max(1, Math.min(view.candleCount, 12)) }, (_, i) => <Icon key={i} name="flame" size={36} className={view.candleCount ? 'flame-on' : 'flame-off'} />)}
        </p>
        <p>{view.candleCount > 0 ? t(`${view.candleCount} ${view.candleCount === 1 ? 'vela encendida' : 'velas encendidas'}`, `${view.candleCount} ${view.candleCount === 1 ? 'candle lit' : 'candles lit'}`) : t('Todavía no hay velas encendidas', 'No candles lit yet')}</p>
        {onCandle && <button type="button" className="btn" onClick={onCandle}>{t('Encender una vela', 'Light a candle')}</button>}
        {candleSlot}
      </section>
    </article>
  );
}
