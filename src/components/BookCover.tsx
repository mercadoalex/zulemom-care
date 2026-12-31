import { coverInitials } from '../lib/bookCover';
import Icon from './Icon';

/** Colores de la portada (fondo, letras): cálidos y con buen contraste. */
const PALETTE: [string, string][] = [
  ['#fbe3da', '#8f3a18'],
  ['#dfeaf7', '#1b2a4a'],
  ['#e3f1e0', '#1b5e20'],
  ['#f4e6c8', '#5c4000'],
  ['#ece1f3', '#4a2a6b'],
];

/**
 * Portada de un libro: un mosaico con las iniciales y un color que siempre es el mismo para el mismo título. No es la
 * portada real (Audible no deja usar sus imágenes ni leer su biblioteca); sirve para reconocer cada libro de un vistazo.
 */
export default function BookCover({ title, size = 56 }: { title: string; size?: number }) {
  let h = 0;
  for (const ch of title) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [bg, fg] = PALETTE[h % PALETTE.length];
  return (
    <span className="book-cover" style={{ width: size, height: Math.round(size * 1.3), background: bg, color: fg }} aria-hidden="true">
      <strong>{coverInitials(title)}</strong>
      <Icon name="headphones" size={Math.round(size * 0.3)} />
    </span>
  );
}
