// Partie en cours (séries de calcul `calcul-<op>`, petite boutique `boutique-<op>`, marché `marche-<étal>` ou `monnaie-<étal>`, panier `panier-sachets` ou `panier-partage`, grenouille `grenouille-<op>`, balance `balance-<op>`, dizaines `dizaines-<mode>`) :
// retrouvée telle quelle si l'enfant quitte puis revient, pour que la série de 5 soit terminée et enregistrée
// comme les autres (pas d'enregistrement par réponse).
// Pur : la lecture / écriture locale est dans services/parties.js.

// Partie relue : `{ niveau, serie, index, premiers, brouillon }` jouée à `niveau` sur l'opération `operation`,
// sinon null (illisible, autre opération, autre niveau, déjà terminée).
export function partieValide(partie, { operation, niveau }) {
  if (!partie || typeof partie !== 'object' || partie.niveau !== niveau) return null;
  const { serie, index, premiers } = partie;
  if (!Array.isArray(serie) || serie.length === 0) return null;
  if (!serie.every((e) => e && e.operation === operation && Number.isFinite(e.resultat))) return null;
  if (!Number.isInteger(index) || index < 0 || index >= serie.length) return null;
  if (!Array.isArray(premiers) || premiers.length > index + 1) return null;
  if (!premiers.every((p, i) => typeof p === 'boolean' || (p === null && i === index))) return null;
  return {
    niveau,
    serie,
    index,
    premiers: premiers.map((p) => (p === null ? undefined : p)),
    brouillon: partie.brouillon ?? null,
  };
}
