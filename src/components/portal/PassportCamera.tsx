"use client";

import { useEffect, useRef, useState } from "react";

/**
 * "Take photo with camera" for the passport copy. Opens the device camera in the page (the back camera on a phone),
 * shows a live preview and turns the captured picture into a JPG file. If the camera is blocked or missing, the normal
 * file choice stays available next to it.
 */
export function PassportCamera({ onFile, label = "Take photo with camera" }: { onFile: (file: File) => void; label?: string }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [taken, setTaken] = useState(false);

  function stop() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }

  useEffect(() => stop, []);

  async function start() {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser cannot open the camera here. Please choose a file instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 } }, audio: false });
      streamRef.current = stream;
      setOpen(true);
      setTaken(false);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => undefined);
        }
      });
    } catch {
      setError("The camera could not be opened. Allow camera access in your browser, or choose a file instead.");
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
        onFile(new File([blob], `passport-${Date.now()}.jpg`, { type: "image/jpeg" }));
        stop();
        setOpen(false);
        setTaken(true);
      },
      "image/jpeg",
      0.92,
    );
  }

  return (
    <div className="grid gap-2 text-sm">
      {!open ? (
        <button type="button" className="btn btn-secondary w-fit text-xs" onClick={() => void start()}>
          {label}
        </button>
      ) : (
        <div className="grid gap-2">
          <video ref={videoRef} playsInline muted className="max-h-72 w-full max-w-md rounded border border-[var(--line)] bg-black" />
          <p className="text-xs text-[var(--stone)]">Place the photo page of the passport inside the frame, with all four corners and the text readable.</p>
          <div className="flex gap-2">
            <button type="button" className="btn btn-primary text-xs" onClick={capture}>Capture photo</button>
            <button type="button" className="btn text-xs" onClick={() => { stop(); setOpen(false); }}>Cancel</button>
          </div>
        </div>
      )}
      {taken ? <p className="text-xs text-green-700">Photo taken and attached.</p> : null}
      {error ? <p role="alert" className="text-xs text-red-700">{error}</p> : null}
    </div>
  );
}
