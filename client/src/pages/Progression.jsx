import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Mascotte from '../components/Mascotte.jsx';
import TableauProgression from '../components/TableauProgression.jsx';
import { progressionLocale, synchroniserProgression } from '../services/progression.js';
import Dessin from '../components/Dessin.jsx';

export const MESSAGE_PROGRES = 'Regarde tous tes progrès !';

// Page « Mes progrès » : progression locale affichée tout de suite, puis complétée par le serveur.
export default function Progression() {
  const naviguer = useNavigate();
  const [progression, setProgression] = useState(progressionLocale);

  useEffect(() => {
    let actif = true;
    synchroniserProgression().then((p) => {
      if (actif) setProgression(p);
    });
    return () => {
      actif = false;
    };
  }, []);

  return (
    <main className="page progression">
      <button type="button" className="bouton-retour" onClick={() => naviguer('/')}>
        <Dessin nom="maison" /> Accueil
      </button>
      <h1 className="titre-app">Mes progrès</h1>
      <Mascotte message={MESSAGE_PROGRES} />
      <TableauProgression niveaux={progression.niveaux} series={progression.series} />
    </main>
  );
}
