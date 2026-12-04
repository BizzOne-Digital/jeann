import { getEnv } from "@/lib/config/env";
import { LocalStorageProvider } from "@/lib/storage/local";
import { S3StorageProvider } from "@/lib/storage/s3";
import type { StorageProvider } from "@/lib/storage/types";

let cached: StorageProvider | null = null;

export function getStorageProvider(): StorageProvider {
  if (cached) return cached;
  const env = getEnv();
  switch (env.STORAGE_PROVIDER) {
    case "local":
      cached = new LocalStorageProvider();
      return cached;
    case "s3":
      cached = new S3StorageProvider();
      return cached;
    default:
      cached = new LocalStorageProvider();
      return cached;
  }
}

export type { StorageProvider } from "@/lib/storage/types";
