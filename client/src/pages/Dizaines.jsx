import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import Assemblage from '../components/Assemblage.jsx';
import BarreDix from '../components/BarreDix.jsx';
import CubeUnite from '../components/CubeUnite.jsx';
import Etoiles from '../components/Etoiles.jsx';
import Exercice from '../components/Exercice.jsx';
import IconeOperation from '../components/IconeOperation.jsx';
import PlateauDizaines from '../components/PlateauDizaines.jsx';
import PresentationJeu from '../components/PresentationJeu.jsx';
import { JEU_DIZAINES } from '../data/operations.js';
import useNiveauOperation from '../hooks/useNiveauOperation.js';
import {
  ICONES_MODES,
  LIBELLES_MODES,
  MAX_PAR_SORTE,
  MESSAGES_DIZAINES,
  MODES_DIZAINES,
  PLATEAU_VIDE,
  genererSerieDizaines,
  proposeDizaines,
  valeurAssemblage,
} from '../logique/dizaines.js';
import { operationsActivesLocales } from '../services/reglages.js';

// Présentation du jeu par Pilou (première ouverture, puis bouton « Présentation »).
export const PRESENTATION_DIZAINES = 'Une barre vaut dix cubes : construis et lis les nombres !';

// Jeu « Dizaines et unités » (route /dizaines) : proposé si l'addition ou la soustraction est activée par le parent,
// sinon retour à l'accueil. Trois modes (Composer, Lire, Décomposer) ; niveau et progression propres
// (notion `dizaines`), enregistrés en fin de série comme pour les opérations.
export default function Dizaines() {
  if (!proposeDizaines(operationsActivesLocales())) return <Navigate to="/" replace />;
  return <JeuDizaines />;
}

function JeuDizaines() {
  const naviguer = useNavigate();
  const [niveau, finSerie] = useNiveauOperation(JEU_DIZAINES.id);
  const [mode, setMode] = useState(MODES_DIZAINES[0]);

  return (
    <main className="page dizaines" style={{ '--couleur': JEU_DIZAINES.couleur }}>
      <button type="button" className="bouton-retour" onClick={() => naviguer('/')}>
        <span aria-hidden="true">🏠</span> Accueil
      </button>
      <h1 className="espace-operation__titre">
        <IconeOperation operation={JEU_DIZAINES} taille={72} />
        <span>{JEU_DIZAINES.libelle}</span>
      </h1>
      <Etoiles niveau={niveau} />
      <PresentationJeu jeu="dizaines" message={PRESENTATION_DIZAINES} />
      <div className="dizaines__modes" role="group" aria-label="Modes">
        {MODES_DIZAINES.map((m) => (
          <button key={m} type="button" className="bouton-mode" aria-pressed={m === mode} onClick={() => setMode(m)}>
            <span aria-hidden="true">{ICONES_MODES[m]}</span>
            {LIBELLES_MODES[m]}
          </button>
        ))}
      </div>
      <Exercice
        key={mode}
        operation={JEU_DIZAINES}
        niveau={niveau}
        onFinSerie={finSerie}
        generer={(_id, n, aleatoire) => genererSerieDizaines(mode, n, aleatoire)}
        Enonce={EnonceDizaines}
        messageDebut={MESSAGES_DIZAINES[mode]}
      />
    </main>
  );
}

function EnonceDizaines({ exercice, onRepondre }) {
  if (exercice.mode === 'lire') return <Lire exercice={exercice} onRepondre={onRepondre} />;
  if (exercice.mode === 'decomposer') return <Decomposer exercice={exercice} onRepondre={onRepondre} />;
  return <Composer exercice={exercice} onRepondre={onRepondre} />;
}

// Grand nombre à construire ou à décomposer.
function NombreCible({ nombre }) {
  return (
    <p className="dizaines__nombre" data-testid="nombre-cible">
      {nombre}
    </p>
  );
}

// Mode « Composer » : poser barres et cubes sur le plateau, puis « Valider ».
function Composer({ exercice, onRepondre }) {
  const [plateau, setPlateau] = useState(PLATEAU_VIDE);
  return (
    <div className="dizaines__enonce" data-testid="enonce-dizaines">
      <NombreCible nombre={exercice.nombre} />
      <PlateauDizaines valeur={plateau} onChange={setPlateau} />
      <button type="button" className="bouton-valider" onClick={() => onRepondre(valeurAssemblage(plateau))}>
        Valider
      </button>
    </div>
  );
}

// Mode « Lire » : un assemblage, 3 nombres proposés en gros boutons.
function Lire({ exercice, onRepondre }) {
  return (
    <div className="dizaines__enonce" data-testid="enonce-dizaines">
      <Assemblage dizaines={exercice.dizaines} unites={exercice.unites} libelle="Barres de dix et cubes à compter" />
      <div className="exercice__reponses" role="group" aria-label="Réponses">
        {exercice.propositions.map((p) => (
          <button key={p} type="button" className="bouton-reponse" onClick={() => onRepondre(p)}>
            {p}
          </button>
        ))}
      </div>
    </div>
  );
}

// Mode « Décomposer » : compter les dizaines et les unités du nombre (0 à 9 chacun), puis « Valider ».
function Decomposer({ exercice, onRepondre }) {
  const [valeur, setValeur] = useState(PLATEAU_VIDE);
  const changer = (sorte, pas) =>
    setValeur((v) => ({ ...v, [sorte]: Math.min(MAX_PAR_SORTE, Math.max(0, v[sorte] + pas)) }));
  return (
    <div className="dizaines__enonce" data-testid="enonce-dizaines">
      <NombreCible nombre={exercice.nombre} />
      <Compteur sorte="dizaines" libelle="Dizaines" nom="une dizaine" Dessin={BarreDix} valeur={valeur.dizaines} onChanger={changer} />
      <Compteur sorte="unites" libelle="Unités" nom="une unité" Dessin={CubeUnite} valeur={valeur.unites} onChanger={changer} />
      <button type="button" className="bouton-valider" onClick={() => onRepondre(valeurAssemblage(valeur))}>
        Valider
      </button>
    </div>
  );
}

function Compteur({ sorte, libelle, nom, Dessin, valeur, onChanger }) {
  return (
    <div className="compteur" role="group" aria-label={libelle} data-testid={`compteur-${sorte}`}>
      <span className="compteur__libelle">
        <Dessin />
        {libelle}
      </span>
      <button type="button" className="bouton-compteur" aria-label={`Enlever ${nom}`} disabled={valeur <= 0} onClick={() => onChanger(sorte, -1)}>
        −
      </button>
      <output className="compteur__valeur" data-testid="valeur">
        {valeur}
      </output>
      <button type="button" className="bouton-compteur" aria-label={`Ajouter ${nom}`} disabled={valeur >= MAX_PAR_SORTE} onClick={() => onChanger(sorte, 1)}>
        +
      </button>
    </div>
  );
}
