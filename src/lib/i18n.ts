import { createContext, useCallback, useContext } from 'react';

/**
 * Idiomas de la interfaz: español (el de la casa) e inglés (para quien no habla español, p. ej. quien evalúa el proyecto).
 * El idioma sale del navegador la primera vez y luego se recuerda. Los textos van en línea, en pares:
 * t('Hoy', 'Today'). Las etiquetas que vienen de la lógica compartida (amplify/functions/shared, en español porque
 * también las usan las Lambdas, los SMS y el correo) se traducen con l(), con el diccionario EN de abajo.
 * Lo que va a la casa (voz, SMS, correo diario) sigue en español.
 */
export type Lang = 'es' | 'en';
const KEY = 'zc.lang';

export function detectLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'es' || saved === 'en') return saved;
  } catch {
    /* sin almacenamiento */
  }
  const nav = typeof navigator !== 'undefined' ? (navigator.languages?.[0] ?? navigator.language ?? 'es') : 'es';
  return nav.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function saveLang(lang: Lang) {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* sin almacenamiento */
  }
}

export const LangContext = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: 'es', setLang: () => undefined });
export const useLang = () => useContext(LangContext);

/** Etiquetas en español de la lógica compartida y su traducción. Si falta una, se muestra en español. */
const EN: Record<string, string> = {
  // Comida y líquidos (shared/quicklog.ts)
  'Muy bien': 'Very well', Bien: 'Well', Mal: 'Poorly', 'No comió': "Didn't eat",
  Desayuno: 'Breakfast', Comida: 'Lunch', Cena: 'Dinner', Colación: 'Snack',
  Agua: 'Water', Café: 'Coffee', Refresco: 'Soda', Glucerna: 'Glucerna', Otro: 'Other',
  '½ vaso': '½ glass', '1 vaso': '1 glass', '1 taza': '1 cup', '1 lata/botella': '1 can/bottle',
  // Ánimo y dolor
  Contenta: 'Happy', Tranquila: 'Calm', Triste: 'Sad', Inquieta: 'Restless', 'Con dolor': 'In pain', 'Otro (explica)': 'Other (explain)',
  Cabeza: 'Head', Pecho: 'Chest', Estómago: 'Stomach', Espalda: 'Back', Piernas: 'Legs',
  Poco: 'A little', Regular: 'Some', Mucho: 'A lot',
  // Sueño, baño y señales
  'Menos de 4 h': 'Under 4 h', '4 a 6 h': '4 to 6 h', '6 a 8 h': '6 to 8 h', 'Más de 8 h': 'Over 8 h',
  'Durmió bien': 'Slept well', 'Despertó varias veces': 'Woke up several times', 'Casi no durmió': 'Barely slept',
  'Bolitas duras': 'Hard lumps', 'Dura, con grumos': 'Hard, lumpy', 'Normal, suave': 'Normal, soft', Pastosa: 'Mushy', 'Muy blanda': 'Very soft', Líquida: 'Watery',
  'Sin sangre': 'No blood', 'Sangre roja': 'Red blood', 'Negra, como chapopote': 'Black, tar-like',
  Normal: 'Normal', 'Poca u oscura': 'Little or dark', 'Con ardor o mal olor': 'Burning or bad smell',
  'Muy cansada': 'Very tired', Pálida: 'Pale', Mareada: 'Dizzy', 'Le falta el aire': 'Short of breath', Confundida: 'Confused', 'Con fiebre': 'Feverish',
  // Postura, piel, movilización y compañía (shared/bedcare.ts)
  'Lado derecho': 'Right side', 'Boca arriba': 'On her back', 'Lado izquierdo': 'Left side', 'Semi-sentada': 'Half-sitting',
  Talones: 'Heels', Caderas: 'Hips', 'Espalda baja (sacro)': 'Lower back (sacrum)', Codos: 'Elbows', Omóplatos: 'Shoulder blades', 'Nuca y orejas': 'Neck and ears',
  'Piel bien': 'Skin OK', 'Enrojecida que no se quita al presionar': "Red and doesn't fade when pressed", 'Herida, ampolla o piel abierta': 'Sore, blister or broken skin',
  Brazos: 'Arms', 'Muñecas y manos': 'Wrists and hands', 'Tobillos y pies': 'Ankles and feet',
  Platicamos: 'We talked', Música: 'Music', 'Le leí': 'I read to her', 'Llamada o videollamada': 'Call or video call', Visita: 'Visit', 'Vimos fotos': 'Looked at photos', Rezamos: 'We prayed', 'Luz y ventana': 'Light and window', Otra: 'Other',
  // Aseo (shared/bedcare.ts HYGIENE_* y shared/hygiene.ts)
  'Cambio de pañal': 'Diaper change', 'Protector de cama': 'Bed protector', 'Aseo íntimo': 'Intimate cleaning', 'Dentadura y boca': 'Dentures and mouth',
  'Revisión de pies': 'Foot check', 'Baño completo': 'Full bath', 'Ropa y sábanas limpias': 'Clean clothes and sheets', Cabello: 'Hair', Uñas: 'Nails',
  'Piel irritada en la zona del pañal': 'Irritated skin in the diaper area', 'Orina con olor fuerte o muy oscura': 'Strong-smelling or very dark urine',
  'Herida, ampolla o cambio de color en los pies': 'Sore, blister or color change on the feet', 'Llagas, sangrado o dolor en la boca': 'Sores, bleeding or pain in the mouth',
  'Se avisó a la familia.': 'The family was notified.',
  'Pies: no corte ni reviente nada y cubra con una gasa limpia. Con diabetes, una herida en el pie la debe ver su médico pronto.': "Feet: don't cut or pop anything, and cover it with clean gauze. With diabetes, a foot sore should be seen by her doctor soon.",
  'Orina: ofrézcale líquidos y cámbiela seguido. Si además tiene fiebre, ardor o se ve confundida, avise a su médico ese mismo día.': 'Urine: offer fluids and change her often. If she also has a fever, burning or seems confused, tell her doctor the same day.',
  'Boca: si la dentadura le lastima, déjela fuera un rato y que la revise su dentista.': 'Mouth: if the dentures hurt, leave them out for a while and have her dentist check them.',
  'Piel: limpie con agua tibia, seque bien sin tallar y deje la piel al aire unos minutos antes del pañal nuevo. Si no mejora en uno o dos días, coméntelo con su médico.': "Skin: clean with warm water, pat dry without rubbing and let the skin air for a few minutes before the new diaper. If it doesn't improve in a day or two, tell her doctor.",
  // Presión y pulso (shared/vitals.ts)
  'Muy alta': 'Very high', Alta: 'High', 'En rango': 'In range', Baja: 'Low', 'Muy baja': 'Very low',
  Acostada: 'Lying down', Sentada: 'Sitting', 'Brazo izquierdo': 'Left arm', 'Brazo derecho': 'Right arm',
  // Estados del programa (src/lib/timeline.ts)
  Hecho: 'Done', 'No se hizo': 'Not done', 'Toca ahora': 'Due now', 'Toca pronto': 'Due soon', Pendiente: 'Pending',
};

/** Traduce una etiqueta de la lógica compartida al idioma dado (sin hook, para código fuera de componentes). */
export const label = (lang: Lang, es: string): string => (lang === 'en' ? (EN[es] ?? es) : es);

/** t(es, en) para textos de la interfaz y l(es) para etiquetas compartidas, en el idioma actual. */
export function useT() {
  const { lang } = useLang();
  const t = useCallback((es: string, en: string) => (lang === 'en' ? en : es), [lang]);
  const l = useCallback((es: string) => label(lang, es), [lang]);
  return { t, l, lang };
}

/** "sábado 19 de diciembre" / "Saturday, December 19" para un día YYYY-MM-DD. */
export const dayNameIn = (lang: Lang, ymd: string) =>
  lang === 'en'
    ? new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(`${ymd}T12:00:00Z`))
    : (() => {
        const d = new Date(`${ymd}T12:00:00Z`);
        const w = new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', weekday: 'long' }).format(d);
        const m = new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', month: 'long' }).format(d);
        return `${w} ${d.getUTCDate()} de ${m}`;
      })();

/** Fecha larga en la zona de la casa, en el idioma de la interfaz. */
export const longDateIn = (lang: Lang, d: Date, tz: string) =>
  new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'es-MX', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
