// Opérateurs MongoDB admis dans server/src et partage/ : chacun est EXÉCUTÉ sur une vraie base, dans chaque contexte
// où le code l'emploie, avec le résultat attendu (test/mongo.integration.test.js) :
//   - base principale (image des tests : service mongo de docker-compose.test.yml ; poste : mongod temporaire) ;
//   - seconde base MONGODB_URI_TEST_COMPAT (service mongo-compat), toutes deux en MongoDB 4.4.29.
// Un opérateur n'est donc admis que s'il a un exemple ici, et cet exemple passe sur MongoDB 4.4.29, seule version du
// dépôt (vérifié par la machine, plus par la lecture de la documentation). La liste OPERATEURS_ADMIS en est déduite.
//
// Chaque exemple : `executer(collection)` → valeur comparée (toEqual) à `attendu`. La collection est vide au départ.

/** Évalue une expression d'agrégation dans un pipeline de mise à jour (`[{ $set }]`, forme employée par le code). */
async function evaluer(collection, champs, expression) {
  await collection.insertOne({ _id: 1, ...champs });
  const doc = await collection.findOneAndUpdate({ _id: 1 }, [{ $set: { r: expression } }], { returnDocument: 'after' });
  return doc.r;
}

/** Applique une mise à jour classique (upsert) puis relit le document sans `_id`. */
async function mettreAJour(collection, initial, maj) {
  if (initial) await collection.insertOne({ _id: 1, ...initial });
  await collection.updateOne({ _id: 1 }, maj, { upsert: true });
  const { _id, ...reste } = await collection.findOne({ _id: 1 });
  return reste;
}

/** Identifiants (triés) des documents trouvés par le filtre, parmi a (n: 1), b (n: 5), c (sans n). */
async function chercher(collection, filtre) {
  await collection.insertMany([{ _id: 'a', n: 1 }, { _id: 'b', n: 5 }, { _id: 'c' }]);
  return (await collection.find(filtre).toArray()).map((d) => d._id).sort();
}

export const EXEMPLES_OPERATEURS = {
  $add: [{ contexte: 'agrégation', executer: (c) => evaluer(c, { a: 2 }, { $add: ['$a', 3] }), attendu: 5 }],
  $concatArrays: [{ contexte: 'agrégation', executer: (c) => evaluer(c, { a: [1] }, { $concatArrays: ['$a', [2, 3]] }), attendu: [1, 2, 3] }],
  $cond: [{ contexte: 'agrégation', executer: (c) => evaluer(c, { a: 1 }, { $cond: [{ $lte: ['$a', 2] }, 'oui', 'non'] }), attendu: 'oui' }],
  $each: [
    {
      contexte: 'mise à jour ($push)',
      executer: (c) => mettreAJour(c, { l: [1] }, { $push: { l: { $each: [2, 3] } } }),
      attendu: { l: [1, 2, 3] },
    },
  ],
  $exists: [{ contexte: 'requête', executer: (c) => chercher(c, { n: { $exists: false } }), attendu: ['c'] }],
  $ifNull: [
    { contexte: 'agrégation (champ absent)', executer: (c) => evaluer(c, {}, { $ifNull: ['$absent', 7] }), attendu: 7 },
    { contexte: 'agrégation (champ présent)', executer: (c) => evaluer(c, { a: 3 }, { $ifNull: ['$a', 7] }), attendu: 3 },
  ],
  $in: [{ contexte: 'agrégation', executer: (c) => evaluer(c, { a: 2 }, { $in: ['$a', [1, 2, 3]] }), attendu: true }],
  $inc: [
    { contexte: 'mise à jour (upsert)', executer: (c) => mettreAJour(c, null, { $inc: { n: 1 } }), attendu: { n: 1 } },
    { contexte: 'mise à jour (chemin)', executer: (c) => mettreAJour(c, { a: { x: 2 } }, { $inc: { 'a.x': 3 } }), attendu: { a: { x: 5 } } },
  ],
  $let: [
    {
      contexte: 'agrégation',
      executer: (c) => evaluer(c, { a: 2 }, { $let: { vars: { actuel: '$a' }, in: { $add: ['$$actuel', 1] } } }),
      attendu: 3,
    },
  ],
  $literal: [{ contexte: 'agrégation', executer: (c) => evaluer(c, {}, { $literal: { n: '$pas-un-chemin' } }), attendu: { n: '$pas-un-chemin' } }],
  $lt: [{ contexte: 'requête', executer: (c) => chercher(c, { n: { $lt: 5 } }), attendu: ['a'] }],
  $lte: [{ contexte: 'agrégation', executer: (c) => evaluer(c, { a: 3 }, { $lte: ['$a', 3] }), attendu: true }],
  $max: [{ contexte: 'agrégation (deux valeurs)', executer: (c) => evaluer(c, { a: 2 }, { $max: ['$a', 3] }), attendu: 3 }],
  $ne: [{ contexte: 'requête', executer: (c) => chercher(c, { n: { $ne: 5 } }), attendu: ['a', 'c'] }],
  $or: [{ contexte: 'requête', executer: (c) => chercher(c, { $or: [{ n: { $exists: false } }, { n: 1 }] }), attendu: ['a', 'c'] }],
  $push: [{ contexte: 'mise à jour', executer: (c) => mettreAJour(c, { l: [1] }, { $push: { l: 2 } }), attendu: { l: [1, 2] } }],
  $set: [
    { contexte: 'mise à jour', executer: (c) => mettreAJour(c, { a: 1 }, { $set: { a: 2, b: 3 } }), attendu: { a: 2, b: 3 } },
    { contexte: 'étape de pipeline de mise à jour', executer: (c) => evaluer(c, { a: 4 }, '$a'), attendu: 4 },
  ],
  $setOnInsert: [
    { contexte: 'mise à jour (insertion)', executer: (c) => mettreAJour(c, null, { $setOnInsert: { cree: 1 } }), attendu: { cree: 1 } },
    {
      contexte: 'mise à jour (document existant : ignoré)',
      executer: (c) => mettreAJour(c, { cree: 0 }, { $setOnInsert: { cree: 1 } }),
      attendu: { cree: 0 },
    },
  ],
  $slice: [
    {
      contexte: 'mise à jour ($push : derniers éléments gardés)',
      executer: (c) => mettreAJour(c, { l: [1, 2] }, { $push: { l: { $each: [3], $slice: -2 } } }),
      attendu: { l: [2, 3] },
    },
    { contexte: 'agrégation (derniers éléments)', executer: (c) => evaluer(c, { l: [1, 2, 3] }, { $slice: ['$l', -2] }), attendu: [2, 3] },
  ],
};

// Options d'index admises (story #216) : connues de MongoDB 4.4 et employées par le code (compatibiliteMongo.test.js).
// Toute autre (collation, index cluster, option récente…) doit d'abord être vérifiée sur 4.4 : mongo.integration.test.js
// relit les index créés par initialiser() sur la vraie base et n'y accepte que ces options.
export const OPTIONS_INDEX_ADMISES = ['unique', 'expireAfterSeconds'];

// Opérateurs disponibles à l'identique de MongoDB 4.4 à 8 : ceux dont les exemples ci-dessus passent sur les deux.
export const OPERATEURS_ADMIS = Object.keys(EXEMPLES_OPERATEURS);

/** Exécute tous les exemples sur `db` (une collection jetable par exemple) ; renvoie les écarts (vide si tout passe). */
export async function verifierOperateurs(db) {
  const ecarts = [];
  let i = 0;
  for (const [operateur, exemples] of Object.entries(EXEMPLES_OPERATEURS)) {
    for (const { contexte, executer, attendu } of exemples) {
      const collection = db.collection(`operateur-${(i += 1)}`);
      try {
        const obtenu = await executer(collection);
        if (JSON.stringify(obtenu) !== JSON.stringify(attendu)) ecarts.push(`${operateur} (${contexte}) : ${JSON.stringify(obtenu)} au lieu de ${JSON.stringify(attendu)}`);
      } catch (err) {
        ecarts.push(`${operateur} (${contexte}) : ${String(err?.message ?? err).split('\n')[0]}`);
      } finally {
        await collection.drop().catch(() => {});
      }
    }
  }
  return ecarts;
}
