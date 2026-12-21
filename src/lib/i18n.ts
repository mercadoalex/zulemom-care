import { createContext, useCallback, useContext } from 'react';
import { labelIn } from '../../amplify/functions/shared/labels-en';

/**
 * Idiomas de la interfaz: español (el de la casa) e inglés (para quien no habla español, p. ej. quien evalúa el proyecto).
 * El idioma sale del navegador la primera vez y luego se recuerda. Los textos van en línea, en pares:
 * t('Hoy', 'Today'). Las etiquetas que vienen de la lógica compartida (amplify/functions/shared, en español porque
 * también las usan las Lambdas, los SMS y el correo) se traducen con l(), con el diccionario EN de abajo.
 * La voz y los SMS siguen en español; el correo diario y el reporte médico salen en el idioma elegido.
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

export const label = (lang: Lang, es: string): string => labelIn(lang, es);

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
