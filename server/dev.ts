import 'dotenv/config';
import app from './app.js';
import { isDatabaseConfigured } from './db/index.js';
import { isTmdbConfigured } from './services/tmdb.js';

const PORT = Number(process.env.PORT || 3001);

app.listen(PORT, () => {
  console.log(`[PlayPool API] listening on http://localhost:${PORT}`);
  console.log(
    `[PlayPool API] Neon DB: ${isDatabaseConfigured() ? 'CONNECTED' : 'FALLBACK'} | TMDB: ${
      isTmdbConfigured() ? 'LIVE' : 'MOCK'
    } | AniList: LIVE`
  );
});
