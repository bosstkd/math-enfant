import { useEffect, useState } from 'react';
import { demarrerMiseAJour } from '../services/miseAJour.js';

// État de mise à jour (aJour / disponible / enCours) suivi en direct ; une recherche est lancée à l'ouverture.
export default function useMiseAJour() {
  const service = demarrerMiseAJour();
  const [etat, setEtat] = useState(service.etat);
  useEffect(() => {
    let actif = true;
    const desabonner = service.abonner(setEtat);
    service.chercher().then((e) => actif && setEtat(e));
    return () => {
      actif = false;
      desabonner();
    };
  }, [service]);
  return [etat, () => service.mettreAJour() && setEtat(service.etat())];
}
