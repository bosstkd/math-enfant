// Story #322 : résorption des dettes « Anciens appareils sans clé non rattachables », « Envoi par le serveur SMTP de
// l'exploitant non constaté » (constat produit par l'outil, jamais à la main) et « CI de main rouge (WebKit hors
// connexion, run n°102) » (constatée verte au run n°108, registre à jour).
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { IDS_AVATARS } from '../../partage/enfants.js';
import { MESSAGES_RATTACHEMENT, USAGE, executer } from '../src/anciensProgres.js';
import { FICHE_CONSTAT, TITRE_CONSTAT, constatCourrier, destinataireMasque, serveurSansIdentifiants } from '../src/essaiCourrier.js';
import { creerDepotMemoire } from '../src/progression.js';
import { listerAnciensProfils, rattacherParExploitant, resumerAnciensProfils } from '../src/rattachement.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lire = (chemin) => readFileSync(join(racine, chemin), 'utf8');

/** Dépôt avec un compte parent (2 profils) et un ancien profil anonyme sans clé (UUID aléatoire, très ancien client). */
async function installation() {
  const depot = creerDepotMemoire();
  await depot.creerCompte('parent@exemple.fr', 'empreinte-fictive');
  const compte = await depot.lireCompte('parent@exemple.fr');
  const lou = await depot.creerProfil(compte.id, 'Lou', IDS_AVATARS[0]);
  const sam = await depot.creerProfil(compte.id, 'Sam', IDS_AVATARS[1]);
  await depot.enregistrer(lou.id, 'addition', 1, { niveau: 1, bonnes: 3, numero: 1, le: '2026-12-10T10:00:00.000Z' });
  const ancien = randomUUID();
  await depot.enregistrer(ancien, 'addition', 2, { niveau: 1, bonnes: 5, numero: 1, le: '2026-11-01T10:00:00.000Z' });
  await depot.enregistrer(ancien, 'division', 1, { niveau: 1, bonnes: 2, numero: 2, le: '2026-11-02T10:00:00.000Z' });
  await depot.ajouterAutocollant(ancien, 'soleil', randomUUID());
  await depot.ajouterAutocollant(ancien, 'lune', randomUUID());
  return { depot, lou: lou.id, sam: sam.id, ancien };
}

describe('Anciens appareils sans clé : rattachement par l’exploitant (src/rattachement.js)', () => {
  it('rattacherParExploitant fusionne sans écraser (comme depuis l’appareil) puis l’ancien profil ne garde rien', async () => {
    const { depot, lou, ancien } = await installation();
    const r = await rattacherParExploitant(depot, { ancien, cible: lou });
    expect(r).toEqual({ etat: 'fait', bilan: { progressions: 2, albums: 1, reglages: 0 } });
    const progression = await depot.lire(lou);
    expect(progression.niveaux).toMatchObject({ addition: 2, division: 1 });
    expect(progression.totaux.addition).toEqual({ bonnes: 8, exercices: 10 });
    expect((await depot.lireAlbum(lou)).autocollants).toEqual({ soleil: 1, lune: 1 });
    expect(depot.contientDonnees(ancien)).toBe(false);
    expect(await rattacherParExploitant(depot, { ancien, cible: lou })).toEqual({ etat: 'aucune-donnee' });
  });

  it('refus : profil d’enfant actuel jamais touché, cible inconnue, identifiants illisibles', async () => {
    const { depot, lou, sam, ancien } = await installation();
    expect(await rattacherParExploitant(depot, { ancien: sam, cible: lou })).toEqual({ etat: 'profil-actuel' });
    expect(await rattacherParExploitant(depot, { ancien: lou, cible: lou })).toEqual({ etat: 'profil-actuel' });
    expect(await rattacherParExploitant(depot, { ancien, cible: randomUUID() })).toEqual({ etat: 'profil-inconnu' });
    expect(await rattacherParExploitant(depot, { ancien: 'abc', cible: lou })).toEqual({ etat: 'invalide' });
    expect(await rattacherParExploitant(depot, { ancien, cible: 'abc' })).toEqual({ etat: 'invalide' });
    expect(depot.contientDonnees(ancien)).toBe(true);
    expect(depot.contientDonnees(sam)).toBe(false);
  });

  it('résumé des anciens profils : profils actuels exclus, le plus récent d’abord, aucune donnée personnelle', async () => {
    const { depot, ancien } = await installation();
    const autre = randomUUID();
    await depot.enregistrerReglages(autre, ['division'], true);
    const anciens = await listerAnciensProfils(depot);
    expect(anciens.map((a) => a.ancienProfil).sort()).toEqual([ancien, autre].sort());
    const a = anciens.find((x) => x.ancienProfil === ancien);
    expect(a).toMatchObject({ niveaux: { addition: 2, division: 1 }, calculs: 10, autocollants: 2, reglages: false });
    expect(Date.parse(a.dernierJeu)).not.toBeNaN();
    expect(anciens.find((x) => x.ancienProfil === autre)).toMatchObject({ niveaux: {}, calculs: 0, reglages: true });

    const p = (profilId, le) => ({ profilId, operation: 'addition', niveau: 1, totaux: { exercices: 5 }, derniereSerie: { le } });
    const [x, y] = [randomUUID(), randomUUID()];
    const resume = resumerAnciensProfils(
      { progressions: [p(x, '2026-01-01T00:00:00.000Z'), p(y, '2026-06-01T00:00:00.000Z'), p('illisible', null)] },
      [],
    );
    expect(resume.map((r) => r.ancienProfil)).toEqual([y, x]);
    expect(resume[0].dernierJeu).toBe('2026-06-01T00:00:00.000Z');
    expect(resumerAnciensProfils({ progressions: [p(x, null)] }, [x])).toEqual([]);
  });
});

describe('Outil de l’exploitant (node src/anciensProgres.js)', () => {
  const lancer = async (depot, args) => {
    const lignes = [];
    const code = await executer(args, { depot, ecrire: (l) => lignes.push(l) });
    return { code, texte: lignes.join('\n') };
  };

  it('lister → profils <e-mail> → rattacher : codes 0 et anciens progrès dans le profil choisi', async () => {
    const { depot, sam, ancien } = await installation();
    let r = await lancer(depot, ['lister']);
    expect(r.code).toBe(0);
    expect(r.texte).toContain(ancien);
    expect(r.texte).toMatch(/niveaux : addition 2, division 1 {2}calculs : 10 {2}autocollants : 2/);
    r = await lancer(depot, ['profils', 'Parent@Exemple.fr']);
    expect(r).toEqual({ code: 0, texte: expect.stringContaining(`${sam}  Sam`) });
    r = await lancer(depot, ['rattacher', ancien, sam]);
    expect(r.code).toBe(0);
    expect(r.texte).toContain(`Anciens progrès rattachés au profil ${sam} (progressions 2, albums 1, reglages 0).`);
    expect((await depot.lire(sam)).niveaux.addition).toBe(2);
    expect((await lancer(depot, ['lister'])).texte).toBe('Aucun ancien profil sur le serveur.');
  });

  it('refus et usage : code 2, rien de touché', async () => {
    const { depot, lou, sam, ancien } = await installation();
    expect(await lancer(depot, ['rattacher', sam, lou])).toEqual({ code: 2, texte: `REFUS : ${MESSAGES_RATTACHEMENT['profil-actuel']}` });
    expect((await lancer(depot, ['rattacher', ancien, randomUUID()])).texte).toBe(`REFUS : ${MESSAGES_RATTACHEMENT['profil-inconnu']}`);
    expect((await lancer(depot, ['rattacher', 'x', lou])).texte).toBe(`REFUS : ${MESSAGES_RATTACHEMENT.invalide}`);
    expect(await lancer(depot, ['profils', 'inconnu@exemple.fr'])).toEqual({ code: 2, texte: 'Aucun compte parent pour cette adresse.' });
    for (const args of [[], ['effacer'], ['rattacher', ancien], ['lister', 'en-trop']]) {
      expect(await lancer(depot, args)).toEqual({ code: 2, texte: USAGE });
    }
    expect(depot.contientDonnees(ancien)).toBe(true);
  });

  it('jamais atteint par l’API : aucune route n’importe le rattachement sans clé', () => {
    for (const fichier of ['server/src/app.js', 'server/src/acces.js', 'server/src/index.js']) {
      const source = lire(fichier);
      expect(source, fichier).not.toMatch(/rattacherParExploitant|anciensProgres\.js/);
    }
  });
});

describe('Envoi par le serveur SMTP de l’exploitant : constat produit par l’outil', () => {
  it('constat : statut d’après le code, serveur sans identifiants, domaine du destinataire seul', () => {
    const identifiants = ['utilisateur', 'valeur-fictive-smtp'].join(':'); // construits à l'exécution (secrets.test.js)
    expect(serveurSansIdentifiants(`smtps://${identifiants}@mail.exemple.fr`)).toBe('smtps://mail.exemple.fr:465');
    expect(serveurSansIdentifiants('smtp://mail.exemple.fr:2525')).toBe('smtp://mail.exemple.fr:2525');
    expect(serveurSansIdentifiants('illisible')).toBeNull();
    expect(destinataireMasque('Parent@Exemple.fr')).toBe('…@exemple.fr');
    const texte = (code) => constatCourrier({ code, lignes: ['ligne'], date: '2026-12-19T10:00:00.000Z', serveur: 'smtp://h:587', destinataire: '…@exemple.fr' });
    expect(texte(0)).toMatch(new RegExp(`^${TITRE_CONSTAT}\\n\\nStatut : CONFORME\\n`));
    expect(texte(1)).toContain('Statut : NON CONFORME');
    expect(texte(0)).toContain('| Code de sortie | 0 |');
  });

  it('fiche versionnée : titre de l’outil, statut connu, aucun identifiant ni adresse complète', () => {
    const fiche = lire(FICHE_CONSTAT);
    expect(fiche.startsWith(`${TITRE_CONSTAT}\n`)).toBe(true);
    const statut = /^Statut : (EN ATTENTE|CONFORME|NON CONFORME)$/m.exec(fiche)?.[1];
    expect(statut).toBeDefined();
    if (statut !== 'EN ATTENTE') expect(fiche).toMatch(/\| Code de sortie \| \d+ \|/);
    else expect(fiche).toContain('essaiCourrier.js --constat');
    expect(fiche).not.toMatch(/smtps?:\/\/[^\s/]*@/);
    expect(fiche).not.toMatch(/[\w.+-]+@(?!exemple\.fr)[\w-]+\.[\w.]+/);
  });

  it('registre : la dette reste ouverte tant que le constat n’est pas CONFORME, fermée sinon', () => {
    const registre = lire('docs/05-dette-technique.md');
    const conforme = /^Statut : CONFORME$/m.test(lire(FICHE_CONSTAT));
    const ouverte = registre.includes("| Ouverte | Envoi par le serveur SMTP de l'exploitant non constaté |");
    expect(ouverte).toBe(!conforme);
    expect(registre).toContain("## Envoi par le serveur SMTP de l'exploitant non constaté");
  });
});

describe('Registre : CI de main constatée verte, dettes sans appareil reportées', () => {
  const registre = lire('docs/05-dette-technique.md');
  const fermees = registre.slice(registre.indexOf('## Dettes fermées par la story #322'), registre.indexOf('## Dettes fermées par la story #328'));

  it('dettes fermées par la story #322 : CI de main (run n°108) et anciens appareils sans clé', () => {
    expect(fermees).toContain('**CI de main rouge (WebKit hors connexion, run n°102)**');
    expect(fermees).toContain("aaad3a1, run n°108");
    expect(fermees).toContain('**Anciens appareils sans clé non rattachables**');
    expect(fermees).toContain('node src/anciensProgres.js');
    expect(registre).not.toContain('| Ouverte | CI de main à constater au vert');
  });

  it('les trois dettes de recette restent ouvertes, reportées par la story #322 (aucun appareil, rien d’inventé)', () => {
    for (const titre of ['Recettes sur appareils réels en attente', 'Hors connexion non constaté sur vrais appareils', 'Recette des sons et du bouton son sur téléphone et tablette non faite']) {
      expect(registre).toContain(`| Ouverte | ${titre} |`);
      const section = registre.split('\n## ').find((s) => s.startsWith(titre.replace(' et du bouton son', '')));
      expect(section, titre).toContain('**Reportée (story #322)**');
    }
    for (const fiche of ['illustrations-recette.md', 'sons-recette.md', 'installation-recette.md']) {
      expect(lire(`docs/preuves/${fiche}`)).toMatch(/Statut : EN ATTENTE/);
    }
  });
});
