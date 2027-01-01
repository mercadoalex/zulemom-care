import { useEffect, useState, type ReactNode } from 'react';
import { I18n } from 'aws-amplify/utils';
import { LangContext, detectLang, saveLang, useLang, type Lang } from '../lib/i18n';

/** Idioma de toda la app: lo detecta del navegador, lo recuerda, y ajusta <html lang> y el formulario de Amplify. */
export default function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectLang);
  useEffect(() => {
    document.documentElement.lang = lang === 'es' ? 'es-MX' : 'en';
    I18n.setLanguage(lang);
  }, [lang]);
  const setLang = (l: Lang) => {
    saveLang(l);
    setLangState(l);
  };
  return <LangContext.Provider value={{ lang, setLang }}>{children}</LangContext.Provider>;
}

/** Botón ES / EN. Muestra el idioma al que cambia; el nombre accesible lo dice completo. */
export function LangSwitch({ className = '' }: { className?: string }) {
  const { lang, setLang } = useLang();
  const next: Lang = lang === 'es' ? 'en' : 'es';
  return (
    <button
      type="button"
      className={`lang-switch ${className}`}
      lang={next === 'en' ? 'en' : 'es'}
      // El nombre accesible empieza con el texto visible (WCAG 2.5.3): quien usa control por voz puede decir "ES EN".
      aria-label={`${lang.toUpperCase()} · ${next.toUpperCase()}: ${next === 'en' ? 'Switch to English' : 'Cambiar a español'}`}
      onClick={() => setLang(next)}
    >
      <span aria-hidden="true">{lang === 'es' ? 'ES' : 'EN'}</span>
      <span className="lang-sep" aria-hidden="true">·</span>
      <span className="lang-other" aria-hidden="true">{next.toUpperCase()}</span>
    </button>
  );
}
