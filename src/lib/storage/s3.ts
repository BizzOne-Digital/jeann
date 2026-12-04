import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getEnv } from "@/lib/config/env";
import { signStorageUrl } from "@/lib/storage/signing";
import { encryptObject } from "@/lib/storage/encryption";
import type { PutObjectInput, PutObjectResult, SignedUrlOptions, StorageProvider } from "@/lib/storage/types";

/**
 * Private files in an AWS S3 bucket (Canada: ca-central-1).
 *
 * - The bucket stays private. There is never a link straight to the bucket: downloads go through the app
 *   (/api/storage/local), which checks the login and the account that owns the file first.
 * - Each file is already encrypted by the app (see encryption.ts, a key per account) before it leaves the server,
 *   and S3 encrypts it again at rest (SSE-S3).
 */
let client: S3Client | null = null;

function bucket(): string {
  const b = getEnv().STORAGE_BUCKET;
  if (!b) throw new Error("STORAGE_BUCKET is required when STORAGE_PROVIDER=s3");
  return b;
}

function s3(): S3Client {
  if (client) return client;
  const env = getEnv();
  client = new S3Client({
    region: env.STORAGE_REGION || "ca-central-1",
    ...(env.STORAGE_ENDPOINT ? { endpoint: env.STORAGE_ENDPOINT, forcePathStyle: true } : {}),
    ...(env.STORAGE_ACCESS_KEY && env.STORAGE_SECRET_KEY
      ? { credentials: { accessKeyId: env.STORAGE_ACCESS_KEY, secretAccessKey: env.STORAGE_SECRET_KEY } }
      : {}),
  });
  return client;
}

function objectKey(key: string): string {
  return "private/" + key.replace(/^\/+/, "").replace(/\.\./g, "");
}

export class S3StorageProvider implements StorageProvider {
  async putPrivate(input: PutObjectInput): Promise<PutObjectResult> {
    const body = Buffer.from(input.body);
    await s3().send(
      new PutObjectCommand({
        Bucket: bucket(),
        Key: objectKey(input.key),
        Body: encryptObject(input.key, body),
        ContentType: "application/octet-stream",
        ServerSideEncryption: "AES256",
      }),
    );
    return { key: input.key, size: body.length, mimeType: input.mimeType };
  }

  async putPublic(): Promise<PutObjectResult & { publicUrl: string }> {
    // The bucket is private on purpose. Nothing in the portals needs a public file.
    throw new Error("public_upload_not_supported");
  }

  async getSignedUrl(key: string, options?: SignedUrlOptions): Promise<string> {
    const env = getEnv();
    const expires = Math.floor(Date.now() / 1000) + (options?.expiresInSeconds ?? 300);
    const params: Record<string, string> = { key, exp: String(expires), disposition: options?.disposition ?? "attachment" };
    if (options?.filename) params.filename = options.filename;
    return `${env.APP_URL}/api/storage/local?${signStorageUrl(params, expires)}`;
  }

  async delete(key: string): Promise<void> {
    await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: objectKey(key) }));
  }
}

/** The stored bytes of one file (still encrypted; the caller decrypts). */
export async function readS3Object(key: string): Promise<Buffer> {
  const res = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: objectKey(key) }));
  if (!res.Body) throw new Error("not_found");
  return Buffer.from(await res.Body.transformToByteArray());
}
