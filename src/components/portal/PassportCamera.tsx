"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The passport copy: the camera comes first ("Take photo of passport": live preview, capture, preview and retake),
 * and uploading a file is the smaller alternative for people without a camera or with a scanned PDF.
 * The chosen file (photo or upload) is handed to onFile; the last one chosen is the one used.
 */
export function PassportCamera({ onFile, busy = false }: { onFile: (file: File) => void; busy?: boolean }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);

  function stop() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }

  useEffect(() => stop, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function start() {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser cannot open the camera here. Please upload a file instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 } }, audio: false });
      streamRef.current = stream;
      setOpen(true);
      setPreview(null);
      setFileName(null);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void Promise.resolve(videoRef.current.play()).catch(() => undefined);
        }
      });
    } catch {
      setError("The camera could not be opened. Allow camera access in your browser, or upload a file instead.");
    }
  }

  function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return setError("The photo could not be taken. Please try again.");
        const file = new File([blob], `passport-${Date.now()}.jpg`, { type: "image/jpeg" });
        setPreview(URL.createObjectURL(blob));
        setFileName(null);
        stop();
        setOpen(false);
        onFile(file);
      },
      "image/jpeg",
      0.92,
    );
  }

  return (
    <div className="grid gap-2 text-sm">
      {open ? (
        <div className="grid gap-2">
          <video ref={videoRef} playsInline muted className="max-h-72 w-full max-w-md rounded border border-[var(--line)] bg-black" />
          <p className="text-xs text-[var(--stone)]">Place the photo page of the passport inside the frame, with all four corners and the text readable.</p>
          <div className="flex gap-2">
            <button type="button" className="btn btn-primary text-xs" onClick={capture}>Capture photo</button>
            <button type="button" className="btn text-xs" onClick={() => { stop(); setOpen(false); }}>Cancel</button>
          </div>
        </div>
      ) : (
        <>
          {preview ? (
            <div className="grid gap-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="Photo of the passport" className="max-h-56 w-fit max-w-full rounded border border-[var(--line)]" />
              <p className="text-xs text-green-700">Photo taken and attached. Check that the text is readable; if not, retake it.</p>
            </div>
          ) : null}
          {fileName ? <p className="text-xs text-green-700">File attached: {fileName}</p> : null}
          <button type="button" className="btn btn-primary w-fit text-sm" disabled={busy} onClick={() => void start()}>
            {preview ? "Retake photo" : "Take photo of passport"}
          </button>
          <p className="text-xs text-[var(--stone)]">
            No camera?{" "}
            <button type="button" className="underline" disabled={busy} onClick={() => fileRef.current?.click()}>Or upload a file instead</button>
            {" "}(PDF, PNG or JPG)
          </p>
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf,image/png,image/jpeg"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setPreview(null);
              setFileName(f.name);
              onFile(f);
              e.target.value = "";
            }}
          />
        </>
      )}
      {error ? <p role="alert" className="text-xs text-red-700">{error}</p> : null}
    </div>
  );
}
