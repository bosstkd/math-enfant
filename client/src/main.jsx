import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { enregistrerServiceWorker } from './services/applicationInstallable.js';
import { demarrerInstallation } from './services/installation.js';
import './theme.css';
import './styles.css';

// Invite d'installation interceptée dès le chargement, avant le premier rendu (story #245) : mise en attente pour le
// seul bouton du mode parent, jamais montrée dans l'espace enfant.
demarrerInstallation();

// basename = préfixe BASE_HREF fourni au build (import.meta.env.BASE_URL).
const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter basename={basename}>
      <App />
    </BrowserRouter>
  </StrictMode>,
);

// Application installable (story #244) : service worker du build de production seulement.
enregistrerServiceWorker({ production: import.meta.env.PROD, base: import.meta.env.BASE_URL });
