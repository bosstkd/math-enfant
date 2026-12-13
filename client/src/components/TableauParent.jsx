import { OPERATIONS } from '../data/operations.js';
import IconeOperation from './IconeOperation.jsx';
import { NIVEAU_MAX, NIVEAU_MIN, tauxReussite, totauxValides } from '../logique/progression.js';
import { peutDesactiver } from '../logique/reglages.js';

// Consultation des progrès et choix des opérations, pour le parent :
// par opération, niveau atteint, taux de bonnes réponses (réussies du 1er coup) et case « Proposée ».
export default function TableauParent({ niveaux = {}, totaux = {}, actives = [], onBasculer }) {
  return (
    <ul className="tableau-parent" aria-label="Progrès par opération">
      {OPERATIONS.map((op) => {
        const t = totauxValides(totaux[op.id]);
        const taux = tauxReussite(t);
        const active = actives.includes(op.id);
        const verrouillee = !peutDesactiver(actives, op.id);
        return (
          <li key={op.id} className="tableau-parent__ligne" style={{ '--couleur': op.couleur }} data-testid={`parent-${op.id}`}>
            <IconeOperation operation={op} taille={48} />
            <div className="tableau-parent__detail">
              <strong className="tableau-parent__libelle">{op.libelle}</strong>
              <span data-testid="niveau">
                Niveau {niveaux[op.id] ?? NIVEAU_MIN} sur {NIVEAU_MAX}
              </span>
              <span data-testid="taux">
                {taux === null
                  ? 'Pas encore pratiquée'
                  : `Bonnes réponses : ${taux} % (${t.bonnes} sur ${t.exercices})`}
              </span>
              <label className="tableau-parent__choix">
                <input
                  type="checkbox"
                  checked={active}
                  disabled={verrouillee}
                  onChange={() => onBasculer?.(op.id)}
                />{' '}
                Proposée à l’enfant
              </label>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
