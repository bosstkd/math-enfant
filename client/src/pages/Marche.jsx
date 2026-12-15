import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import BandeauArgent from '../components/BandeauArgent.jsx';
import Dessin from '../components/Dessin.jsx';
import Etoiles from '../components/Etoiles.jsx';
import Exercice from '../components/Exercice.jsx';
import PorteMonnaie from '../components/PorteMonnaie.jsx';
import PresentationJeu from '../components/PresentationJeu.jsx';
import { ETALS, trouverEtal } from '../data/marche.js';
import useBrouillon from '../hooks/useBrouillon.js';
import useNiveauOperation from '../hooks/useNiveauOperation.js';
import { plateauValide, totalPlateau } from '../logique/boutique.js';
import { genererSerieMarche, proposeMarche } from '../logique/marche.js';
import { operationActive } from './EspaceOperation.jsx';

export const MESSAGE_MARCHE = 'Paie le panier !';
export const MESSAGE_ETALS = 'Choisis un étal !';
export const PRESENTATION_MARCHE = 'Bienvenue au marché : choisis un étal, puis paie ton panier avec l’argent du jeu !';

// Le marché (route /operation/:id/marche) : seulement dans l'espace Addition, et si le parent l'a activée ;
// sinon retour à l'accueil. Même niveau et même progression (notion « addition ») que l'espace Addition.
export default function Marche() {
  const { id } = useParams();
  const operation = operationActive(id);
  if (!operation || !proposeMarche(operation.id)) return <Navigate to="/" replace />;
  return <JeuMarche operation={operation} />;
}

function JeuMarche({ operation }) {
  const naviguer = useNavigate();
  const [niveau, finSerie] = useNiveauOperation(operation.id);
  const [etal, setEtal] = useState(null);

  return (
    <main className="page boutique marche" style={{ '--couleur': operation.couleur }}>
      <button type="button" className="bouton-retour" onClick={() => naviguer(`/operation/${operation.id}`)}>
        <Dessin nom="fleche-retour" /> {operation.libelle}
      </button>
      <div className="boutique__decor" aria-hidden="true">
        <span className="boutique__store" />
        <span className="boutique__vitrine">
          <Dessin nom="etal" />
        </span>
      </div>
      <h1 className="boutique__titre">Le marché</h1>
      <BandeauArgent />
      <Etoiles niveau={niveau} />
      <PresentationJeu jeu="marche" message={PRESENTATION_MARCHE} />
      {etal ? (
        <>
          <button type="button" className="bouton-etal bouton-etal--choisi" onClick={() => setEtal(null)} data-testid="etal-choisi">
            <Dessin nom={etal.dessin} /> {etal.nom}
          </button>
          <Exercice
            key={etal.id}
            operation={operation}
            niveau={niveau}
            onFinSerie={finSerie}
            generer={(_operation, n, aleatoire) => genererSerieMarche(etal.id, n, aleatoire)}
            Enonce={EnoncePanier}
            messageDebut={MESSAGE_MARCHE}
            memoriser={`marche-${etal.id}`}
          />
        </>
      ) : (
        <ChoixEtal onChoisir={(id) => setEtal(trouverEtal(id))} />
      )}
    </main>
  );
}

// Trois étals thématiques à toucher.
function ChoixEtal({ onChoisir }) {
  return (
    <section className="marche__etals" aria-label="Étals">
      <p className="marche__consigne">{MESSAGE_ETALS}</p>
      {ETALS.map((etal) => (
        <button key={etal.id} type="button" className="bouton-etal" data-testid={`etal-${etal.id}`} onClick={() => onChoisir(etal.id)}>
          <Dessin nom={etal.dessin} /> {etal.nom}
        </button>
      ))}
    </section>
  );
}

// Un panier : 2 ou 3 objets illustrés avec leur prix, porte-monnaie (montant posé affiché) et « Valider ».
// L'argent posé est gardé par <Exercice> (brouillon) : retrouvé après « Réessayer ».
function EnoncePanier({ exercice, onRepondre, brouillon, onBrouillon }) {
  const [valeurs, setValeurs] = useBrouillon(brouillon, onBrouillon, plateauValide);
  return (
    <div className="boutique__enonce" data-testid="enonce-marche">
      <ul className="boutique__panier" aria-label="Panier">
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
      <PorteMonnaie valeurs={valeurs} onChange={setValeurs} montantVisible />
      <button type="button" className="bouton-valider" onClick={() => onRepondre(totalPlateau(valeurs))}>
        Valider
      </button>
    </div>
  );
}
