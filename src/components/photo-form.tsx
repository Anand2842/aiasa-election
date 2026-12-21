"use client";

import { useActionState, useState } from "react";
import { uploadPhoto } from "@/app/actions/vote";
import { PhotoInput } from "./photo-input";

export function PhotoForm() {
  const [state, action, pending] = useActionState(uploadPhoto, null);
  const [ready, setReady] = useState(false);
  return (
    <form action={action}>
      <PhotoInput name="photo" camera onReady={setReady} />
      <div role="alert">{state?.error && <p className="notice-error mt-4">{state.error}</p>}</div>
      <button className="btn-primary mt-6 w-full" disabled={!ready || pending}>{pending ? "Uploading…" : "Submit photo"}</button>
    </form>
  );
}
