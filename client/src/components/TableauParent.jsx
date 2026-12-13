import { NOTIONS, trouverOperation } from '../data/operations.js';
import IconeOperation from './IconeOperation.jsx';
import { NIVEAU_MAX, NIVEAU_MIN, tauxReussite, totauxValides } from '../logique/progression.js';
import { peutDesactiver } from '../logique/reglages.js';

// Jeu « Dizaines et unités » : notion suivie mais sans réglage propre (proposé avec l'addition ou la soustraction).
export const NOTE_DIZAINES = 'Proposé avec l’addition ou la soustraction';

// Consultation des progrès et choix des opérations, pour le parent : par notion (4 opérations + dizaines),
// niveau atteint et taux de bonnes réponses (réussies du 1er coup). Case « Proposée » pour les opérations
// seulement ; la ligne des dizaines est en lecture seule (aucun réglage propre).
export default function TableauParent({ niveaux = {}, totaux = {}, actives = [], onBasculer }) {
  return (
    <ul className="tableau-parent" aria-label="Progrès par opération">
      {NOTIONS.map((notion) => {
        const t = totauxValides(totaux[notion.id]);
        const taux = tauxReussite(t);
        const operation = Boolean(trouverOperation(notion.id));
        return (
          <li
            key={notion.id}
            className="tableau-parent__ligne"
            style={{ '--couleur': notion.couleur }}
            data-testid={`parent-${notion.id}`}
            data-reglable={operation}
          >
            <IconeOperation operation={notion} taille={48} />
            <div className="tableau-parent__detail">
              <strong className="tableau-parent__libelle">{notion.libelle}</strong>
              <span data-testid="niveau">
                Niveau {niveaux[notion.id] ?? NIVEAU_MIN} sur {NIVEAU_MAX}
              </span>
              <span data-testid="taux">
                {taux === null
                  ? 'Pas encore pratiquée'
                  : `Bonnes réponses : ${taux} % (${t.bonnes} sur ${t.exercices})`}
              </span>
              {operation ? (
                <label className="tableau-parent__choix">
                  <input
                    type="checkbox"
                    checked={actives.includes(notion.id)}
                    disabled={!peutDesactiver(actives, notion.id)}
                    onChange={() => onBasculer?.(notion.id)}
                  />{' '}
                  Proposée à l’enfant
                </label>
              ) : (
                <span className="tableau-parent__note" data-testid="note">
                  {NOTE_DIZAINES}
                </span>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
