import mongoose from "mongoose";

export const isTransactionUnsupported = (error) =>
  error?.code === 20 ||
  /transaction numbers are only allowed|replica set|does not support transactions|transactions are not supported/i.test(
    error?.message || "",
  );

/**
 * Executes work inside a MongoDB transaction when supported by the deployment,
 * and falls back to standalone execution (with optional compensating rollback)
 * when connected to a local standalone MongoDB server.
 */
export const runWithOptionalTransaction = async (work, onStandaloneFallbackError) => {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (error) {
    if (!isTransactionUnsupported(error)) throw error;
  } finally {
    await session.endSession();
  }

  try {
    return await work(null);
  } catch (error) {
    if (onStandaloneFallbackError) {
      await onStandaloneFallbackError(error).catch(() => null);
    }
    throw error;
  }
};
