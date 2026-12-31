import mongoose from "mongoose";
import { getEnv } from "@/lib/config/env";

declare global {
  var __finekartsMongo:
    | {
        conn: typeof mongoose | null;
        promise: Promise<typeof mongoose> | null;
      }
    | undefined;
}

const globalCache = global.__finekartsMongo ?? { conn: null, promise: null };
global.__finekartsMongo = globalCache;

export function isMongoConfigured(): boolean {
  return Boolean(getEnv().MONGODB_URI);
}

export async function connectMongo(): Promise<typeof mongoose> {
  const env = getEnv();
  if (!env.MONGODB_URI) {
    throw new Error(
      "MONGODB_URI is not configured. Set it in .env.local to enable database features.",
    );
  }

  if (globalCache.conn) return globalCache.conn;

  if (!globalCache.promise) {
    globalCache.promise = mongoose.connect(env.MONGODB_URI, {
      dbName: env.MONGODB_DB_NAME,
      bufferCommands: false,
      // Fail fast (the default waits 30 seconds) so a slow or blocked database does not freeze every page.
      // Set MONGO_AUTO_INDEX=false once the indexes exist: otherwise every cold start re-checks about 230 indexes.
      autoIndex: process.env.MONGO_AUTO_INDEX !== "false",
      serverSelectionTimeoutMS: 8000,
      connectTimeoutMS: 8000,
    });
  }

  try {
    globalCache.conn = await globalCache.promise;
  } catch (error) {
    // A failed attempt must not be remembered: the next request tries again.
    globalCache.promise = null;
    throw error;
  }
  return globalCache.conn;
}

export async function tryConnectMongo(): Promise<typeof mongoose | null> {
  if (!isMongoConfigured()) return null;
  try {
    return await connectMongo();
  } catch {
    return null;
  }
}
