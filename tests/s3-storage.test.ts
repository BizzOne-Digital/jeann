import { beforeEach, describe, expect, it, vi } from "vitest";

const sent: { name: string; input: Record<string, unknown> }[] = [];
const store = new Map<string, Buffer>();

vi.mock("@aws-sdk/client-s3", () => {
  class Cmd {
    constructor(public input: Record<string, unknown>) {}
  }
  class PutObjectCommand extends Cmd {}
  class GetObjectCommand extends Cmd {}
  class DeleteObjectCommand extends Cmd {}
  class S3Client {
    async send(cmd: Cmd) {
      const name = cmd.constructor.name;
      sent.push({ name, input: cmd.input });
      const key = String(cmd.input.Key);
      if (name === "PutObjectCommand") store.set(key, Buffer.from(cmd.input.Body as Buffer));
      if (name === "GetObjectCommand") {
        const b = store.get(key);
        return { Body: b ? { transformToByteArray: async () => new Uint8Array(b) } : undefined };
      }
      if (name === "DeleteObjectCommand") store.delete(key);
      return {};
    }
  }
  return { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand };
});

describe("S3 storage (Canada bucket)", () => {
  beforeEach(() => {
    sent.length = 0;
    store.clear();
    process.env.STORAGE_PROVIDER = "s3";
    process.env.STORAGE_BUCKET = "finekarts-test";
    process.env.STORAGE_REGION = "ca-central-1";
    process.env.FILE_ENCRYPTION_KEY = "a-test-master-key-that-is-long-enough-32+";
    process.env.APP_URL = "http://localhost:3000";
    vi.resetModules();
  });

  it("stores only encrypted bytes in a private prefix, with S3 encryption on, and reads them back", async () => {
    const { S3StorageProvider } = await import("@/lib/storage/s3");
    const { readPrivateObject } = await import("@/lib/storage/local");
    const p = new S3StorageProvider();
    await p.putPrivate({ key: "kyb/orgA/p/v1/f", body: Buffer.from("passport 123"), mimeType: "application/pdf" });
    const put = sent[0];
    expect(put.input.Key).toBe("private/kyb/orgA/p/v1/f");
    expect(put.input.Bucket).toBe("finekarts-test");
    expect(put.input.ServerSideEncryption).toBe("AES256");
    expect((put.input.Body as Buffer).includes(Buffer.from("passport"))).toBe(false);
    expect((await readPrivateObject("kyb/orgA/p/v1/f")).toString()).toBe("passport 123");
  });

  it("a download link goes through the app, never straight to the bucket, and public uploads are refused", async () => {
    const { S3StorageProvider } = await import("@/lib/storage/s3");
    const p = new S3StorageProvider();
    const url = await p.getSignedUrl("kyb/orgA/p/v1/f");
    expect(url.startsWith("http://localhost:3000/api/storage/local?")).toBe(true);
    expect(url.includes("amazonaws")).toBe(false);
    await expect(p.putPublic()).rejects.toThrow();
  });
});
