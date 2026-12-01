import 'dotenv/config';
import app from './app.js';
import { connectDatabase } from './config/database.js';
import { env } from './config/env.js';

let isConnected = false;

const ensureDatabase = async () => {
  if (!isConnected) {
    try {
      await connectDatabase();
      isConnected = true;
    } catch (err) {
      console.error('Database connection error:', err);
    }
  }
};

// Connect DB on serverless cold start
ensureDatabase();

// Local server startup if run directly
if (process.env.VERCEL !== '1' && process.env.NODE_ENV !== 'production') {
  const startServer = async () => {
    await ensureDatabase();
    app.listen(env.port, () => {
      console.log(`DukaanVoice backend listening on port ${env.port}`);
    });
  };
  startServer().catch((error) => {
    console.error('Failed to start the server', error);
  });
}

export default async function handler(req, res) {
  await ensureDatabase();
  return app(req, res);
}
