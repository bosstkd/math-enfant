import { Navigate, useNavigate, useParams } from 'react-router-dom';
import BandeauArgent from '../components/BandeauArgent.jsx';
import Etoiles from '../components/Etoiles.jsx';
import Dessin from '../components/Dessin.jsx';
import Exercice from '../components/Exercice.jsx';
import Partage from '../components/Partage.jsx';
import PresentationJeu from '../components/PresentationJeu.jsx';
import PorteMonnaie, { Argent } from '../components/PorteMonnaie.jsx';
import useBrouillon from '../hooks/useBrouillon.js';
import useNiveauOperation from '../hooks/useNiveauOperation.js';
import { genererSerieBoutique, plateauValide, proposeBoutique, totalPlateau } from '../logique/boutique.js';
import { operationActive } from './EspaceOperation.jsx';
import { styleMonde } from '../data/mondes.js';

// Bulle de Pilou au début de chaque énoncé.
export const MESSAGES_BOUTIQUE = {
  addition: 'Compose le total !',
  soustraction: 'Rends la monnaie !',
  multiplication: 'Compose le total !',
  division: 'Partage en parts égales !',
};

// Présentation du jeu par Pilou (première ouverture, puis bouton « Présentation »).
export const PRESENTATION_BOUTIQUE = 'Bienvenue à la boutique : achète, rends la monnaie ou partage avec l’argent du jeu !';

// Petite boutique (route /operation/:id/boutique) : addition (payer le panier), soustraction (rendre la monnaie),
// multiplication (payer N fois le même article) et division (partager entre 2 à 5 enfants).
// Uniquement pour une opération proposée par la boutique et activée par le parent ; sinon retour à l'accueil.
export default function Boutique() {
  const { id } = useParams();
  const operation = operationActive(id);
  if (!operation || !proposeBoutique(operation.id)) return <Navigate to="/" replace />;
  return <JeuBoutique key={operation.id} operation={operation} />;
}

function JeuBoutique({ operation }) {
  const naviguer = useNavigate();
  // Même niveau et même progression que l'espace de l'opération.
  const [niveau, finSerie] = useNiveauOperation(operation.id);

  return (
    <main className="page boutique decor-monde" data-monde={operation.id} style={styleMonde(operation)}>
      <button type="button" className="bouton-retour" onClick={() => naviguer(`/operation/${operation.id}`)}>
        <Dessin nom="fleche-retour" /> {operation.libelle}
      </button>
      <div className="boutique__decor" aria-hidden="true">
        <span className="boutique__store" />
        <span className="boutique__vitrine">
          <Dessin nom="boutique" />
        </span>
      </div>
      <h1 className="boutique__titre">Petite boutique</h1>
      <BandeauArgent />
      <Etoiles niveau={niveau} />
      <PresentationJeu jeu="boutique" message={PRESENTATION_BOUTIQUE} />
      <Exercice
        operation={operation}
        niveau={niveau}
        onFinSerie={finSerie}
        generer={genererSerieBoutique}
        Enonce={EnonceBoutique}
        messageDebut={MESSAGES_BOUTIQUE[operation.id]}
        memoriser={`boutique-${operation.id}`}
      />
    </main>
  );
}

// Un énoncé : partage (division), ou achat payé avec le porte-monnaie. L'argent posé / le partage est gardé
// par <Exercice> (brouillon) : retrouvé après « Réessayer » pour corriger.
function EnonceBoutique(props) {
  return (
    <div className="boutique__enonce" data-testid="enonce-boutique">
      {props.exercice.operation === 'division' ? <Partage {...props} /> : <Achat {...props} />}
    </div>
  );
}

// Achat : articles illustrés avec leur prix (multiplication : N fois le même), somme donnée (soustraction),
// porte-monnaie et « Valider ».
function Achat({ exercice, onRepondre, brouillon, onBrouillon }) {
  const [valeurs, setValeurs] = useBrouillon(brouillon, onBrouillon, plateauValide);
  const quantite = exercice.operation === 'multiplication';
  return (
    <>
      <ul className={`boutique__panier${quantite ? ' boutique__panier--quantite' : ''}`} aria-label="Panier">
        {exercice.articles.map((article, i) => (
          <li key={i} className="article" data-testid={`article-${article.id}`}>
            <span className="article__illustration" role="img" aria-label={article.nom}>
              <Dessin nom={article.dessin} />
            </span>
            <span className="article__nom">{article.nom}</span>
            <span className="article__prix" data-testid="prix">
              {article.prix} €
            </span>
          </li>
        ))}
      </ul>
      {exercice.operation === 'soustraction' && (
        <p className="boutique__paye" data-testid="paye">
          Tu donnes <Argent valeur={exercice.paye} />
          <span className="visuellement-cache">{exercice.paye} €</span>
        </p>
      )}
      <PorteMonnaie valeurs={valeurs} onChange={setValeurs} />
      <button type="button" className="bouton-valider" onClick={() => onRepondre(totalPlateau(valeurs))}>
        Valider
      </button>
    </>
  );
}
