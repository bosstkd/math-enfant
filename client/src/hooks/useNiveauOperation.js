import { useEffect, useState } from 'react';
import { enregistrerNiveau, niveauLocal, synchroniserNiveaux } from '../services/progression.js';

// Niveau d'une opération (1 à 3) partagé par l'espace d'exercices et ses jeux (petite boutique) :
// lu dans le navigateur, complété par le serveur (max), mis à jour et enregistré en fin de série.
// Renvoie [niveau, finSerie] ; `finSerie(bilan)` reçoit le bilan de <Exercice> (`onFinSerie`).
export default function useNiveauOperation(operationId) {
  const [niveau, setNiveau] = useState(() => niveauLocal(operationId));

  useEffect(() => {
    let actif = true;
    synchroniserNiveaux().then((niveaux) => {
      if (actif) setNiveau((n) => Math.max(n, niveaux[operationId]));
    });
    return () => {
      actif = false;
    };
  }, [operationId]);

  function finSerie(bilan) {
    setNiveau((n) => Math.max(n, bilan.niveau));
    enregistrerNiveau(operationId, bilan.niveau, { niveau: bilan.niveauSerie, bonnes: bilan.bonnes });
  }

  return [niveau, finSerie];
}
