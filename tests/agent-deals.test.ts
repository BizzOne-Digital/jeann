import { beforeEach, describe, expect, it, vi } from "vitest";

const created: Record<string, unknown>[] = [];
const notify = vi.fn();

vi.mock("@/lib/api/require-api-auth", () => ({
  requireApiAuth: vi.fn(async () => ({
    ctx: {
      userId: "u1",
      memberships: [{ organizationId: "org1", roles: ["agent_org_admin"], status: "active" }],
    },
    sessionUserId: "u1",
  })),
  handleApiError: (e: unknown) => {
    throw e;
  },
}));
vi.mock("@/lib/contracts/template-service", () => ({ findPublishedTemplate: vi.fn(async () => null) }));
vi.mock("@/lib/db/mongoose", () => ({ tryConnectMongo: vi.fn(async () => true) }));
vi.mock("@/lib/audit/log", () => ({ writeAuditEvent: vi.fn(async () => undefined) }));
vi.mock("@/lib/api/request-meta", () => ({ auditRequestMeta: () => ({}) }));
vi.mock("@/lib/notifications/service", () => ({ notifyAdmins: (...a: unknown[]) => notify(...a) }));
// No product has an order code in this test, so any product name is accepted.
vi.mock("@/models", () => ({
  TermsDocument: { find: () => ({ lean: async () => [] }) },
  TermsAcceptance: { find: () => ({ lean: async () => [] }) },
  Product: { find: () => ({ select: () => ({ sort: () => ({ lean: async () => [] }) }) }) },
  AgentDeal: {
    create: vi.fn(async (d: Record<string, unknown>) => {
      created.push(d);
      return { _id: "deal1", ...d };
    }),
  },
}));

import { POST } from "@/app/api/portal/agent/deals/route";

function req(fields: Record<string, string>, file?: File) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  if (file) form.set("file", file);
  return { formData: async () => form } as never;
}

const base = { buyerCompanyName: "Buyer Co", productName: "Rice", documentType: "loi", buyerEmail: "", quantity: "" };

describe("agent deal submission", () => {
  beforeEach(() => {
    created.length = 0;
    notify.mockClear();
  });

  it("stores the buyer's LOI against the agent organization and notifies staff", async () => {
    const res = await POST(req(base, new File(["%PDF-1.4"], "loi.pdf", { type: "application/pdf" })));
    expect(res.status).toBe(200);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ agentOrganizationId: "org1", documentType: "loi", buyerCompanyName: "Buyer Co" });
    expect(created[0].buyerEmail).toBeUndefined();
    expect(notify).toHaveBeenCalledOnce();
  });

  it("rejects a missing file, a bad file type and a missing buyer", async () => {
    expect((await POST(req(base))).status).toBe(422);
    expect((await POST(req(base, new File(["x"], "run.exe")))).status).toBe(422);
    expect((await POST(req({ ...base, buyerCompanyName: "" }, new File(["x"], "a.pdf")))).status).toBe(422);
    expect(created).toHaveLength(0);
  });
});

import { POST as BROKER_POST } from "@/app/api/portal/broker/deals/route";

describe("agent and broker portals stay separate", () => {
  beforeEach(() => {
    created.length = 0;
  });

  it("does not let an agent submit through the broker portal", async () => {
    const res = await BROKER_POST(
      req({ ...base, supplierCompanyName: "Supplier Co" }, new File(["%PDF"], "loi.pdf", { type: "application/pdf" })),
    );
    expect(res.status).toBe(403);
    expect(created).toHaveLength(0);
  });
});

describe("create a new document instead of uploading", () => {
  it("accepts a create request without a file and stores a generated PDF", async () => {
    created.length = 0;
    const res = await POST(req({ ...base, documentType: "icpo", quantity: "100 MT", mode: "create" }));
    expect(res.status).toBe(200);
    expect(created[0]).toMatchObject({ documentType: "icpo", source: "created", mimeType: "application/pdf" });
    expect(String(created[0].filename)).toMatch(/^ICPO-.*\.pdf$/);
  });

  it("still requires a file when the agent is posting a received document", async () => {
    created.length = 0;
    expect((await POST(req({ ...base, mode: "upload" }))).status).toBe(422);
    expect(created).toHaveLength(0);
  });
});
