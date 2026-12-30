// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DocumentFillForm } from "@/components/portal/DocumentFillForm";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FORM = {
  templateMissing: false,
  documentType: "sco",
  side: "buyer",
  blocks: [{ type: "paragraph", content: "Quantity {{quantity}} for {{buyerName}}", order: 0 }],
  values: {},
  labels: { quantity: "QUANTITY", buyerName: "BUYER NAME" },
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let host: HTMLDivElement;
let root: Root;

async function mount() {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(<DocumentFillForm transactionId="tx1" documentType="sco" title="SCO" onChanged={() => undefined} />);
    await sleep(30);
  });
}
async function unmount() {
  await act(async () => root.unmount());
  host.remove();
}
function boxes() {
  return Array.from(host.querySelectorAll("input.field, textarea.field")) as HTMLInputElement[];
}
async function type(el: HTMLInputElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    await sleep(900);
  });
}
const quantityBox = () => boxes().find((b) => b.closest("label")?.textContent?.includes("QUANTITY") && !b.closest("label")?.textContent?.includes("unit"))!;

describe("SCO form keeps what is typed", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => FORM })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("saves while typing and restores after the form is closed and opened again", async () => {
    await mount();
    await type(quantityBox(), "5000");
    expect(window.localStorage.getItem("finekarts-fill-draft:tx1:sco")).toContain("5000");
    expect(host.textContent).toContain("saved automatically");
    await unmount();
    await mount();
    expect(quantityBox().value).toBe("5000");
    expect(host.innerHTML).toContain("5000");
    await unmount();
  });

  it("does not mix up two different orders", async () => {
    await mount();
    await type(quantityBox(), "777");
    await unmount();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root.render(<DocumentFillForm transactionId="tx2" documentType="sco" title="SCO" onChanged={() => undefined} />);
      await sleep(30);
    });
    expect(quantityBox().value).toBe("");
    await unmount();
  });

  it("clear my entries empties the form and the saved copy", async () => {
    await mount();
    await type(quantityBox(), "123");
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const clear = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Clear my entries"))!;
    await act(async () => {
      clear.click();
      await sleep(900);
    });
    expect(quantityBox().value).toBe("");
    expect(window.localStorage.getItem("finekarts-fill-draft:tx1:sco")).toBeNull();
    await unmount();
  });

  it("ignores unreadable saved data without breaking the form", async () => {
    window.localStorage.setItem("finekarts-fill-draft:tx1:sco", "{not json");
    await mount();
    expect(boxes().length).toBeGreaterThan(0);
    expect(quantityBox().value).toBe("");
    await unmount();
  });
});
