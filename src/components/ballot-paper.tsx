"use client";

import { unstable_rethrow } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { castVote } from "@/app/actions/vote";
import { Tick } from "./site";

type Candidate = { id: string; name: string; institution: string | null; photo: string };

/* eslint-disable @next/next/no-img-element */
export function BallotPaper({ category, candidates }: { category: { id: string; name: string }; candidates: Candidate[] }) {
  const [choice, setChoice] = useState<Candidate>();
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const dialog = useRef<HTMLDialogElement>(null);

  const submit = () =>
    start(async () => {
      let message: string;
      try {
        const result = await castVote(category.id, choice!.id);
        if (!result) return;
        message = result.error;
      } catch (e) {
        unstable_rethrow(e); // lets the redirect after a recorded vote through
        message = "The connection dropped, so we can't tell yet if your vote was recorded. Go back to your ballot: it shows Voted if it was. If not, vote again. It can never count twice.";
      }
      setError(message);
      dialog.current?.close();
    });

  return (
    <>
      <div role="alert">{error && <p className="notice-error mt-6">{error}</p>}</div>
      <fieldset className="mt-6">
        <legend className="sr-only">Candidates for {category.name}</legend>
        <div className="divide-y divide-line overflow-hidden rounded-lg border border-control">
          {candidates.map((c, i) => (
            <div key={c.id} className="flex items-stretch has-checked:bg-wash">
              <label className="flex flex-1 cursor-pointer items-center gap-3 p-3 has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-brand sm:gap-4 sm:p-4">
                <span className="w-5 text-center font-semibold text-muted tabular-nums">{i + 1}</span>
                <img src={c.photo} alt="" className="size-16 rounded-md bg-wash object-cover sm:size-20" />
                <span className="min-w-0 flex-1">
                  <strong className="block text-lg leading-snug">{c.name}</strong>
                  {c.institution && <span className="block text-sm text-muted sm:text-base">{c.institution}</span>}
                </span>
                <input type="radio" name="candidate" className="peer sr-only" checked={choice?.id === c.id} onChange={() => setChoice(c)} />
                <span className="grid size-11 shrink-0 place-items-center rounded-full border-2 border-control text-transparent peer-checked:border-brand peer-checked:bg-brand peer-checked:text-white">
                  <Tick className="size-7" />
                </span>
              </label>
            </div>
          ))}
        </div>
      </fieldset>
      <p className="mt-4 text-muted">
        Want to compare first?{" "}
        <a href="/#candidates" target="_blank" className="link">Read the candidates&apos; proposals</a>
      </p>
      <div className="sticky bottom-0 mt-6 border-t border-line bg-white py-4">
        <button className="btn-primary w-full text-lg" disabled={!choice} onClick={() => { setError(""); dialog.current?.showModal(); }}>
          {choice ? "Review my vote" : "Select a candidate"}
        </button>
      </div>

      <dialog ref={dialog} aria-labelledby="confirm-title" className="w-[calc(100%-2rem)] max-w-md rounded-lg p-6">
        <h2 id="confirm-title" className="text-xl font-bold">Confirm your vote for {category.name}</h2>
        {choice && (
          <div className="mt-5 flex items-center gap-4 rounded-md bg-wash p-4">
            <img src={choice.photo} alt="" className="size-20 rounded-md object-cover" />
            <div>
              <strong className="block text-xl">{choice.name}</strong>
              {choice.institution && <span className="text-muted">{choice.institution}</span>}
            </div>
          </div>
        )}
        <p className="mt-5">This is final. You can&apos;t change your vote after submitting it.</p>
        <div className="mt-6 flex flex-col gap-3">
          <button className="btn-primary text-lg" disabled={pending} onClick={submit}>{pending ? "Submitting…" : "Submit my vote"}</button>
          <button className="btn-quiet" disabled={pending} onClick={() => dialog.current?.close()}>Go back</button>
        </div>
      </dialog>
    </>
  );
}
