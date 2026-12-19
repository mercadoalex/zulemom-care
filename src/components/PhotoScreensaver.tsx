import { useEffect, useState } from 'react';
import { useT } from '../lib/i18n';
import { pick, type Address } from '../../amplify/functions/shared/address';
import type { PhotoView } from '../../amplify/functions/media-url/logic';

/** Segundos que se ve cada foto. */
const SLIDE_SECONDS = 9;

const clock = () => {
  const now = new Date();
  const tz = 'America/Mexico_City';
  return {
    time: now.toLocaleTimeString('es-MX', { timeZone: tz, hour: 'numeric', minute: '2-digit' }),
    date: ((d) => d.charAt(0).toUpperCase() + d.slice(1))(now.toLocaleDateString('es-MX', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' })),
  };
};

/**
 * Salvapantallas del modo Zulemom: fotos de la familia a pantalla completa, una tras otra, con el pie en letra grande
 * y la hora y el día (ayuda a ubicarse). Un toque en cualquier lugar lo quita.
 *
 * Capas (index.css): queda DEBAJO del botón de URGENCIA (z 40), de su cuenta regresiva (45) y de la llamada (50), así
 * que nunca los tapa. Zulemom.tsx además lo cierra en cuanto hay una pregunta de pastilla, una llamada o una voz.
 */
export default function PhotoScreensaver({ photos, onDismiss, address = 'TU' }: { photos: PhotoView[]; onDismiss: () => void; address?: Address }) {
  const { t } = useT();
  const u = pick(address);
  const [index, setIndex] = useState(0);
  const [now, setNow] = useState(clock);

  useEffect(() => {
    if (photos.length < 2) return;
    const t = window.setInterval(() => setIndex((i) => (i + 1) % photos.length), SLIDE_SECONDS * 1000);
    return () => window.clearInterval(t);
  }, [photos.length]);

  useEffect(() => {
    const t = window.setInterval(() => setNow(clock()), 15_000);
    return () => window.clearInterval(t);
  }, []);

  // Mientras se ven las fotos, la barra del modo demo se esconde (demo.css) para no tapar la hora.
  useEffect(() => {
    document.body.classList.add('zc-saver-on');
    return () => document.body.classList.remove('zc-saver-on');
  }, []);

  // Precarga la siguiente para que el cambio no parpadee.
  useEffect(() => {
    const next = photos[(index + 1) % photos.length];
    if (next) new Image().src = next.url;
  }, [index, photos]);

  const p = photos[index % photos.length];
  if (!p) return null;
  return (
    <div
      className="z-saver"
      role="button"
      tabIndex={0}
      aria-label={t(u('Fotos de tu familia. Toca para volver.', 'Fotos de su familia. Toque para volver.'), 'Photos of your family. Tap to go back.')}
      onPointerDown={(e) => {
        e.preventDefault();
        onDismiss();
      }}
      onKeyDown={onDismiss}
    >
      {/* key: cada foto nueva vuelve a montar las capas y arranca su animación (aparecer y acercarse despacio). */}
      <div key={p.id} className="z-saver-slide">
        <img className="z-saver-bg" src={p.url} alt="" aria-hidden="true" />
        <img className={`z-saver-img ${index % 2 ? 'is-left' : 'is-right'}`} src={p.url} alt={p.caption ?? t('Foto de la familia', 'Family photo')} />
      </div>
      <p className="z-saver-clock">
        <span className="z-saver-time">{now.time}</span>
        <span className="z-saver-date">{now.date}</span>
      </p>
      {p.caption && <p className="z-saver-caption">{p.caption}</p>}
      <p className="z-saver-hint">{t(u('Toca la pantalla para volver', 'Toque la pantalla para volver'), 'Tap the screen to go back')}</p>
    </div>
  );
}
