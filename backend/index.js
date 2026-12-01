
import 'dotenv/config';

import app from './app.js';
import { connectDatabase } from './config/database.js';

let databaseConnectionPromise = null;

const ensureDatabase = async () => {
  if (!databaseConnectionPromise) {
    databaseConnectionPromise = connectDatabase().catch((error) => {
      databaseConnectionPromise = null;
      throw error;
    });
  }

  await databaseConnectionPromise;
};

// Vercel serverless handler
export default async function handler(req, res) {
  try {
    await ensureDatabase();

    return app(req, res);
  } catch (error) {
    console.error('Backend initialization failed:', error);

    return res.status(503).json({
      success: false,
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'Backend service is temporarily unavailable'
      }
    });
  }
}
