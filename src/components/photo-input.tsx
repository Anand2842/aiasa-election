"use client";

import { useEffect, useRef, useState } from "react";

async function shrink(source: ImageBitmapSource, max: number) {
  const bitmap = await createImageBitmap(source, { imageOrientation: "from-image" });
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise<File>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(new File([b], "photo.jpg", { type: "image/jpeg" })) : reject()), "image/jpeg", 0.88),
  );
}

/** File field that shrinks the picture in the browser, so uploads stay quick on mobile data. */
export function PhotoInput({ name, camera = false, required = false, onReady }: { name: string; camera?: boolean; required?: boolean; onReady?: (ready: boolean) => void }) {
  const cancelled = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [starting, setStarting] = useState(false);
  const [live, setLive] = useState(false);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, [stream]);
  useEffect(() => () => URL.revokeObjectURL(preview), [preview]);
  useEffect(() => {
    cancelled.current = false;
    return () => void (cancelled.current = true);
  }, []);

  const accept = async (source: ImageBitmapSource) => {
    setError("");
    try {
      const file = await shrink(source, 900);
      const list = new DataTransfer();
      list.items.add(file);
      input.current!.files = list.files;
      setPreview(URL.createObjectURL(file));
      onReady?.(true);
    } catch {
      input.current!.value = "";
      setPreview("");
      onReady?.(false);
      setError("That picture couldn't be opened. Please use a JPG or PNG.");
    }
  };

  const openCamera = async () => {
    setError("");
    setLive(false);
    setStarting(true);
    try {
      // A small picture starts much faster and is plenty for checking a face.
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      if (cancelled.current) media.getTracks().forEach((t) => t.stop());
      else setStream(media);
    } catch {
      setError("We couldn't open your camera. Allow camera access in your browser, or upload a photo instead.");
    }
    setStarting(false);
  };

  const capture = async () => {
    const v = video.current!;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d")!.drawImage(v, 0, 0);
    setStream(null);
    await accept(canvas);
  };

  return (
    <div>
      {stream || starting ? (
        <div>
          <div className="relative aspect-[3/4] w-full max-w-xs overflow-hidden rounded-lg bg-ink">
            <video ref={video} autoPlay playsInline muted onPlaying={() => setLive(true)} className="size-full -scale-x-100 object-cover" />
            {!live && (
              <p role="status" className="absolute inset-0 grid place-items-center p-6 text-center font-semibold text-white">
                Starting your camera… If your browser asks, choose Allow.
              </p>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className="btn-primary" disabled={!live} onClick={capture}>Take photo</button>
            {stream && <button type="button" className="btn-quiet" onClick={() => setStream(null)}>Cancel</button>}
          </div>
        </div>
      ) : (
        preview && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Your selected photo" className="mb-4 max-h-80 rounded-lg" />
        )
      )}
      <div className={stream || starting ? "hidden" : "flex flex-wrap items-center gap-3"}>
        {camera && (
          <button type="button" className="btn-quiet" onClick={openCamera}>
            {preview ? "Retake with camera" : "Use camera"}
          </button>
        )}
        <label className={camera ? "btn-quiet cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-brand" : "block w-full"}>
          {camera && "Upload a photo"}
          <input
            ref={input}
            type="file"
            name={name}
            accept="image/*"
            required={required}
            aria-label="Photo file"
            className={camera ? "sr-only" : "field"}
            onChange={(e) => e.target.files?.[0] && accept(e.target.files[0])}
          />
        </label>
      </div>
      <div role="alert">{error && <p className="notice-error mt-4">{error}</p>}</div>
    </div>
  );
}
