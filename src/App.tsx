import { lazy, Suspense, useEffect, useState } from 'react';
import { Authenticator, useAuthenticator } from '@aws-amplify/ui-react';
import SignInPage from './components/SignInPage';
import { BrowserRouter } from 'react-router-dom';
import AppRoutes from './AppRoutes';
import YaVoy from './pages/YaVoy';
import { backendConfigured } from './lib/amplify';
import { MEMBER_NAME_CHANGED, SessionContext } from './lib/session';
import { getClient } from './lib/client';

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

export default function App() {
  if (DemoRoot) {
    return (
      <Suspense fallback={<p className="setup">Cargando demo…</p>}>
        <DemoRoot />
      </Suspense>
    );
  }
  if (!backendConfigured) return <SetupNotice />;
  // El enlace "Ya voy" de los SMS de ayuda no pide iniciar sesión (el enlace es la credencial; ver pages/YaVoy.tsx).
  const voy = window.location.pathname.match(/^\/voy\/([A-Za-z0-9_-]{16,40})\/?$/);
  if (voy) return <YaVoy token={voy[1]} />;

  return (
    <Authenticator.Provider>
      <AuthGate />
    </Authenticator.Provider>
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
  if (authStatus === 'configuring') return <p className="setup">Cargando…</p>;
  if (authStatus !== 'authenticated') return <SignInPage />;
  return (
    <SessionContext.Provider value={{ displayName: memberName ?? user?.signInDetails?.loginId?.split('@')[0], sub: user?.userId, email: user?.signInDetails?.loginId, signOut }}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </SessionContext.Provider>
  );
}
