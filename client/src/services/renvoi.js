import { envoisAlbumEnAttente, envoyerAlbumEnAttente } from './album.js';
import { envoisEnAttente, envoyerEnAttente } from './progression.js';
import { envoyerReglagesEnAttente, reglagesEnAttente } from './reglages.js';

// Renvoi automatique de ce qui n'a pas encore été reçu par le serveur (progression, réglages et album),
// sans attendre la fin de série suivante : au démarrage et à chaque changement d'écran (App),
// au retour du réseau (`online`) et quand l'application redevient visible.
// Aucune minuterie : on ne relance que sur un événement (pas de setTimeout/setInterval).

// Relance les envois en attente (rien à faire → aucun appel réseau). Ne rejette jamais.
export async function relancerEnvois() {
  const envois = [];
  if (envoisEnAttente().length > 0) envois.push(envoyerEnAttente());
  if (reglagesEnAttente()) envois.push(envoyerReglagesEnAttente());
  if (envoisAlbumEnAttente().length > 0) envois.push(envoyerAlbumEnAttente());
  await Promise.allSettled(envois);
}

// Abonne la relance aux événements du navigateur ; renvoie la fonction de désabonnement.
export function demarrerRenvoiAutomatique(fenetre = globalThis.window, doc = globalThis.document) {
  const relancer = () => {
    relancerEnvois();
  };
  const siVisible = () => {
    if (doc?.visibilityState !== 'hidden') relancer();
  };
  fenetre?.addEventListener('online', relancer);
  doc?.addEventListener('visibilitychange', siVisible);
  return () => {
    fenetre?.removeEventListener('online', relancer);
    doc?.removeEventListener('visibilitychange', siVisible);
  };
}
