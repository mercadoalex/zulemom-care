import { badgeText } from '../../amplify/functions/shared/badges';

/**
 * Círculo rojo con el número de novedades, en la esquina de un botón (como las insignias de notificación del
 * teléfono). El botón debe tener `position: relative`. Para quien usa lector de pantalla, se dice con palabras.
 */
export default function NewBadge({ n, label }: { n: number; label: (n: number) => string }) {
  const text = badgeText(n);
  if (!text) return null;
  return (
    <>
      <span className="z-badge" aria-hidden="true">{text}</span>
      <span className="sr-only"> {label(n)}</span>
    </>
  );
}
