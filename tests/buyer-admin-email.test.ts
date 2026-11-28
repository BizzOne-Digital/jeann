import { beforeEach, describe, expect, it, vi } from "vitest";

const sent: Array<{ to: unknown; subject: string; text: string; html?: string }> = [];

vi.mock("@/lib/email", () => ({
  sendEmail: vi.fn(async (input: { to: unknown; subject: string; text: string; html?: string }) => {
    sent.push(input);
    return { id: "test", provider: "test" };
  }),
}));

vi.mock("@/lib/config/env", () => ({
  getEnv: () => ({ APP_URL: "https://portal.example.com/", ADMIN_NOTIFY_EMAIL: "admin@example.com", INITIAL_ADMIN_EMAIL: "admin@example.com" }),
  getSessionSecret: () => "test-session-secret-test-session-secret-123456",
}));

import { notifyAdminNewBuyerRegistration, notifyBuyerProfileSubmitted } from "@/lib/email/buyer-notifications";
import { verifyBuyerDecisionToken } from "@/lib/admin/buyer-decision-token";

function tokenFrom(text: string): string {
  const match = /buyer-decision\?token=([^\s"<]+)/.exec(text);
  expect(match).not.toBeNull();
  return decodeURIComponent(match![1]);
}

describe("the admin email lets the admin approve or decline the buyer", () => {
  beforeEach(() => {
    sent.length = 0;
  });

  it("the registration email carries the decision link, as text and as buttons", async () => {
    await notifyAdminNewBuyerRegistration({
      organizationName: "Demo Buyer",
      contactName: "Demo Contact",
      contactEmail: "demo@example.com",
      country: "Canada",
      organizationId: "6b0b2d97daaeb9dae350444f",
    });
    expect(sent).toHaveLength(1);
    const mail = sent[0];
    expect(mail.subject).toContain("approve or decline");
    expect(mail.text).toContain("https://portal.example.com/buyer-decision?token=");
    expect(mail.html).toContain("APPROVE this buyer");
    expect(mail.html).toContain("DECLINE this buyer");
    expect(mail.html).toContain("https://portal.example.com/buyer-decision?token=");
    const check = verifyBuyerDecisionToken(tokenFrom(mail.text));
    expect(check).toEqual({ ok: true, orgId: "6b0b2d97daaeb9dae350444f" });
  });

  it("the submitted-profile email carries the same link and buttons", async () => {
    await notifyBuyerProfileSubmitted({
      organizationName: "Demo Buyer",
      contactName: "Demo Contact",
      contactEmail: "demo@example.com",
      organizationId: "6b0b2d97daaeb9dae350444f",
    });
    const admin = sent.find((m) => JSON.stringify(m.to).includes("admin@example.com"));
    expect(admin).toBeDefined();
    expect(admin!.html).toContain("APPROVE this buyer");
    expect(verifyBuyerDecisionToken(tokenFrom(admin!.text)).ok).toBe(true);
  });

  it("company names are escaped in the html", async () => {
    await notifyAdminNewBuyerRegistration({
      organizationName: "<b>Evil</b> & Co",
      contactName: "A",
      contactEmail: "a@example.com",
      country: "Canada",
      organizationId: "6b0b2d97daaeb9dae350444f",
    });
    expect(sent[0].html).not.toContain("<b>Evil</b>");
    expect(sent[0].html).toContain("&lt;b&gt;Evil&lt;/b&gt; &amp; Co");
  });
});
