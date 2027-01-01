import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import Hoy from './pages/Hoy';
import { useLocation, useParams } from 'react-router-dom';
import { useRole } from './lib/roles';

// Cada pantalla se descarga cuando se abre (Hoy va en el paquete inicial: es la primera que se ve).
const Familia = lazy(() => import('./pages/Familia'));
const Medicinas = lazy(() => import('./pages/Medicinas'));
const Analisis = lazy(() => import('./pages/Analisis'));
const Configuracion = lazy(() => import('./pages/Configuracion'));
const Cuenta = lazy(() => import('./pages/Cuenta'));
const Reporte = lazy(() => import('./pages/Reporte'));
const Ficha = lazy(() => import('./pages/Ficha'));
const Pastillero = lazy(() => import('./pages/Pastillero'));
const Tableta = lazy(() => import('./pages/Tableta'));
const Ayuda = lazy(() => import('./pages/Ayuda'));
const Privacidad = lazy(() => import('./pages/Privacidad'));
const Zulemom = lazy(() => import('./pages/Zulemom'));
const YaVoy = lazy(() => import('./pages/YaVoy'));
const MemorialPublic = lazy(() => import('./pages/Memorial'));

function MemorialRoute() {
  return <MemorialPublic token={useParams().token ?? ''} />;
}

function YaVoyRoute() {
  return <YaVoy token={useParams().token ?? ''} />;
}

/** La cuenta de la tableta solo abre la pantalla de la persona: cualquier otra ruta la lleva ahí. */
function TabletOnly({ children }: { children: React.ReactNode }) {
  const role = useRole();
  const { pathname } = useLocation();
  if (role === 'TABLET' && !pathname.startsWith('/zulemom')) return <Navigate to="/zulemom" replace />;
  return <>{children}</>;
}

/** The app's screens. Shared by the real app (behind the Authenticator) and demo mode. */
export default function AppRoutes() {
  return (
    <TabletOnly>
    <Suspense fallback={<p className="setup"><span className="spin" aria-hidden="true" /> Cargando…</p>}>
    <Routes>
      <Route path="zulemom" element={<Zulemom />} />
      {/* Demo: en la app real, App.tsx la muestra sin iniciar sesión. */}
      <Route path="voy/:token" element={<YaVoyRoute />} />
      <Route path="tableta" element={<Tableta />} />
      {/* Demo: en la app real, App.tsx la muestra sin iniciar sesión. */}
      <Route path="memorial/:token" element={<MemorialRoute />} />
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/hoy" replace />} />
        <Route path="hoy" element={<Hoy />} />
        <Route path="familia" element={<Familia />} />
        <Route path="familia/:seccion" element={<Familia />} />
        <Route path="familia/:seccion/:sub" element={<Familia />} />
        <Route path="medicinas" element={<Medicinas />} />
        <Route path="analisis" element={<Analisis />} />
        <Route path="configuracion" element={<Configuracion />} />
        <Route path="configuracion/:seccion" element={<Configuracion />} />
        <Route path="cuenta" element={<Cuenta />} />
        <Route path="ayuda" element={<Ayuda />} />
        <Route path="privacidad" element={<Privacidad />} />
        <Route path="reporte" element={<Reporte />} />
        <Route path="ficha" element={<Ficha />} />
        <Route path="pastillero" element={<Pastillero />} />
        <Route path="*" element={<Navigate to="/hoy" replace />} />
      </Route>
    </Routes>
    </Suspense>
    </TabletOnly>
  );
}
