// Constat de la commande du bouton DevPilot « Tester l'application » (scripts/constater-bouton-devpilot.sh) : exécuté
// avec un docker simulé (étiquettes Compose fournies), et fichier de constat versionné relu.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCRIPT = join(racine, 'scripts/constater-bouton-devpilot.sh');
const CONSTAT = 'docs/preuves/bouton-devpilot.md';
const temporaires = [];
afterEach(() => {
  while (temporaires.length) rmSync(temporaires.pop(), { recursive: true, force: true });
});

const ligne = (projet, fichiers, service, dossier = '/home/decideur/math-enfant') => `${projet}|${fichiers}|${dossier}|${service}|running`;
const BOUTON = ['mongo', 'api', 'web'].map((s) => ligne('les-maths-en-jouant', '/home/decideur/math-enfant/docker-compose.devpilot.yml', s));

function lancer(lignes, env = {}) {
  const d = mkdtempSync(join(tmpdir(), 'maths-constat-'));
  temporaires.push(d);
  writeFileSync(join(d, 'lignes.txt'), lignes.length ? `${lignes.join('\n')}\n` : '');
  writeFileSync(
    join(d, 'docker'),
    `#!/usr/bin/env bash
echo "$*" >>"${d}/journal.log"
case "$*" in
  info) [ "\${DOCKER_KO:-0}" = 0 ] || { echo "permission denied" >&2; exit 1; } ;;
  "compose version") echo "Docker Compose version v2.40.3" ;;
  "compose ls --all") printf 'NAME STATUS CONFIG FILES\\nles-maths-en-jouant running(3) /home/decideur/math-enfant/docker-compose.devpilot.yml\\n' ;;
  "ps -a --filter label=com.docker.compose.project --format "*) cat "${d}/lignes.txt" ;;
  *) echo "inattendu : $*" >&2; exit 9 ;;
esac
`,
  );
  chmodSync(join(d, 'docker'), 0o755);
  const sortie = join(d, 'constat.md');
  const r = spawnSync('bash', [SCRIPT], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${d}:${process.env.PATH}`, HOME: '/home/decideur', SORTIE_CONSTAT: sortie, ...env },
  });
  return { ...r, constat: existsSync(sortie) ? readFileSync(sortie, 'utf8') : null, journal: readFileSync(join(d, 'journal.log'), 'utf8') };
}

describe('constater-bouton-devpilot.sh', () => {
  it('commande du bouton identique à celle rejouée : CONFORME, code 0, étiquettes brutes sans dossier personnel', () => {
    const r = lancer(BOUTON);
    expect(r.status, r.stderr).toBe(0);
    expect(r.constat).toMatch(/^# Constat : commande du bouton « Tester l'application »$/m);
    expect(r.constat).toMatch(/^Statut : CONFORME$/m);
    expect(r.constat).toContain('docker compose -p les-maths-en-jouant -f docker-compose.devpilot.yml up -d --build');
    for (const c of ['Nom de projet (-p) : les-maths-en-jouant', 'Fichier Compose (-f) : docker-compose.devpilot.yml seul', 'Services : mongo, api, web'])
      expect(r.constat).toContain(`| ${c} | OK |`);
    expect(r.constat).toContain('les-maths-en-jouant|~/math-enfant/docker-compose.devpilot.yml|~/math-enfant|web|running');
    expect(r.constat).not.toContain('/home/decideur');
    expect(r.constat.match(/^# /gm)).toHaveLength(1);
  });

  it.each([
    ['autre nom de projet', BOUTON.map((l) => l.replace('les-maths-en-jouant|', 'devpilot-42|')), /Nom de projet .*NON CONFORME \(relevé : devpilot-42\)/],
    [
      'fichier de surcharge ajouté',
      BOUTON.map((l) => l.replace('devpilot.yml|', 'devpilot.yml,/tmp/devpilot/override.yml|')),
      /Fichier Compose .*NON CONFORME \(relevé : docker-compose\.devpilot\.yml override\.yml\)/,
    ],
    ['service manquant', BOUTON.slice(0, 2), /Services .*NON CONFORME \(relevé : api mongo\)/],
  ])('%s : NON CONFORME, code 1, écart nommé', (_, lignes, ecart) => {
    const r = lancer(lignes);
    expect(r.status).toBe(1);
    expect(r.constat).toMatch(/^Statut : NON CONFORME$/m);
    expect(r.constat).toMatch(ecart);
  });

  it('autres projets Compose ignorés ; aucun conteneur du bouton : code 2, rien d’écrit, projets listés', () => {
    const r = lancer([ligne('lmej-test', '/home/decideur/x/docker-compose.test.yml', 'mongo')]);
    expect(r.status).toBe(2);
    expect(r.constat).toBeNull();
    expect(r.stderr).toMatch(/cliquer d'abord sur le bouton/);
    expect(r.stderr).toContain('les-maths-en-jouant running(3)');
  });

  it('Docker inutilisable : code 3, rien d’écrit, aucune lecture de conteneur', () => {
    const r = lancer(BOUTON, { DOCKER_KO: '1' });
    expect(r.status).toBe(3);
    expect(r.constat).toBeNull();
    expect(r.journal).not.toMatch(/^ps /m);
  });

  it('constat versionné : EN ATTENTE (jamais inventé) avec la procédure, ou CONFORME avec ses critères tous OK', () => {
    const contenu = readFileSync(join(racine, CONSTAT), 'utf8');
    const statut = /^Statut : (EN ATTENTE|CONFORME|NON CONFORME)$/m.exec(contenu)?.[1];
    expect(statut).toBeDefined();
    if (statut === 'EN ATTENTE') expect(contenu).toContain('./scripts/constater-bouton-devpilot.sh');
    else expect(contenu).toMatch(/## Étiquettes Compose relevées/);
    if (statut === 'CONFORME') expect(contenu).not.toMatch(/NON CONFORME/);
  });
});
