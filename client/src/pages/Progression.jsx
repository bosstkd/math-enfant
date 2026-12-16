import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Mascotte from '../components/Mascotte.jsx';
import TableauProgression from '../components/TableauProgression.jsx';
import { MESSAGE_HORS_CONNEXION, expressionDe } from '../logique/mascotte.js';
import { chargerProgression, progressionLocale } from '../services/progression.js';
import Dessin from '../components/Dessin.jsx';

export const MESSAGE_PROGRES = 'Regarde tous tes progrès !';

// Page « Mes progrès » : progression locale affichée tout de suite, puis complétée par le serveur.
// Serveur injoignable : Pilou rassure l'enfant (MESSAGE_HORS_CONNEXION), la progression locale reste affichée.
export default function Progression() {
  const naviguer = useNavigate();
  const [progression, setProgression] = useState(progressionLocale);
  const [horsConnexion, setHorsConnexion] = useState(false);

  useEffect(() => {
    let actif = true;
    chargerProgression().then((r) => {
      if (!actif) return;
      setProgression(r.progression);
      setHorsConnexion(r.horsConnexion);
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
      {horsConnexion ? (
        <Mascotte message={MESSAGE_HORS_CONNEXION} expression={expressionDe('horsConnexion')} />
      ) : (
        <Mascotte message={MESSAGE_PROGRES} />
      )}
      <TableauProgression niveaux={progression.niveaux} series={progression.series} />
    </main>
  );
}
