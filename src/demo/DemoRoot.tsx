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
import { phoneEnabled, phoneMock } from '../lib/phone';
import { SessionContext } from '../lib/session';
import { setUploadOverride } from '../lib/storage';
import alejandro1 from './audio/alejandro-1.mp3';
import sofi1 from './audio/sofi-1.mp3';
import sofi2 from './audio/sofi-2.mp3';
import { createDemoClient } from './demoClient';
import { createMemoryModels, type Tables } from './memoryModels';
import { DEMO_AUDIO_KEYS, DEMO_USERS, seedDemo } from './seed';
import './demo.css';

type DemoUserKey = keyof typeof DEMO_USERS;
const STATE_KEY = 'zc.demo.v2';
const AUDIO_KEY = 'zc.demo.audio';
const ROLE_KEY = 'zc.demo.persona';

const BUNDLED_AUDIO: { [key: string]: string } = {
  [DEMO_AUDIO_KEYS.sofi1]: sofi1,
  [DEMO_AUDIO_KEYS.sofi2]: sofi2,
  [DEMO_AUDIO_KEYS.alejandro1]: alejandro1,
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
    saveTimer = window.setTimeout(() => localStorage.setItem(STATE_KEY, JSON.stringify({ version: 1, tables })), 150);
  },
});

/** Recordings made during the demo: localStorage when they fit, memory otherwise (lost on reload). */
const memoryAudio = new Map<string, string>();
const audioUrl = async (s3Key: string) =>
  BUNDLED_AUDIO[s3Key] ?? readJson<{ [k: string]: string }>(AUDIO_KEY)?.[s3Key] ?? memoryAudio.get(s3Key) ?? sofi1;

const client = createDemoClient(store, { identity: () => DEMO_USERS[persona ?? 'ROSA'], audioUrl, appUrl: window.location.origin });
setClientOverride(client);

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

function resetDemo() {
  if (!window.confirm('¿Reiniciar la demo? Se borran los cambios y se vuelven a crear los datos de ejemplo con la hora actual.')) return;
  localStorage.removeItem(STATE_KEY);
  localStorage.removeItem(AUDIO_KEY);
  window.location.assign('/');
}

// ---- UI --------------------------------------------------------------------------------------------
function DemoBanner({ current, onSwitch }: { current: DemoUserKey; onSwitch: () => void }) {
  const user = DEMO_USERS[current];
  const simulateCall = () => {
    const fn = (window as unknown as { simulateCall?: (n: string) => void }).simulateCall;
    if (fn) fn('5512345678');
    else window.alert('Primero abra la pantalla de la persona mayor (ruta /zulemom) y toque “Activar llamadas”.');
  };
  return (
    <div className="demo-banner" role="region" aria-label="Modo demo">
      <p>
        <strong>MODO DEMO</strong> <span>Datos de ejemplo guardados en este navegador. Sin AWS.</span>{' '}
        <span className="demo-who">Usted es: {user.displayName} ({user.role === 'FAMILY' ? 'familia' : 'cuidadora'})</span>
      </p>
      <div className="demo-actions">
        {phoneEnabled && phoneMock && (
          <button type="button" className="demo-btn" onClick={simulateCall}>
            Simular llamada de Alejandro
          </button>
        )}
        <button type="button" className="demo-btn" onClick={onSwitch}>
          Cambiar de persona
        </button>
        <button type="button" className="demo-btn" onClick={resetDemo}>
          Reiniciar demo
        </button>
      </div>
    </div>
  );
}

function RolePicker({ onPick }: { onPick: (r: DemoUserKey) => void }) {
  return (
    <main className="demo-picker" aria-labelledby="t-demo">
      <p className="demo-pill">MODO DEMO</p>
      <h1 id="t-demo">zulemom-care</h1>
      <p>Pruebe la app con datos de ejemplo. Nada se envía a internet.</p>
      <button type="button" className="demo-choice" onClick={() => onPick('ALEJANDRO')}>
        Entrar como Alejandro (familia)
      </button>
      <button type="button" className="demo-choice" onClick={() => onPick('GABY')}>
        Entrar como Gaby (familia)
      </button>
      <button type="button" className="demo-choice" onClick={() => onPick('PACO')}>
        Entrar como Paco (familia)
      </button>
      <button type="button" className="demo-choice" onClick={() => onPick('ROSA')}>
        Entrar como Rosa (cuidadora)
      </button>
      <p className="help">La familia (Alejandro, Gaby y Paco) ve alertas, configuración y administra medicinas. Rosa registra tomas y cuidados.</p>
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
    <BrowserRouter>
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
  if (!current) return <RolePicker onPick={(r) => { pick(r); navigate('/hoy'); }} />;
  const user = DEMO_USERS[current];
  return (
    // key: remount the screens when the persona changes, so they reload with the new identity.
    <SessionContext.Provider key={current} value={{ displayName: user.displayName, sub: user.sub, role: user.role, signOut: () => pick(undefined) }}>
      <DemoBanner current={current} onSwitch={() => pick(undefined)} />
      <AppRoutes />
    </SessionContext.Provider>
  );
}
