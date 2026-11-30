import { describe, expect, it } from "vitest";
import { withLiveSiteUrl, type AppEnv } from "@/lib/config/env";

const env = (url: string) => ({ APP_URL: url }) as AppEnv;

describe("the link address in emails on the live site", () => {
  it("replaces a local APP_URL with the production address on Vercel production", () => {
    const out = withLiveSiteUrl(env("http://localhost:3000"), { VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "finekarts.vercel.app" });
    expect(out.APP_URL).toBe("https://finekarts.vercel.app");
  });

  it("keeps a correct APP_URL", () => {
    const out = withLiveSiteUrl(env("https://finekarts.com"), { VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "finekarts.vercel.app" });
    expect(out.APP_URL).toBe("https://finekarts.com");
  });

  it("never changes anything outside Vercel production (local work and previews)", () => {
    expect(withLiveSiteUrl(env("http://localhost:3000"), {}).APP_URL).toBe("http://localhost:3000");
    expect(withLiveSiteUrl(env("http://localhost:3000"), { VERCEL_ENV: "preview", VERCEL_PROJECT_PRODUCTION_URL: "x.vercel.app" }).APP_URL).toBe("http://localhost:3000");
  });

  it("keeps a local APP_URL when Vercel gives no production address", () => {
    expect(withLiveSiteUrl(env("http://localhost:3000"), { VERCEL_ENV: "production" }).APP_URL).toBe("http://localhost:3000");
  });
});
