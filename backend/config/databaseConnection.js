import mongoose from "mongoose";
import { connectDatabase } from "./database.js";

let databaseConnectionPromise = null;

export const ensureDatabase = async () => {
  // Reuse an existing connection.
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  // Reuse an ongoing connection attempt.
  if (!databaseConnectionPromise) {
    databaseConnectionPromise = connectDatabase()
      .then(() => mongoose.connection)
      .catch((error) => {
        databaseConnectionPromise = null;
        throw error;
      });
  }

  return databaseConnectionPromise;
};
