import { lazy, Suspense, useEffect, useState } from 'react';
import { Authenticator, useAuthenticator } from '@aws-amplify/ui-react';
import { signOut as signOutAuth } from 'aws-amplify/auth';
import SignInPage from './components/SignInPage';
import { BrowserRouter } from 'react-router-dom';
import AppRoutes from './AppRoutes';
import { forgetTablet, readTabletCreds, signInTablet } from './lib/tabletLink';
import { backendConfigured } from './lib/amplify';
import { MEMBER_NAME_CHANGED, SessionContext } from './lib/session';
import { getClient } from './lib/client';

// Páginas sin sesión (memorial, ayuda, landing…): se descargan solo si se abren.
const YaVoy = lazy(() => import('./pages/YaVoy'));
const Tableta = lazy(() => import('./pages/Tableta'));
const Ayuda = lazy(() => import('./pages/Ayuda'));
const Privacidad = lazy(() => import('./pages/Privacidad'));
const Landing = lazy(() => import('./pages/Landing'));
const MemorialPublic = lazy(() => import('./pages/Memorial'));

// Demo mode (VITE_DEMO=true). __DEMO__ is a build-time constant: in a normal build this is `null`
// and the dynamic import is dropped, so no demo code reaches the production bundle.
const DemoRoot = __DEMO__ ? lazy(() => import('./demo/DemoRoot')) : null;

function SetupNotice() {
  return (
    <main className="setup">
      <h1>Falta configurar el backend</h1>
      <p>
        No existe <code>amplify_outputs.json</code>. Ejecuta <code>npx ampx sandbox</code> en otra terminal y
        recarga, o prueba sin backend con <code>npm run dev:demo</code>. Ver README.
      </p>
    </main>
  );
}

function AppInner() {
  if (DemoRoot) {
    return (
      <Suspense fallback={<p className="setup">Cargando demo…</p>}>
        <DemoRoot />
      </Suspense>
    );
  }
  // Estas dos páginas no usan el backend: se abren sin iniciar sesión ni configurar nada.
  // La ayuda tampoco pide iniciar sesión: sirve a quien aún decide si la app le conviene.
  if (/^\/ayuda\/?$/.test(window.location.pathname)) return <Ayuda standalone />;
  // El aviso de privacidad también se lee sin cuenta.
  if (/^\/privacidad\/?$/.test(window.location.pathname)) return <Privacidad standalone />;
  // El memorial que la familia comparte con un enlace: sin cuenta, y sin backend propio (habla con su Function URL).
  const mem = window.location.pathname.match(/^\/memorial\/([A-Za-z0-9_-]{20,64})\/?$/);
  if (mem) return <MemorialPublic token={mem[1]} />;
  // La página de entrada para quien evalúa: sin cuenta, con el demo como camino principal.
  if (/^\/amplifyyourideas\/?$/i.test(window.location.pathname)) return <Landing />;
  if (!backendConfigured) return <SetupNotice />;
  // El enlace "Ya voy" de los SMS de ayuda no pide iniciar sesión (el enlace es la credencial; ver pages/YaVoy.tsx).
  const voy = window.location.pathname.match(/^\/voy\/([A-Za-z0-9_-]{16,40})\/?$/);
  if (voy) return <YaVoy token={voy[1]} />;
  // Vincular la tableta de la persona: tampoco pide iniciar sesión (el código de Configuración es la credencial).
  if (/^\/tableta\/?$/.test(window.location.pathname)) return <Tableta />;

  return (
    <Authenticator.Provider>
      <AuthGate />
    </Authenticator.Provider>
  );
}

/** Las páginas se cargan por partes (lazy): mientras llega una, se muestra "Cargando…". */
export default function App() {
  return (
    <Suspense fallback={<p className="setup">Cargando…</p>}>
      <AppInner />
    </Suspense>
  );
}

/** Sin sesión: la página de inicio de sesión con la marca. Con sesión: la app. */
function AuthGate() {
  const { authStatus, user, signOut } = useAuthenticator((c) => [c.authStatus, c.user]);
  // El nombre es el que tiene en el equipo de cuidado ("Alejandro Mercado"), no la primera parte del correo.
  const [memberName, setMemberName] = useState<string>();
  const [version, setVersion] = useState(0);
  const sub = authStatus === 'authenticated' ? user?.userId : undefined;
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener(MEMBER_NAME_CHANGED, bump);
    return () => window.removeEventListener(MEMBER_NAME_CHANGED, bump);
  }, []);
  useEffect(() => {
    if (!sub) return;
    let alive = true;
    getClient()
      .models.CareMember.list({ filter: { cognitoSub: { eq: sub } }, limit: 1000 })
      .then(({ data }) => alive && setMemberName(data.find((m) => m.active !== false)?.displayName?.trim() || undefined))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [sub, version]);
  // La tableta vuelve a entrar sola con su cuenta guardada cuando la sesión vence (nadie le escribe nada a la persona).
  const [tabletRetry, setTabletRetry] = useState<'idle' | 'failed'>('idle');
  const tabletTrying = authStatus === 'unauthenticated' && tabletRetry === 'idle' && readTabletCreds() !== null;
  useEffect(() => {
    if (!tabletTrying) return;
    const creds = readTabletCreds();
    if (!creds) return;
    signInTablet(creds).catch((e: { name?: string }) => {
      // La desvincularon (o se borró la cuenta): se olvida y se vuelve a pedir el código.
      if (e?.name === 'NotAuthorizedException' || e?.name === 'UserNotFoundException') {
        forgetTablet();
        window.location.assign('/tableta');
      } else setTabletRetry('failed');
    });
  }, [tabletTrying]);
  useEffect(() => {
    if (tabletRetry !== 'failed') return;
    const t = setTimeout(() => setTabletRetry('idle'), 30_000);
    return () => clearTimeout(t);
  }, [tabletRetry]);
  if (authStatus === 'configuring' || tabletTrying) return <p className="setup">Cargando…</p>;
  if (authStatus !== 'authenticated') return tabletRetry === 'failed' ? <p className="setup">No hay conexión. La tableta lo vuelve a intentar sola en un momento.</p> : <SignInPage />;
  return (
    <SessionContext.Provider value={{ displayName: memberName ?? user?.signInDetails?.loginId?.split('@')[0], sub: user?.userId, email: user?.signInDetails?.loginId, signOut, signOutEverywhere: () => signOutAuth({ global: true }) }}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </SessionContext.Provider>
  );
}
