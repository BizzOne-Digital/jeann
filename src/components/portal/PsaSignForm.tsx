"use client";

import { useRef, useState } from "react";
import { PassportCamera } from "@/components/portal/PassportCamera";

type Method = "drawn" | "image" | "signed_copy";

/**
 * Signing the PSA from the buying (or selling) portal: sign on screen or upload the signature, upload the company stamp
 * (placed next to the signature) and attach the director's passport. Uploading an already signed and stamped copy still works.
 */
export function PsaSignForm({ transactionId, docId, onDone }: { transactionId: string; docId: string; onDone: (message: string) => void }) {
  const [method, setMethod] = useState<Method>("drawn");
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [agree, setAgree] = useState(false);
  const [sigFile, setSigFile] = useState<File | null>(null);
  const [stamp, setStamp] = useState<File | null>(null);
  const [passport, setPassport] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const inked = useRef(false);

  function pos(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * e.currentTarget.width, y: ((e.clientY - r.top) / r.height) * e.currentTarget.height };
  }
  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    drawing.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    const ctx = e.currentTarget.getContext("2d")!;
    const p = pos(e);
    ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.strokeStyle = "#111";
    ctx.beginPath(); ctx.moveTo(p.x, p.y);
  }
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const p = pos(e);
    const ctx = e.currentTarget.getContext("2d")!;
    ctx.lineTo(p.x, p.y); ctx.stroke(); inked.current = true;
  }
  function clear() {
    const c = canvas.current;
    if (!c) return;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    inked.current = false;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const fd = new FormData();
    fd.set("signatoryName", name);
    fd.set("signatoryTitle", title);
    fd.set("method", method);
    fd.set("confirm", agree ? "true" : "false");
    if (passport) fd.set("passport", passport);
    if (stamp && method !== "signed_copy") fd.set("stamp", stamp);
    if (method === "drawn") {
      const c = canvas.current;
      if (c && inked.current) {
        const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
        if (blob) fd.set("signature", new File([blob], "signature.png", { type: "image/png" }));
      }
    } else if (sigFile) fd.set("signature", sigFile);
    setBusy(true);
    const res = await fetch(`/api/transactions/${transactionId}/documents/${docId}/sign-onscreen`, { method: "POST", credentials: "same-origin", body: fd });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(j.error ?? "The PSA could not be signed.");
    onDone("The signed PSA with your company stamp and passport copy has been sent to Finekarts.");
  }

  const field = "rounded border border-[var(--line)] p-2 text-sm w-full";
  return (
    <form onSubmit={submit} className="mt-3 grid gap-4 rounded border border-[var(--line)] p-4 sm:max-w-xl">
      <label className="grid gap-1 text-sm">Signer's full name
        <input className={field} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required />
      </label>
      <label className="grid gap-1 text-sm">Title (optional)
        <input className={field} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
      </label>
      <fieldset className="grid gap-2 text-sm">
        <legend className="mb-1 font-medium">How do you want to sign?</legend>
        <label><input type="radio" checked={method === "drawn"} onChange={() => setMethod("drawn")} /> Sign here on the screen</label>
        <label><input type="radio" checked={method === "image"} onChange={() => setMethod("image")} /> Upload my signature (PNG or JPG)</label>
        <label><input type="radio" checked={method === "signed_copy"} onChange={() => setMethod("signed_copy")} /> I signed and stamped the downloaded PSA myself and will upload it</label>
      </fieldset>
      {method === "drawn" ? (
        <div className="grid gap-2">
          <canvas ref={canvas} width={600} height={200} className="w-full touch-none rounded border border-[var(--line)] bg-white"
            onPointerDown={down} onPointerMove={move} onPointerUp={() => { drawing.current = false; }} onPointerLeave={() => { drawing.current = false; }} />
          <button type="button" onClick={clear} className="w-fit text-sm underline">Clear</button>
        </div>
      ) : (
        <label className="grid gap-1 text-sm">{method === "image" ? "Signature (PNG or JPG)" : "Signed and stamped PSA (PDF, PNG or JPG)"}
          <input type="file" accept={method === "image" ? "image/png,image/jpeg" : "application/pdf,image/png,image/jpeg"} onChange={(e) => setSigFile(e.target.files?.[0] ?? null)} />
        </label>
      )}
      {method !== "signed_copy" ? (
        <label className="grid gap-1 text-sm">Company stamp (PNG or JPG). It is placed next to the signature.
          <input type="file" accept="image/png,image/jpeg" onChange={(e) => setStamp(e.target.files?.[0] ?? null)} />
        </label>
      ) : null}
      <label className="grid gap-1 text-sm">Director's passport copy (PDF, PNG or JPG)
        <input type="file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => setPassport(e.target.files?.[0] ?? null)} />
      </label>
      <PassportCamera onFile={setPassport} />
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>I have read the PSA and I agree to it. I sign it for the company I am authorized to represent.</span></label>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <button disabled={busy} className="btn btn-primary w-fit" type="submit">{busy ? "Sending..." : "Sign and send the PSA"}</button>
    </form>
  );
}
