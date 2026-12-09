import { Authenticator } from '@aws-amplify/ui-react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import Familia from './pages/Familia';
import Hoy from './pages/Hoy';
import Medicinas from './pages/Medicinas';
import Zulemom from './pages/Zulemom';
import { backendConfigured } from './lib/amplify';

function SetupNotice() {
  return (
    <main className="setup">
      <h1>Falta configurar el backend</h1>
      <p>
        No existe <code>amplify_outputs.json</code>. Ejecuta <code>npx ampx sandbox</code> en otra terminal y
        recarga. Ver README.
      </p>
    </main>
  );
}

export default function App() {
  if (!backendConfigured) return <SetupNotice />;

  return (
    <Authenticator>
      {({ signOut, user }) => (
        <BrowserRouter>
          <Routes>
            <Route path="zulemom" element={<Zulemom />} />
            <Route element={<Layout onSignOut={signOut} email={user?.signInDetails?.loginId} />}>
              <Route index element={<Navigate to="/hoy" replace />} />
              <Route path="hoy" element={<Hoy />} />
              <Route path="familia" element={<Familia />} />
              <Route path="medicinas" element={<Medicinas />} />
              <Route path="*" element={<Navigate to="/hoy" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      )}
    </Authenticator>
  );
}
