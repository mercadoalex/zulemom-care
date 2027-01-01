import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import Familia from './pages/Familia';
import Hoy from './pages/Hoy';
import Medicinas from './pages/Medicinas';
import Analisis from './pages/Analisis';
import Configuracion from './pages/Configuracion';
import Cuenta from './pages/Cuenta';
import Reporte from './pages/Reporte';
import Ficha from './pages/Ficha';
import Pastillero from './pages/Pastillero';
import Tableta from './pages/Tableta';
import Ayuda from './pages/Ayuda';
import Privacidad from './pages/Privacidad';
import MemorialPublic from './pages/Memorial';
import Zulemom from './pages/Zulemom';
import YaVoy from './pages/YaVoy';
import { useLocation, useParams } from 'react-router-dom';
import { useRole } from './lib/roles';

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
    </TabletOnly>
  );
}
