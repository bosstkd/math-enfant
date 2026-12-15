import { useEffect, useState } from 'react';
import { demarrerInstallation } from '../services/installation.js';

// État d'installation (disponible / ios / installee / autre-navigateur) suivi en direct, et action « installer ».
export default function useInstallation() {
  const service = demarrerInstallation();
  const [etat, setEtat] = useState(service.etat);
  useEffect(() => {
    setEtat(service.etat());
    return service.abonner(setEtat);
  }, [service]);
  return [etat, () => service.installer().then(() => setEtat(service.etat()))];
}
