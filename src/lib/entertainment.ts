import type { IconName } from '../components/Icon';

export type EntSubId = 'audible' | 'libros' | 'tele';

/** Las tres partes de Entretenimiento (para las tarjetas, las pestañas y el breadcrumb). */
export function entSubs(t: (es: string, en: string) => string, name: string): { id: EntSubId; icon: IconName; title: string; short: string; desc: string }[] {
  return [
    { id: 'audible', icon: 'headphones', title: t('Audible', 'Audible'), short: 'Audible', desc: t(`Los libros de Audible que ya tiene en su biblioteca, el libro actual de ${name} y la prueba en el Echo.`, `The Audible books already in your library, ${name}'s current book and the Echo test.`) },
    { id: 'libros', icon: 'book', title: t('Libros libres', 'Free books'), short: t('Libros libres', 'Free books'), desc: t(`Libros gratuitos para ${name}, con su avance guardado.`, `Free books for ${name}, with her progress saved.`) },
    { id: 'tele', icon: 'tv', title: t('Tele y rutinas', 'TV and routines'), short: t('Tele y rutinas', 'TV and routines'), desc: t(`Qué le gusta ver y las frases para pedírselo a Alexa a su hora.`, `What she likes to watch and the phrases to ask Alexa at the right time.`) },
  ];
}
