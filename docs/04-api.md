# API

L'API est exposée sous le chemin `/api`. Depuis l'interface, elle est appelée par des chemins relatifs, via le service web qui la relaie.

## Accès

Le profil de l'enfant est anonyme : un UUID v4 aléatoire créé par le navigateur, jamais affiché ni partagé. Les données de jeu (progression, album d'autocollants) ne contiennent **aucune donnée personnelle** (ni nom, ni âge, ni score dans l'album) : leurs routes sont **ouvertes**, sans authentification. Toute personne qui connaît l'identifiant du profil peut les lire ou y ajouter des données ; c'est un choix assumé pour ces données de jeu. Seule la modification des réglages de l'espace parent exige la clé parent (en-tête `X-Cle-Parent`) ; sur les routes ouvertes, cet en-tête est ignoré.

| Route | Accès |
| --- | --- |
| `GET /api/sante` | ouvert |
| `GET /api/profils/{profilId}/progression` | ouvert |
| `PUT /api/profils/{profilId}/progression/{operation}` | ouvert |
| `GET /api/profils/{profilId}/reglages` | ouvert |
| `PUT /api/profils/{profilId}/reglages` | cle-parent |
| `GET /api/profils/{profilId}/album` | ouvert |
| `PUT /api/profils/{profilId}/album/{autocollant}` | ouvert |

Ce tableau est la copie de `server/src/acces.js` (vérifiée par les tests) : toute nouvelle route doit y être classée. Les garde-fous des routes ouvertes : identifiants validés (UUID v4, autocollant et notion connus), corps limité à 10 Ko, renvois dédoublonnés par identifiant, niveau recalculé par le serveur (jamais de baisse).

## GET /api/sante

Indique si l'API fonctionne et si la base de données est joignable.

Réponse `200` :

```json
{ "statut": "ok", "base": "connectee" }
```

Le champ `base` vaut `connectee` ou `indisponible`. Ce point d'accès sert aussi au contrôle de santé du conteneur `api` (`node src/verifierSante.js`) : le service est déclaré prêt quand `statut` vaut `ok` et, si `MONGODB_URI` est défini, quand `base` vaut `connectee`.

## GET /api/profils/{profilId}/progression

Renvoie la progression d'un profil anonyme (lecture du tableau de progression). `profilId` est un UUID v4 généré par le navigateur. Une opération sans enregistrement est au niveau 1, sans série.

Les clés de `niveaux`, `series` et `totaux` sont les **notions** : les quatre opérations et `dizaines` (jeu « Dizaines et unités »). Ces listes (notions, opérations, identifiants des autocollants) sont définies une seule fois dans `partage/referentiel.js`, commun à l'interface et à l'API.

- `niveaux` : niveau atteint par notion (1 à 3).
- `series` : dernière série jouée par opération (`niveau` de la série, `bonnes` = calculs réussis du premier coup sur 5, `le` = date ISO de réception par le serveur, indicative : le client ne la compare jamais à son horloge, il choisit la série d'après `totaux` et ses envois en attente), ou `null`.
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

Enregistre le niveau atteint pour une notion (`addition`, `soustraction`, `multiplication`, `division` ou `dizaines`) et, facultativement, le bilan de la série qui vient d'être jouée. Le serveur **recalcule la règle de passage** : le niveau n'est relevé que si la série fournie compte au moins 4 bonnes réponses sur 5 et a été jouée au niveau déjà enregistré (pas au-dessus) ; il passe alors au niveau suivant (3 au plus), sans dépasser le `niveau` envoyé. Sans série, ou avec une série insuffisante, le niveau enregistré est conservé (réponse `200`, pas d'erreur). Un niveau ne baisse jamais. La série fournie remplace la dernière série enregistrée (datée par le serveur) et s'ajoute au cumul `totaux` (+ `bonnes`, + 5 calculs).

Corps (`serie` facultatif : `niveau` entier 1–3, `bonnes` entier 0–5, `id` UUID v4 facultatif) :

```json
{ "niveau": 2, "serie": { "niveau": 1, "bonnes": 4, "id": "6a1f0c2e-8b3d-4f5a-9c7e-1d2b3a4c5e6f" } }
```

L'`id` identifie la série (créé par le navigateur) : une série renvoyée avec le même `id` (renvoi après une coupure réseau) n'est **comptée qu'une fois** ; seul son niveau est pris en compte (selon la même règle). Le serveur garde les 100 derniers identifiants reçus par opération.

Réponse `200` (niveau conservé) :

```json
{ "profilId": "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b", "operation": "addition", "niveau": 2 }
```

## GET /api/profils/{profilId}/reglages

Renvoie les opérations proposées à l'enfant (réglages de l'espace parent). Sans réglage enregistré, toutes les opérations sont actives, `version` vaut `0` et `le` vaut `null`. `version` est un compteur incrémenté par le serveur à chaque enregistrement : c'est lui (et non la date `le`, donnée à titre indicatif) qui sert à la synchronisation. La lecture n'est pas protégée.

Réponse `200` :

```json
{
  "profilId": "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b",
  "operationsActives": ["addition", "division"],
  "version": 3,
  "le": "2026-12-13T09:30:00.000Z"
}
```

## PUT /api/profils/{profilId}/reglages

Enregistre les opérations actives. La liste doit contenir **au moins une** des quatre opérations (`dizaines` n'en est pas une), sans doublon ; elle est renvoyée dans l'ordre addition, soustraction, multiplication, division, avec la nouvelle `version` et la date d'enregistrement (`le`).

**Clé parent obligatoire** : en-tête `X-Cle-Parent` (64 caractères hexadécimaux, secret aléatoire créé et gardé par le navigateur du parent). La première clé reçue pour un profil le protège (seule son empreinte SHA-256 est stockée) ; toute modification ultérieure doit présenter la même clé. Connaître l'identifiant du profil ne suffit donc plus pour changer ses réglages.

```
PUT /api/profils/3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b/reglages
Content-Type: application/json
X-Cle-Parent: 9f2c…(64 caractères hexadécimaux)
```

Corps :

```json
{ "operationsActives": ["division", "addition"] }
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
| `400` | identifiant de profil qui n'est pas un UUID v4, opération inconnue, niveau absent ou différent d'un entier de 1 à 3, `serie` mal formée (dont `id` qui n'est pas un UUID v4), `operationsActives` vide, inconnue ou en double, autocollant inconnu ou `id` d'attribution qui n'est pas un UUID v4, corps JSON illisible |
| `401` | `PUT …/reglages` sans en-tête `X-Cle-Parent` ou clé mal formée |
| `403` | `PUT …/reglages` avec une clé différente de celle qui protège le profil |
| `404` | route inconnue sous `/api` |
| `500` | erreur interne (sans détail technique) |
| `503` | base de données pas encore connectée (routes de progression, de réglages et d'album) |

Toutes les erreurs ont la forme :

```json
{ "erreur": "Ressource introuvable" }
```
