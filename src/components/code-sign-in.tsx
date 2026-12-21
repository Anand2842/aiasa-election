"use client";

import { useRef, useState, useTransition } from "react";
import { sendAdminCode, sendInviteCode, sendLoginCode, verifyCode } from "@/app/actions/auth";
import { Turnstile } from "./turnstile";

/** `children` is the introduction, shown until a code has been sent. */
type Props = { siteKey: string; children?: React.ReactNode } & ({ mode: "invite"; token: string } | { mode: "login" | "admin" });

export function CodeSignIn(props: Props) {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [turnstile, setTurnstile] = useState("");
  const [round, setRound] = useState(0);
  const [pending, start] = useTransition();
  const codeInput = useRef<HTMLInputElement>(null);

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    start(async () => {
      const result =
        props.mode === "invite"
          ? await sendInviteCode(props.token, turnstile)
          : await (props.mode === "admin" ? sendAdminCode : sendLoginCode)(email, turnstile);
      setTurnstile("");
      setRound((r) => r + 1);
      if ("error" in result) return setError(result.error);
      setCode("");
      setSentTo(result.sentTo);
    });
  };

  const verify = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    start(async () => {
      const result = await verifyCode(code);
      if (!result) return;
      setError(result.error);
      if (result.restart) setSentTo("");
      else codeInput.current?.select();
    });
  };

  const alert = (
    <div role="alert">{error && <p className="notice-error mb-5">{error}</p>}</div>
  );

  if (sentTo)
    return (
      <form onSubmit={verify}>
        {alert}
        <p className="mb-5">
          {props.mode === "invite" ? "We sent a code to " : "If this address is registered, a code is on its way to "}
          <strong className="break-all">{sentTo}</strong>. It works for 10 minutes.
        </p>
        <label className="label" htmlFor="code">
          Verification code
        </label>
        <input
          ref={codeInput}
          id="code"
          className="field text-2xl font-semibold tracking-[0.25em] tabular-nums"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={10}
          autoFocus
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <button className="btn-primary mt-5 w-full" disabled={pending || code.trim().length < 6}>
          {pending ? "Checking…" : "Verify"}
        </button>
        <p className="hint mt-5">
          Nothing after a minute? Check your spam folder, or{" "}
          <button type="button" className="link" onClick={() => { setSentTo(""); setError(""); }}>
            request another code
          </button>
          .
        </p>
      </form>
    );

  return (
    <form onSubmit={send}>
      {props.children}
      {alert}
      {props.mode !== "invite" && (
        <div className="mb-5">
          <label className="label" htmlFor="email">
            Registered email
          </label>
          <input id="email" type="email" autoComplete="email" required className="field" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
      )}
      <Turnstile
        key={round}
        siteKey={props.siteKey}
        onToken={setTurnstile}
        onFail={() => setError("The security check couldn't load. Check your connection, turn off any ad blocker, and reload this page.")}
      />
      <button className="btn-primary mt-4 w-full" disabled={pending || !turnstile}>
        {pending ? "Sending your code…" : turnstile ? "Email me a code" : "Complete the check above"}
      </button>
    </form>
  );
}
