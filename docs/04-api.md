# API

L'API est exposée sous le chemin `/api`. Depuis l'interface, elle est appelée par des chemins relatifs, via le service web qui la relaie.

## GET /api/sante

Indique si l'API fonctionne et si la base de données est joignable.

Réponse `200` :

```json
{ "statut": "ok", "base": "connectee" }
```

Le champ `base` vaut `connectee` ou `indisponible`.

## Erreurs

Toute route inconnue sous `/api` renvoie `404` :

```json
{ "erreur": "Ressource introuvable" }
```
