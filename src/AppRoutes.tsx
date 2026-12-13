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
import Zulemom from './pages/Zulemom';
import YaVoy from './pages/YaVoy';
import { useParams } from 'react-router-dom';

function YaVoyRoute() {
  return <YaVoy token={useParams().token ?? ''} />;
}

/** The app's screens. Shared by the real app (behind the Authenticator) and demo mode. */
export default function AppRoutes() {
  return (
    <Routes>
      <Route path="zulemom" element={<Zulemom />} />
      {/* Demo: en la app real, App.tsx la muestra sin iniciar sesión. */}
      <Route path="voy/:token" element={<YaVoyRoute />} />
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/hoy" replace />} />
        <Route path="hoy" element={<Hoy />} />
        <Route path="familia" element={<Familia />} />
        <Route path="familia/:seccion" element={<Familia />} />
        <Route path="medicinas" element={<Medicinas />} />
        <Route path="analisis" element={<Analisis />} />
        <Route path="configuracion" element={<Configuracion />} />
        <Route path="configuracion/:seccion" element={<Configuracion />} />
        <Route path="cuenta" element={<Cuenta />} />
        <Route path="reporte" element={<Reporte />} />
        <Route path="ficha" element={<Ficha />} />
        <Route path="pastillero" element={<Pastillero />} />
        <Route path="*" element={<Navigate to="/hoy" replace />} />
      </Route>
    </Routes>
  );
}
