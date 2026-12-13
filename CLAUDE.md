# CLAUDE.md — Les Maths en Jouant

Application web éducative (maths, enfants 6–10 ans), entièrement en français (code, UI, docs).

## Architecture
- `client/` : React 19 + Vite 8 + React Router 7 (SPA). Tests Vitest + Testing Library (jsdom).
  - `src/data/operations.js` : liste des 4 opérations (`id`, `libelle`, `symbole`, `couleur`) — source unique.
  - `src/pages/` : `Accueil.jsx` (4 boutons + mascotte), `EspaceOperation.jsx` (route `/operation/:id`, affiche `<Exercice>`).
  - `src/logique/generateur.js` : générateur pur (`genererExercice`, `genererSerie`, `NIVEAUX[niveau][operation]`, hasard injectable `aleatoire`). Niveau 1 seul : +/− résultat 0–20, × tables 1–5 (× 1..10), ÷ exacte diviseur 1–5, quotient 1–10. 3 propositions distinctes ≥ 0, une seule correcte.
  - `src/components/` : `Mascotte.jsx` (hibou « Pilou » SVG + bulle), `IconeOperation.jsx`, `Exercice.jsx` (série de 5, 3 boutons, progression en points, « Rejouer » ; callback `onReponse({exercice, reponse, correcte})` ; pas encore de correction affichée ni d'enregistrement).
  - `src/styles.css` : styles globaux, mobile d'abord (360 px min), gros boutons ≥ 64 px.
  - `test/` : tests (`rendu.jsx` = helper MemoryRouter + App).
  - `Dockerfile` (build Node → nginx:8080) + `nginx.conf` (SPA + relais `/api/` → `api:3000`).
- `server/` : Node 22 + Express 5 + driver MongoDB 7. `src/app.js` (fabrique `creerApp`, testable sans base),
  `src/db.js` (connexion), `src/index.js` (démarrage). Routes sous `/api` (actuellement `GET /api/sante`).
- Compose : `docker-compose.yml` (local, port 8080 publié), `docker-compose.devpilot.yml` (services `web`, `api`, `mongo`, volume nommé).
- CI : `.github/workflows/ci.yml` (npm ci + vitest pour client et server, build client).

## Conventions
- Noms en français (composants, fonctions, ids d'opérations dans les URLs).
- Espace enfant : aucun lien externe, aucun champ de saisie de données personnelles, pas de pub, pas de chrono (aucun `setTimeout`/`setInterval` dans les exercices, testé).
- Logique métier pure dans `src/logique/` (testée en environnement node), composants React minces.
- Règles CSS testées par `test/styles.test.js` : un sélecteur par règle (pas de liste `a, b {`) pour qu'elles soient retrouvables.
- Peu de texte : libellés d'1–2 mots, messages de mascotte d'une phrase.
- Préfixe d'URL : argument de build `BASE_HREF` → `base` Vite → `basename` du routeur. L'API est appelée en chemins relatifs (`api/...` relatif à la base, jamais d'URL absolue).
- jsdom ne calcule pas la mise en page : les contraintes de taille sont testées sur les règles CSS (`test/styles.test.js`).

## Commandes
- Tout vérifier : `./devpilot-verify.sh`
- Client : `cd client && npm ci && npm test && npm run build` ; dev : `npm run dev` (proxy `/api` → localhost:3000).
- Serveur : `cd server && npm ci && npm test` ; `MONGODB_URI=... npm start`.

## Docs
`docs/` (README, guide utilisateur, installation, architecture, API) — à maintenir à chaque story.
