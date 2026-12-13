import express from 'express';

// Crée l'application Express. `etatBase` renvoie true si MongoDB est joignable.
export function creerApp({ etatBase = async () => false } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/sante', async (_req, res) => {
    let base = false;
    try {
      base = await etatBase();
    } catch {
      base = false;
    }
    res.json({ statut: 'ok', base: base ? 'connectee' : 'indisponible' });
  });

  app.use('/api', (_req, res) => res.status(404).json({ erreur: 'Ressource introuvable' }));

  return app;
}
