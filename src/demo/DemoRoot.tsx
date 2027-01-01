/**
 * Demo mode root (VITE_DEMO=true, `npm run dev:demo`). Loaded only through a dynamic import guarded by
 * the build-time constant __DEMO__, so none of this reaches the normal production bundle.
 *
 * - Replaces the Authenticator with a role picker (Familia / Cuidadora).
 * - Replaces the AppSync client with the in-memory demo client (persisted in localStorage).
 * - Replaces S3 uploads with browser storage, and the 15-minute scheduler with a 1-minute timer
 *   that runs the real check-doses logic.
 */
import { useEffect, useState } from 'react';
import { BrowserRouter, useNavigate } from 'react-router-dom';
import { runCheckDoses } from '../../amplify/functions/check-doses/logic';
import AppRoutes from '../AppRoutes';
import { setClientOverride } from '../lib/client';
import { setAckOverride } from '../lib/helpAck';
import { setMemorialPublicOverride } from '../lib/memorialPublic';
import { lightCandle, viewByToken } from '../../amplify/functions/memorial-public/logic';
import { ackHelp } from '../../amplify/functions/help-ack/logic';
import { phoneEnabled, phoneMock } from '../lib/phone';
import { SessionContext } from '../lib/session';
import { ROLE_EMOJI } from '../lib/roles';
import { useT } from '../lib/i18n';
import { LangSwitch } from '../components/LangProvider';
import { setUploadOverride } from '../lib/storage';
import alejandro1 from './audio/alejandro-1.mp3';
import sofi1 from './audio/sofi-1.mp3';
import sofi2 from './audio/sofi-2.mp3';
import { createDemoClient } from './demoClient';
import { createMemoryModels, type Tables } from './memoryModels';
import jardin from './photos/jardin.svg';
import navidad from './photos/navidad.svg';
import pastel from './photos/pastel.svg';
import playa from './photos/playa.svg';
import { DEMO_AUDIO_KEYS, DEMO_PHOTO_KEYS, DEMO_USERS, seedDemo } from './seed';
import './demo.css';

type DemoUserKey = keyof typeof DEMO_USERS;
const STATE_KEY = 'zc.demo.v2';
const AUDIO_KEY = 'zc.demo.audio';
const ROLE_KEY = 'zc.demo.persona';

const BUNDLED_AUDIO: { [key: string]: string } = {
  [DEMO_AUDIO_KEYS.sofi1]: sofi1,
  [DEMO_AUDIO_KEYS.sofi2]: sofi2,
  [DEMO_AUDIO_KEYS.alejandro1]: alejandro1,
  [DEMO_PHOTO_KEYS.jardin]: jardin,
  [DEMO_PHOTO_KEYS.navidad]: navidad,
  [DEMO_PHOTO_KEYS.pastel]: pastel,
  [DEMO_PHOTO_KEYS.playa]: playa,
};

function readJson<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

// ---- Module-level setup: runs once, before any screen asks for the client ----------------------
let persona: DemoUserKey | undefined =
  (Object.keys(DEMO_USERS) as DemoUserKey[]).includes(localStorage.getItem(ROLE_KEY) as DemoUserKey)
    ? (localStorage.getItem(ROLE_KEY) as DemoUserKey)
    : undefined;
const saved = readJson<{ version: 2; tables: Tables }>(STATE_KEY);
const usable = saved?.version === 2 ? saved : undefined;
let saveTimer: number | undefined;
const store = createMemoryModels({
  initial: usable?.tables,
  onChange: (tables) => {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => localStorage.setItem(STATE_KEY, JSON.stringify({ version: 2, tables })), 150);
  },
});

/** Recordings and photos made during the demo: localStorage when they fit, memory otherwise (lost on reload). */
const memoryAudio = new Map<string, string>();
const audioUrl = async (s3Key: string) =>
  BUNDLED_AUDIO[s3Key] ?? readJson<{ [k: string]: string }>(AUDIO_KEY)?.[s3Key] ?? memoryAudio.get(s3Key) ?? (s3Key.startsWith('family-photos/') || s3Key.startsWith('memorials/') ? jardin : sofi1);

/** El memorial copia las fotos antes de la baja: aquí se copia el contenido guardado en el navegador. */
const copyFile = async (from: string, to: string) => {
  const url = await audioUrl(from);
  try {
    localStorage.setItem(AUDIO_KEY, JSON.stringify({ ...readJson<{ [k: string]: string }>(AUDIO_KEY), [to]: url }));
  } catch {
    memoryAudio.set(to, url);
  }
};

const client = createDemoClient(store, { identity: () => DEMO_USERS[persona ?? 'ROSA'], audioUrl, copyFile, appUrl: window.location.origin });
setClientOverride(client);
// "Ya voy" de los SMS simulados: se contesta en memoria (Configuración › Avisos › Notificaciones enviadas trae el enlace).
setAckOverride((token, confirm) => ackHelp(client as never, token, confirm));
// Memorial público: se abre y se enciende la vela en memoria, con las mismas reglas del servidor.
setMemorialPublicOverride({
  view: (token) => viewByToken(client as never, { signUrl: audioUrl }, token),
  candle: (token, visitor, sign) => lightCandle(client as never, { signUrl: audioUrl }, token, visitor, sign),
});

setUploadOverride(async (folder, fileName, data) => {
  const key = `${folder}/demo/${fileName}`;
  const url = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(data);
  });
  try {
    localStorage.setItem(AUDIO_KEY, JSON.stringify({ ...readJson<{ [k: string]: string }>(AUDIO_KEY), [key]: url }));
  } catch {
    memoryAudio.set(key, url); // quota exceeded: keep it for this session only
  }
  return key;
});

const ready: Promise<void> = (usable ? Promise.resolve() : seedDemo(store, client)).then(() => {
  // Stand-in for the 15-minute EventBridge schedule: the real check-doses logic, every minute.
  window.setInterval(() => void runCheckDoses(client).catch((e) => console.error('check-doses (demo)', e)), 60_000);
});

/** El demo se publica en /demo/ (vite --base /demo/); en `dev:demo` la base es / y esto queda vacío. */
const DEMO_BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

function resetDemo() {
  if (!window.confirm('¿Reiniciar la demo? Se borran los cambios y se vuelven a crear los datos de ejemplo con la hora actual.')) return;
  localStorage.removeItem(STATE_KEY);
  localStorage.removeItem(AUDIO_KEY);
  window.location.assign(`${DEMO_BASE}/`);
}

// ---- UI --------------------------------------------------------------------------------------------
function DemoBanner({ current, onSwitch }: { current: DemoUserKey; onSwitch: () => void }) {
  const user = DEMO_USERS[current];
  const { t } = useT();
  const simulateCall = () => {
    const fn = (window as unknown as { simulateCall?: (n: string) => void }).simulateCall;
    if (fn) fn('5512345678');
    else window.alert(t('Primero abra la pantalla de la persona mayor (ruta /zulemom) y toque “Activar llamadas”.', 'First open the tablet screen (/zulemom) and tap “Activar llamadas”.'));
  };
  return (
    <div className="demo-banner" role="region" aria-label={t('Modo demo', 'Demo mode')}>
      <p>
        <strong>{t('MODO DEMO', 'DEMO MODE')}</strong> <span>{t('Datos de ejemplo guardados en este navegador. Sin AWS.', 'Sample data stored in this browser. No AWS.')}</span>{' '}
        <span className="demo-who">
          {t('Usted es', 'You are')}: <span aria-hidden="true">{ROLE_EMOJI[user.role]} </span>{user.displayName} ({user.role === 'FAMILY' ? t('familia', 'family') : t('cuidadora', 'caregiver')})
        </span>
      </p>
      <div className="demo-actions">
        {phoneEnabled && phoneMock && (
          <button type="button" className="demo-btn" onClick={simulateCall}>
            {t('Simular llamada de Alejandro', 'Simulate a call from Alejandro')}
          </button>
        )}
        <button type="button" className="demo-btn" onClick={onSwitch}>
          {t('Cambiar de persona', 'Switch person')}
        </button>
        <button type="button" className="demo-btn" onClick={resetDemo}>
          {t('Reiniciar demo', 'Reset demo')}
        </button>
        <LangSwitch className="demo-btn" />
      </div>
    </div>
  );
}

function RolePicker({ onPick, onTablet }: { onPick: (r: DemoUserKey) => void; onTablet: () => void }) {
  const { t } = useT();
  const PEOPLE: { key: DemoUserKey; face: string; who: string; sees: string }[] = [
    { key: 'ALEJANDRO', face: '👨🏻', who: t('Hijo, vive lejos', 'Son, lives far away'), sees: t('Alertas, análisis y configuración', 'Alerts, insights and settings') },
    { key: 'GABY', face: '👩🏻', who: t('Hija', 'Daughter'), sees: t('Alertas, voces y libros', 'Alerts, voice messages and books') },
    { key: 'PACO', face: '👨🏽', who: t('Hijo', 'Son'), sees: t('Alertas y medicinas', 'Alerts and medications') },
  ];
  const card = (key: DemoUserKey, face: string, who: string, sees: string) => (
    <li key={key}>
      <button type="button" className="demo-card" onClick={() => onPick(key)}>
        <span className="demo-face" aria-hidden="true">{face}</span>
        <span className="demo-name">{DEMO_USERS[key].displayName}</span>
        <span className="demo-who-line">{who}</span>
        <span className="demo-sees">{sees}</span>
        <span className="demo-go">{t('Entrar', 'Enter')} <span aria-hidden="true">→</span></span>
      </button>
    </li>
  );
  return (
    <main className="demo-picker" aria-labelledby="t-demo">
      <div className="demo-top"><LangSwitch className="demo-btn" /></div>
      <img className="demo-logo" src="/logo.png" alt="" />
      <h1 id="t-demo" className="sr-only">Zulemom Care</h1>
      <p className="demo-tagline">{t('Cuidar juntos a quien nos cuidó.', 'Caring together for those who cared for us.')}</p>
      <p className="demo-pill">{t('MODO DEMO · datos de ejemplo, nada sale de este navegador', 'DEMO MODE · sample data, nothing leaves this browser')}</p>

      <h2 className="demo-group"><span aria-hidden="true">{ROLE_EMOJI.FAMILY}</span> {t('Familia', 'Family')}</h2>
      <ul className="demo-cards">{PEOPLE.map((p) => card(p.key, p.face, p.who, p.sees))}</ul>

      <h2 className="demo-group"><span aria-hidden="true">{ROLE_EMOJI.CAREGIVER}</span> {t('Cuidadora', 'Caregiver')}</h2>
      <ul className="demo-cards">
        {card('ROSA', '👩‍⚕️', t('Cuida a Zulemom en casa', 'Cares for Zulemom at home'), t('Tomas, presión, postura y registro del día', 'Doses, blood pressure, repositioning and daily log'))}
        <li>
          <button type="button" className="demo-card demo-card-tablet" onClick={onTablet}>
            <span className="demo-face" aria-hidden="true">👵🏻</span>
            <span className="demo-name">{t('Modo Zulemom', "Zulemom's tablet")}</span>
            <span className="demo-who-line">{t('Tableta junto a su cama', 'Tablet by her bed')}</span>
            <span className="demo-sees">{t('Botones gigantes, voz y botón de urgencia', 'Giant buttons, voice and an emergency button')}</span>
            <span className="demo-go">{t('Abrir', 'Open')} <span aria-hidden="true">→</span></span>
          </button>
        </li>
      </ul>

      <p className="demo-credit">
        {t('Aplicación desarrollada con mucho', 'Built with lots of')} <span role="img" aria-label={t('amor', 'love')}>❤️</span> {t('por', 'by')} Alejandro Mercado · mercadoalex[at]gmail.com
      </p>
    </main>
  );
}

export default function DemoRoot() {
  const [isReady, setReady] = useState(false);
  const [current, setCurrent] = useState<DemoUserKey | undefined>(persona);

  useEffect(() => {
    void ready.then(() => setReady(true));
  }, []);

  const pick = (r: DemoUserKey | undefined) => {
    persona = r;
    if (r) localStorage.setItem(ROLE_KEY, r);
    else localStorage.removeItem(ROLE_KEY);
    setCurrent(r);
  };

  if (!isReady) return <p className="setup">Preparando la demo…</p>;

  return (
    <BrowserRouter basename={DEMO_BASE}>
      <DemoScreens current={current} pick={pick} />
    </BrowserRouter>
  );
}

/**
 * Inside the router. Both roles land on /hoy after (re)picking a role, whatever URL the picker was
 * opened at ("Cambiar rol" from /familia or /medicinas would otherwise keep that URL).
 */
function DemoScreens({ current, pick }: { current: DemoUserKey | undefined; pick: (r: DemoUserKey | undefined) => void }) {
  const navigate = useNavigate();
  if (!current) return <RolePicker onPick={(r) => { pick(r); navigate('/hoy'); }} onTablet={() => { pick('ROSA'); navigate('/zulemom'); }} />;
  const user = DEMO_USERS[current];
  return (
    // key: remount the screens when the persona changes, so they reload with the new identity.
    <SessionContext.Provider key={current} value={{ displayName: user.displayName, sub: user.sub, email: user.email, identity: `${user.sub}::${user.username}`, role: user.role, signOut: () => pick(undefined) }}>
      <DemoBanner current={current} onSwitch={() => pick(undefined)} />
      <AppRoutes />
    </SessionContext.Provider>
  );
}
