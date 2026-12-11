import { lazy, Suspense } from 'react';
import { Authenticator, useAuthenticator } from '@aws-amplify/ui-react';
import SignInPage from './components/SignInPage';
import { BrowserRouter } from 'react-router-dom';
import AppRoutes from './AppRoutes';
import { backendConfigured } from './lib/amplify';
import { SessionContext } from './lib/session';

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

  return (
    <Authenticator.Provider>
      <AuthGate />
    </Authenticator.Provider>
  );
}

/** Sin sesión: la página de inicio de sesión con la marca. Con sesión: la app. */
function AuthGate() {
  const { authStatus, user, signOut } = useAuthenticator((c) => [c.authStatus, c.user]);
  if (authStatus === 'configuring') return <p className="setup">Cargando…</p>;
  if (authStatus !== 'authenticated') return <SignInPage />;
  return (
    <SessionContext.Provider value={{ displayName: user?.signInDetails?.loginId?.split('@')[0], sub: user?.userId, email: user?.signInDetails?.loginId, signOut }}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </SessionContext.Provider>
  );
}
