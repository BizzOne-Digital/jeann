// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { PassportCamera } from "@/components/portal/PassportCamera";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function mount() {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const onFile = vi.fn();
  await act(async () => createRoot(host).render(<PassportCamera onFile={onFile} />));
  return { host, onFile };
}
const click = async (el: Element | undefined | null) => act(async () => { (el as HTMLElement).click(); });

describe("PassportCamera", () => {
  it("offers a camera button and explains when the browser has no camera", async () => {
    Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
    const { host, onFile } = await mount();
    expect(host.textContent).toContain("Take photo with camera");
    await click(host.querySelector("button"));
    expect(host.textContent).toContain("choose a file instead");
    expect(onFile).not.toHaveBeenCalled();
  });

  it("explains when camera access is refused", async () => {
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: () => Promise.reject(new Error("denied")) }, configurable: true });
    const { host } = await mount();
    await click(host.querySelector("button"));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Allow camera access");
  });

  it("opens the live preview when the camera is allowed", async () => {
    const stop = vi.fn();
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: () => Promise.resolve({ getTracks: () => [{ stop }] }) }, configurable: true });
    const { host } = await mount();
    await click(host.querySelector("button"));
    expect(host.querySelector("video")).not.toBeNull();
    expect(host.textContent).toContain("Capture photo");
    await click(Array.from(host.querySelectorAll("button")).find((b) => b.textContent === "Cancel"));
    expect(stop).toHaveBeenCalled();
  });
});
