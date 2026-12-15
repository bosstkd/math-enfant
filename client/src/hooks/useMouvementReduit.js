import { useEffect, useState } from 'react';
import { mouvementReduit, suivreMouvementReduit } from '../services/mouvement.js';

// Préférence « réduire les animations » de l'appareil, suivie en direct (services/mouvement.js).
export default function useMouvementReduit() {
  const [reduit, setReduit] = useState(() => mouvementReduit());
  useEffect(() => {
    setReduit(mouvementReduit());
    return suivreMouvementReduit(setReduit);
  }, []);
  return reduit;
}
