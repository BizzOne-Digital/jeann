import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { decryptObject, encryptObject, keyScope } from "@/lib/storage/encryption";

const KEY = "a-test-master-key-that-is-long-enough-32+";

describe("private file encryption", () => {
  beforeEach(() => {
    process.env.FILE_ENCRYPTION_KEY = KEY;
  });
  afterEach(() => {
    delete process.env.FILE_ENCRYPTION_KEY;
  });

  it("encrypts and decrypts, and the stored bytes do not contain the file", () => {
    const plain = Buffer.from("passport number 123456789");
    const stored = encryptObject("kyb/orgA/p/v1/x", plain);
    expect(stored.includes(Buffer.from("passport"))).toBe(false);
    expect(decryptObject("kyb/orgA/p/v1/x", stored).equals(plain)).toBe(true);
  });

  it("a file copied under another storage key (another account) does not decrypt", () => {
    const stored = encryptObject("kyb/orgA/p/v1/x", Buffer.from("secret"));
    expect(() => decryptObject("kyb/orgB/p/v1/x", stored)).toThrow();
    expect(() => decryptObject("kyb/orgA/p/v1/other", stored)).toThrow();
  });

  it("a tampered file is refused", () => {
    const stored = encryptObject("trade/o/t/d/v1", Buffer.from("contract"));
    stored[stored.length - 1] ^= 1;
    expect(() => decryptObject("trade/o/t/d/v1", stored)).toThrow();
  });

  it("older unencrypted files are still read as they are", () => {
    const old = Buffer.from("%PDF-1.4 older file");
    expect(decryptObject("trade/o/t/d/v1", old).equals(old)).toBe(true);
  });

  it("the key is scoped to the owner folder", () => {
    expect(keyScope("kyb/orgA/p/v1/x")).toBe("kyb/orgA");
    expect(keyScope("/shipping/orgB/lot/doc")).toBe("shipping/orgB");
  });

  it("without a master key files are stored as they are (set FILE_ENCRYPTION_KEY in production)", () => {
    delete process.env.FILE_ENCRYPTION_KEY;
    const plain = Buffer.from("data");
    expect(encryptObject("kyb/o/p", plain).equals(plain)).toBe(true);
  });
});
