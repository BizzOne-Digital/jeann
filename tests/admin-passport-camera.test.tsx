// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { TransactionDocumentsPanel } from "@/components/portal/TransactionDocumentsPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("staff upload of the passport copy", () => {
  it("shows the camera first for the passport type and a normal file box for other types", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    await act(async () => createRoot(host).render(<TransactionDocumentsPanel transactionId="t1" documents={[]} isStaff mode="buyer" />));
    const select = Array.from(host.querySelectorAll("select")).find((s) => Array.from(s.options).some((o) => o.value === "passport_copy")) as HTMLSelectElement;
    expect(select).toBeTruthy();
    expect(host.querySelector('input[name="file"]')).not.toBeNull();
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
    await act(async () => { setter.call(select, "passport_copy"); select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(host.textContent).toContain("Take photo of passport");
    expect(host.textContent).toContain("Or upload a file instead");
    expect(host.querySelector('input[name="file"]')).toBeNull();
  });
});
