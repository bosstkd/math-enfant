# API

L'API est exposée sous le chemin `/api`. Depuis l'interface, elle est appelée par des chemins relatifs, via le service web qui la relaie.

Le service worker de l'application ne met jamais l'API en cache (stratégie « réseau seul ») : chaque réponse vient du serveur. Hors connexion, l'appel échoue ; l'interface garde alors les données dans le navigateur et les renvoie au retour du réseau.

## Accès

Le profil de l'enfant est anonyme. Le navigateur crée d'abord une **clé du profil** (64 caractères hexadécimaux, secret aléatoire gardé dans son stockage), puis l'identifiant du profil, **dérivé de cette clé** : UUID (format v4) tiré de l'empreinte SHA-256 de `maths-en-jouant/profil:` suivi de la clé (`partage/profil.js`, code commun au navigateur et au serveur). Connaître l'UUID ne permet pas de retrouver la clé. Le navigateur envoie la clé dans l'en-tête `X-Cle-Parent` dès sa **première requête** (lecture des réglages à l'accueil) ; seule son empreinte SHA-256 est stockée.

- **Progression** (lecture et envoi de séries) et **réglages** (lecture et modification) exigent cette clé : absente ou illisible → `401` ; autre clé que celle du profil → `403`. Connaître l'UUID ne suffit donc pas.
- **Réservation d'un profil libre** : seule la clé dont l'UUID est dérivé peut le réserver. Un tiers qui connaîtrait l'UUID, même avant la toute première requête du navigateur, reçoit `403` et ne le réserve pas : le navigateur garde son UUID d'origine.
- Profils créés avant cette règle (UUID aléatoire) : déjà réservés, ils restent accessibles avec leur clé ; jamais envoyés, ils ne sont plus réservables (`403`) et le navigateur passe alors au profil dérivé de sa clé, puis y renvoie ce qui est en attente. Si le profil dérivé lui-même était refusé (clé réservée ailleurs), le navigateur crée une nouvelle clé et le profil qui en dérive. Rien n'est jamais lu ni écrit dans le profil d'un autre.
- Stockage du navigateur effacé : profil et clé disparaissent ensemble ; un nouveau profil protégé est créé (la progression gardée sur le serveur pour l'ancien profil n'est plus accessible, comme avant).
- **Album** d'autocollants : route **ouverte** (choix assumé, aucune donnée personnelle ni score) ; l'en-tête y est ignoré.

| Route | Accès |
| --- | --- |
| `GET /api/sante` | ouvert |
| `GET /api/profils/{profilId}/progression` | cle-parent |
| `PUT /api/profils/{profilId}/progression/{operation}` | cle-parent |
| `GET /api/profils/{profilId}/reglages` | cle-parent |
| `PUT /api/profils/{profilId}/reglages` | cle-parent |
| `GET /api/profils/{profilId}/album` | ouvert |
| `PUT /api/profils/{profilId}/album/{autocollant}` | ouvert |

Ce tableau est la copie de `server/src/acces.js` (vérifiée par les tests) : toute nouvelle route doit y être classée. Garde-fous communs : identifiants validés (UUID v4, autocollant et notion connus), corps limité à 10 Ko, renvois dédoublonnés (numéro de série ou identifiant), niveau recalculé par le serveur (jamais de baisse), limites de requêtes (ci-dessous).

## Limites de requêtes

Toutes les routes `/api/profils/…` (ouvertes ou protégées) sont limitées (`server/src/limiteur.js`, fenêtre fixe alignée sur l'horloge) ; les compteurs sont tenus par MongoDB (collection `limites`) :

| Limite | Portée | Maximum |
| --- | --- | --- |
| `ip` | toutes les routes de profil, par adresse IP | 600 requêtes par minute |
| `profil` | toutes les routes d'un même profil (lectures comprises) | 120 requêtes par minute |
| `progression` | `PUT …/progression/{operation}`, par profil | 60 séries par 10 minutes |
| `album` | `PUT …/album/{autocollant}`, par profil | 30 autocollants par 10 minutes |

Au-delà : `429` `{ "erreur": "Trop de requêtes : réessayez plus tard" }` avec l'en-tête `Retry-After` (secondes). Le navigateur traite `429` comme un échec passager : l'envoi reste en file et repart plus tard, rien n'est perdu ni visible pour l'enfant. Un usage normal (une série de 5 calculs prend bien plus de 20 secondes) reste loin de ces limites. L'adresse IP retenue derrière nginx est la première adresse publique de `X-Forwarded-For` (relais du réseau privé de confiance). `GET /api/sante` n'est pas limitée. Les compteurs sont communs à toutes les instances de l'API branchées sur la même base (la limite ne se multiplie pas avec leur nombre) et survivent à leur redémarrage ; tant que la base n'est pas connectée (ou si elle échoue), chaque instance compte en mémoire, avec une part de la limite : maximum divisé par le nombre d'instances déclaré dans `INSTANCES_API` (défaut 1, arrondi vers le bas, au moins 1), si bien que le total de toutes les instances reste sous la limite commune pendant la coupure. Aucune requête n'est refusée faute de base.

## GET /api/sante

Indique si l'API fonctionne et si la base de données est joignable.

Réponse `200` :

```json
{ "statut": "ok", "base": "connectee" }
```

Le champ `base` vaut `connectee` ou `indisponible`. Ce point d'accès sert aussi au contrôle de santé du conteneur `api` (`node src/verifierSante.js`) : le service est déclaré prêt quand `statut` vaut `ok` et, si `MONGODB_URI` est défini, quand `base` vaut `connectee`.

## GET /api/profils/{profilId}/progression

Renvoie la progression d'un profil anonyme (lecture du tableau de progression). **Clé du profil obligatoire** (en-tête `X-Cle-Parent`, voir « Accès »). `profilId` est un UUID v4 généré par le navigateur. Une opération sans enregistrement est au niveau 1, sans série.

Les clés de `niveaux`, `series` et `totaux` sont les **notions** : les quatre opérations et `dizaines` (jeu « Dizaines et unités »). Ces listes (notions, opérations, identifiants des autocollants) sont définies une seule fois dans `partage/referentiel.js`, commun à l'interface et à l'API.

- `niveaux` : niveau atteint par notion (1 à 3).
- `series` : dernière série jouée par opération (`niveau` de la série, `bonnes` = calculs réussis du premier coup sur 5, `le` = date ISO où la série a été **jouée** (horloge du navigateur, même si elle a été envoyée en retard ; date de réception si absente ou dans le futur), indicative : le client ne la compare jamais à son horloge, il choisit la série d'après `totaux` et ses envois en attente), ou `null`.
- `totaux` : cumul de toutes les séries par opération, `{ bonnes, exercices }` (`bonnes` = calculs réussis du premier coup ; 5 calculs par série) ; sert au taux de bonnes réponses de l'espace parent.
L'état des notions (« Acquis », « À revoir », « À découvrir ») n'est pas renvoyé : l'interface le déduit de `series` (règle unique côté client).

La réponse ne concerne que ce profil : aucun classement, aucune donnée d'autres profils.

Réponse `200` :

```json
{
  "profilId": "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b",
  "niveaux": { "addition": 2, "soustraction": 1, "multiplication": 1, "division": 3, "dizaines": 1 },
  "series": {
    "addition": { "niveau": 1, "bonnes": 4, "le": "2026-12-13T09:30:00.000Z" },
    "soustraction": null,
    "multiplication": null,
    "division": { "niveau": 3, "bonnes": 2, "le": "2026-12-12T17:05:00.000Z" },
    "dizaines": null
  },
  "totaux": {
    "addition": { "bonnes": 9, "exercices": 10 },
    "soustraction": { "bonnes": 0, "exercices": 0 },
    "multiplication": { "bonnes": 0, "exercices": 0 },
    "division": { "bonnes": 2, "exercices": 5 },
    "dizaines": { "bonnes": 0, "exercices": 0 }
  }
}
```

## PUT /api/profils/{profilId}/progression/{operation}

Enregistre le niveau atteint pour une notion (`addition`, `soustraction`, `multiplication`, `division` ou `dizaines`) et, facultativement, le bilan de la série qui vient d'être jouée. Le serveur **recalcule la règle de passage** : le niveau n'est relevé que si la série fournie compte au moins 4 bonnes réponses sur 5 et a été jouée au niveau déjà enregistré (pas au-dessus) ; il passe alors au niveau suivant (3 au plus), sans dépasser le `niveau` envoyé. Sans série, ou avec une série insuffisante, le niveau enregistré est conservé (réponse `200`, pas d'erreur). Un niveau ne baisse jamais. **Clé du profil obligatoire** (en-tête `X-Cle-Parent`). La série fournie remplace la dernière série enregistrée et s'ajoute au cumul `totaux` (+ `bonnes`, + 5 calculs, + `cumul` éventuel). Pour un envoi regroupé (file du navigateur compactée), les séries réussies regroupées (`niveauxReussis`) sont rejouées dans l'ordre croissant avant la série elle-même : chacune justifie sa propre montée (par exemple 1 → 2 puis 2 → 3 en un seul envoi), toujours plafonnée par `niveau`.

Corps — `serie` facultatif :

- `niveau` entier 1–3, `bonnes` entier 0–5 ;
- `numero` (facultatif) : entier ≥ 1, croissant pour le profil (compteur du navigateur) ;
- `le` (facultatif) : date ISO où la série a été jouée ; une date dans le futur (plus de 5 minutes d'avance) est remplacée par la date de réception ;
- `cumul` (facultatif) : `{ bonnes, exercices }` de séries plus anciennes regroupées dans cet envoi quand la file du navigateur est pleine (`exercices` multiple de 5, 500 000 au plus, `bonnes` ≤ `exercices`) ;
- `niveauxReussis` (facultatif) : niveaux (entiers 1 à 3, 3 valeurs au plus) auxquels une série regroupée dans cet envoi a été réussie (≥ 4/5) ; ordre et doublons sans importance ;
- `id` (facultatif, anciens navigateurs) : UUID v4.

```json
{ "niveau": 2, "serie": { "niveau": 1, "bonnes": 4, "numero": 17, "le": "2026-12-13T09:30:00.000Z" } }
```

Anti-doublon : le serveur garde, par opération, le plus grand `numero` reçu ; une série renvoyée (même numéro ou plus petit, par exemple après une réponse perdue) n'est **jamais comptée deux fois**, quel que soit le nombre de séries reçues entre-temps (aucune limite). Seul son niveau est pris en compte (selon la même règle). Sans `numero`, l'`id` sert d'anti-doublon (100 derniers identifiants gardés par opération).

Réponse `200` (niveau conservé) :

```json
{ "profilId": "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b", "operation": "addition", "niveau": 2 }
```

## GET /api/profils/{profilId}/reglages

Renvoie les opérations proposées à l'enfant et le réglage « Sons » (`sons` : `false` = le parent a coupé tous les sons de l'espace enfant) (réglages de l'espace parent). Sans réglage enregistré, toutes les opérations sont actives, les sons autorisés (`sons: true`), `version` vaut `0` et `le` vaut `null`. `version` est un compteur incrémenté par le serveur à chaque enregistrement : c'est lui (et non la date `le`, donnée à titre indicatif) qui sert à la synchronisation. **Clé du profil obligatoire** (en-tête `X-Cle-Parent`), comme pour la modification.

Réponse `200` :

```json
{
  "profilId": "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b",
  "operationsActives": ["addition", "division"],
  "sons": true,
  "version": 3,
  "le": "2026-12-13T09:30:00.000Z"
}
```

## PUT /api/profils/{profilId}/reglages

Enregistre les opérations actives et, si `sons` est présent, le réglage « Sons » (booléen ; autre valeur → `400` ; absent → réglage inchangé). La liste doit contenir **au moins une** des quatre opérations (`dizaines` n'en est pas une), sans doublon ; elle est renvoyée dans l'ordre addition, soustraction, multiplication, division, avec la nouvelle `version` et la date d'enregistrement (`le`).

**Clé du profil obligatoire** : en-tête `X-Cle-Parent` (64 caractères hexadécimaux, voir « Accès »). La première clé reçue pour un profil le protège ; toute requête ultérieure doit présenter la même clé. Connaître l'identifiant du profil ne suffit pas pour lire ou changer ses réglages.

```
PUT /api/profils/3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b/reglages
Content-Type: application/json
X-Cle-Parent: 9f2c…(64 caractères hexadécimaux)
```

Corps :

```json
{ "operationsActives": ["division", "addition"], "sons": false }
```

Réponse `200` : même forme que la lecture.

## GET /api/profils/{profilId}/album

Album d'autocollants du profil (espace enfant). Autocollants absents = pas encore obtenus.

```json
{ "profilId": "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b", "autocollants": { "soleil": 1, "licorne": 2 } }
```

Identifiants possibles (24) : `soleil`, `arc-en-ciel`, `etoile`, `lune`, `fusee`, `planete`, `chat`, `chien`, `lapin`, `panda`, `renard`, `tortue`, `papillon`, `coccinelle`, `poisson`, `dauphin`, `licorne`, `dinosaure`, `fleur`, `arbre`, `fraise`, `gateau`, `ballon`, `couronne`.

## PUT /api/profils/{profilId}/album/{autocollant}

Ajoute un exemplaire de l'autocollant gagné en fin de série (choisi par le navigateur, sans aucun score). Corps :

```json
{ "id": "6a1f0c2e-8b3d-4f5a-9c7e-1d2b3a4c5e6f" }
```

`id` (UUID v4, créé par le navigateur) identifie l'attribution : renvoyée deux fois, elle n'est **comptée qu'une fois** (100 derniers identifiants gardés). Réponse `200` : l'album complet, même forme que la lecture.

## Erreurs

| Code | Cas |
| --- | --- |
| `400` | identifiant de profil qui n'est pas un UUID v4, opération inconnue, niveau absent ou différent d'un entier de 1 à 3, `serie` mal formée (`id` qui n'est pas un UUID v4, `numero`, `le`, `cumul` ou `niveauxReussis` illisibles), `operationsActives` vide, inconnue ou en double, autocollant inconnu ou `id` d'attribution qui n'est pas un UUID v4, corps JSON illisible |
| `401` | progression ou réglages sans en-tête `X-Cle-Parent`, ou clé mal formée |
| `403` | progression ou réglages avec une clé différente de celle qui protège le profil, ou profil libre dont l'identifiant n'est pas dérivé de la clé |
| `404` | route inconnue sous `/api` |
| `429` | trop de requêtes (voir « Limites de requêtes ») ; en-tête `Retry-After` |
| `500` | erreur interne (sans détail technique) |
| `503` | base de données pas encore connectée (routes de progression, de réglages et d'album) |

Toutes les erreurs ont la forme :

```json
{ "erreur": "Ressource introuvable" }
```
