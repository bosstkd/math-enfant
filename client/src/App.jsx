import { Navigate, Route, Routes } from 'react-router-dom';
import Accueil from './pages/Accueil.jsx';
import EspaceOperation from './pages/EspaceOperation.jsx';
import Progression from './pages/Progression.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Accueil />} />
      <Route path="/operation/:id" element={<EspaceOperation />} />
      <Route path="/progression" element={<Progression />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
