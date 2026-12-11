import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import Familia from './pages/Familia';
import Hoy from './pages/Hoy';
import Medicinas from './pages/Medicinas';
import Analisis from './pages/Analisis';
import Configuracion from './pages/Configuracion';
import Zulemom from './pages/Zulemom';

/** The app's screens. Shared by the real app (behind the Authenticator) and demo mode. */
export default function AppRoutes() {
  return (
    <Routes>
      <Route path="zulemom" element={<Zulemom />} />
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/hoy" replace />} />
        <Route path="hoy" element={<Hoy />} />
        <Route path="familia" element={<Familia />} />
        <Route path="medicinas" element={<Medicinas />} />
        <Route path="analisis" element={<Analisis />} />
        <Route path="configuracion" element={<Configuracion />} />
        <Route path="*" element={<Navigate to="/hoy" replace />} />
      </Route>
    </Routes>
  );
}
