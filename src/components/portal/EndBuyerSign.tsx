"use client";

import { useEffect, useRef, useState } from "react";
import { PassportCamera } from "@/components/portal/PassportCamera";

type Method = "drawn" | "image" | "signed_copy";

/**
 * The end buyer signs the PSA through the temporary link: sign with the mouse or finger, upload an electronic
 * signature, or download the PSA, sign and stamp it, and upload it. A passport copy is always attached.
 */
export function EndBuyerSign({ token }: { token: string }) {
  const api = `/api/public/end-buyer/${token}`;
  const [info, setInfo] = useState<{ title: string; canSign: boolean; message?: string; expiresAt?: string } | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<Method>("drawn");
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [agree, setAgree] = useState(false);
  const [signFile, setSignFile] = useState<File | null>(null);
  const [passport, setPassport] = useState<File | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const inked = useRef(false);

  useEffect(() => {
    void (async () => {
      const res = await fetch(api, { cache: "no-store" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return setError(j.error ?? "This link could not be opened.");
      setInfo(j);
    })();
  }, [api]);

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
    const c = canvas.current; if (!c) return;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height); inked.current = false;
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
    if (method === "drawn") {
      const c = canvas.current;
      if (c && inked.current) {
        const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
        if (blob) fd.set("signature", new File([blob], "signature.png", { type: "image/png" }));
      }
    } else if (signFile) fd.set("signature", signFile);
    setBusy(true);
    const res = await fetch(api, { method: "POST", body: fd });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(j.error ?? "The document could not be signed.");
    setDone(true);
  }

  if (error && !info) return <p className="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>;
  if (!info) return <p className="text-sm text-[var(--stone)]">Loading...</p>;
  if (done) return <p className="rounded border border-green-200 bg-green-50 p-4 text-sm text-green-800">Thank you. Your signed document and passport copy have been sent to Finekarts and your agent. You do not need to do anything else.</p>;
  if (!info.canSign) return <p className="rounded border border-[var(--line)] p-4 text-sm">{info.message}</p>;

  const field = "rounded border border-[var(--line)] p-2 text-sm w-full";
  return (
    <form onSubmit={submit} className="grid gap-5 sm:max-w-xl">
      <section className="rounded border border-[var(--line)] bg-white p-4 text-sm">
        <p className="font-medium">{info.title}</p>
        <p className="mt-1 text-[var(--stone)]">Read the document before you sign it.</p>
        <a className="mt-2 inline-block underline" href={`${api}/file`}>Download the document</a>
      </section>

      <label className="grid gap-1 text-sm">Your full name
        <input className={field} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required />
      </label>
      <label className="grid gap-1 text-sm">Your title (optional)
        <input className={field} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
      </label>

      <fieldset className="grid gap-2 text-sm">
        <legend className="mb-1 font-medium">How do you want to sign?</legend>
        <label><input type="radio" checked={method === "drawn"} onChange={() => setMethod("drawn")} /> Sign here with the mouse or your finger</label>
        <label><input type="radio" checked={method === "image"} onChange={() => setMethod("image")} /> Upload my electronic signature (PNG or JPG)</label>
        <label><input type="radio" checked={method === "signed_copy"} onChange={() => setMethod("signed_copy")} /> I downloaded it, signed and stamped it, and will upload it</label>
      </fieldset>

      {method === "drawn" ? (
        <div className="grid gap-2">
          <canvas ref={canvas} width={600} height={200} className="w-full touch-none rounded border border-[var(--line)] bg-white"
            onPointerDown={down} onPointerMove={move} onPointerUp={() => { drawing.current = false; }} onPointerLeave={() => { drawing.current = false; }} />
          <button type="button" onClick={clear} className="w-fit text-sm underline">Clear</button>
        </div>
      ) : (
        <label className="grid gap-1 text-sm">{method === "image" ? "Your electronic signature" : "The signed and stamped document (PDF, PNG or JPG)"}
          <input type="file" accept={method === "image" ? "image/png,image/jpeg" : "application/pdf,image/png,image/jpeg"} onChange={(e) => setSignFile(e.target.files?.[0] ?? null)} />
        </label>
      )}

      <label className="grid gap-1 text-sm">A copy of your passport (PDF, PNG or JPG)
        <input type="file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => setPassport(e.target.files?.[0] ?? null)} />
      </label>
      <PassportCamera onFile={setPassport} />

      <label className="flex gap-2 text-sm"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>I have read this document and I agree to it. I sign it on my own behalf or for the company I am authorized to represent.</span></label>

      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <button disabled={busy} className="w-fit rounded bg-[var(--navy)] px-5 py-2 text-sm text-white">{busy ? "Sending..." : "Sign and send"}</button>
      <p className="text-xs text-[var(--stone)]">After you send it, the agent can see it but cannot change anything. This link works once{info.expiresAt ? ` and until ${new Date(info.expiresAt).toLocaleString()}` : ""}.</p>
    </form>
  );
}
