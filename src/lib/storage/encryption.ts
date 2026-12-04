import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "crypto";

/**
 * Encryption of private files at rest (AES-256-GCM).
 *
 * - A separate key is derived for each owner folder of the storage key (kyb/<org>, trade/<org>, shipping/<org>...)
 *   from the master key FILE_ENCRYPTION_KEY, so one account's files are not encrypted with another account's key.
 * - The storage key is bound to the file (authenticated data): a file copied to another key does not decrypt.
 * - Layout: "FKE1" | iv (12) | auth tag (16) | ciphertext. Files written before encryption was on have no "FKE1"
 *   header and are still read as they are.
 */
const MAGIC = Buffer.from("FKE1");

function masterKey(): string | undefined {
  const k = process.env.FILE_ENCRYPTION_KEY;
  return k && k.length >= 32 ? k : undefined;
}

/** The owner folder of a storage key: the first two segments (type and organization). */
export function keyScope(storageKey: string): string {
  return storageKey.replace(/^\/+/, "").split("/").slice(0, 2).join("/");
}

function deriveKey(master: string, scope: string): Buffer {
  return Buffer.from(hkdfSync("sha256", Buffer.from(master, "utf8"), Buffer.from("finekarts-file-v1"), Buffer.from(scope, "utf8"), 32));
}

export function encryptionEnabled(): boolean {
  return Boolean(masterKey());
}

export function encryptObject(storageKey: string, plain: Buffer): Buffer {
  const master = masterKey();
  if (!master) return plain;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(master, keyScope(storageKey)), iv);
  cipher.setAAD(Buffer.from(storageKey, "utf8"));
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]);
}

export function decryptObject(storageKey: string, stored: Buffer): Buffer {
  if (stored.length < MAGIC.length || !stored.subarray(0, MAGIC.length).equals(MAGIC)) return stored; // older, unencrypted file
  const master = masterKey();
  if (!master) throw new Error("file_encryption_key_missing");
  const iv = stored.subarray(4, 16);
  const tag = stored.subarray(16, 32);
  const decipher = createDecipheriv("aes-256-gcm", deriveKey(master, keyScope(storageKey)), iv);
  decipher.setAAD(Buffer.from(storageKey, "utf8"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(stored.subarray(32)), decipher.final()]);
}
