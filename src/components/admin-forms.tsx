"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { importVoters, sendInvitations, type Result } from "@/app/actions/admin";

type Action = (prev: Result, form: FormData) => Promise<Result>;

export function Message({ state }: { state: Result }) {
  return (
    <div role="status">
      {state?.error && <p className="notice-error my-4">{state.error}</p>}
      {state?.ok && <p className="notice my-4">{state.ok}</p>}
    </div>
  );
}

/** A form that shows its action's outcome and keeps what was typed when saving fails. */
export function ActionForm({ action, submit, children, disabled, className }: { action: Action; submit: string; children?: React.ReactNode; disabled?: boolean; className?: string }) {
  const [state, setState] = useState<Result>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        start(async () => setState((await action(null, form)) ?? null));
      }}
    >
      {children}
      <Message state={state} />
      <button className="btn-primary mt-2" disabled={pending || disabled}>{pending ? "Saving…" : submit}</button>
    </form>
  );
}

/** Asks before acting. With `phrase`, the administrator must type it. */
export function ConfirmButton({ action, fields = {}, label, title, body, phrase, danger, small, disabled }: {
  action: Action; fields?: Record<string, string>; label: string; title: string; body: string; phrase?: string; danger?: boolean; small?: boolean; disabled?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  const [state, setState] = useState<Result>(null);
  const [pending, start] = useTransition();
  const run = () =>
    start(async () => {
      const form = new FormData();
      Object.entries(fields).forEach(([k, v]) => form.set(k, v));
      const result = (await action(null, form)) ?? null;
      setState(result);
      if (!result?.error) dialog.current?.close();
    });
  return (
    <>
      <button type="button" disabled={disabled} className={`${danger ? "btn-danger" : "btn-quiet"} ${small ? "btn-sm" : ""}`} onClick={() => { setState(null); setTyped(""); dialog.current?.showModal(); }}>
        {label}
      </button>
      <dialog ref={dialog} aria-label={title} className="w-[calc(100%-2rem)] max-w-md rounded-lg p-6 text-left text-base">
        <h2 className="text-xl font-bold">{title}</h2>
        <p className="mt-3">{body}</p>
        {phrase && (
          <label className="label mt-4">
            Type {phrase} to confirm
            <input className="field font-normal" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          </label>
        )}
        <Message state={state} />
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" className={danger ? "btn-danger" : "btn-primary"} disabled={pending || (!!phrase && typed.trim() !== phrase)} onClick={run}>
            {pending ? "Working…" : label}
          </button>
          <button type="button" className="btn-quiet" disabled={pending} onClick={() => dialog.current?.close()}>Cancel</button>
        </div>
      </dialog>
    </>
  );
}

/** One click, no confirmation. */
export function QuickAction({ action, fields, label }: { action: Action; fields: Record<string, string>; label: string }) {
  const [state, run, pending] = useActionState(action, null);
  return (
    <form action={run} className="inline-block">
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <button className="btn-quiet btn-sm" disabled={pending}>{pending ? "Working…" : label}</button>
      {state?.error && <p role="alert" className="mt-2 text-sm text-danger">{state.error}</p>}
    </form>
  );
}

export function InviteButton({ voterId, waiting }: { voterId?: string; waiting?: number }) {
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const run = () => {
    if (!voterId && !window.confirm(`Email invitations to ${waiting} members now?`)) return;
    start(async () => {
      setError("");
      let total = 0;
      for (;;) {
        let r: Awaited<ReturnType<typeof sendInvitations>>;
        try {
          r = await sendInvitations(voterId);
        } catch {
          return setError(`${total} sent, then the connection failed. Press the button again to continue with the rest.`);
        }
        if ("error" in r) return setError(total ? `${total} sent, then stopped. ${r.error}` : r.error);
        total += r.sent;
        setStatus(voterId ? "Invitation sent." : `${total} sent${r.remaining ? `, ${r.remaining} to go…` : "."}`);
        if (voterId || !r.remaining || !r.sent) return;
      }
    });
  };
  return (
    <div>
      <button type="button" className="btn-quiet" disabled={pending || (!voterId && !waiting)} onClick={run}>
        {pending ? "Sending…" : voterId ? "Send new invitation" : waiting ? `Send ${waiting} invitations` : "Everyone is invited"}
      </button>
      <span role="status" className="ml-3 text-sm text-muted">{status}</span>
      {error && <p role="alert" className="notice-error mt-3">{error}</p>}
    </div>
  );
}

export function ImportForm() {
  const [state, setState] = useState<Awaited<ReturnType<typeof importVoters>>>(null);
  const [file, setFile] = useState<File>();
  const [pending, start] = useTransition();
  const submit = (confirm: boolean) =>
    start(async () => {
      const form = new FormData();
      form.set("file", file!);
      if (confirm) form.set("confirm", "yes");
      setState(await importVoters(null, form));
    });
  return (
    <div>
      <label className="label">
        Membership file (.csv or .xlsx)
        <input type="file" accept=".csv,.xlsx" className="field font-normal" onChange={(e) => { setFile(e.target.files?.[0]); setState(null); }} />
      </label>
      <button type="button" className="btn-primary mt-4" disabled={!file || pending} onClick={() => submit(false)}>
        {pending ? "Checking…" : "Check file"}
      </button>
      <div role="status" className="mt-6">
        {state && "error" in state && <p className="notice-error">{state.error}</p>}
        {state && "added" in state && (
          <p className="notice">
            {state.added} members added.{state.skipped > 0 && ` ${state.skipped} skipped because their email already belongs to another member.`}
          </p>
        )}
        {state && "ready" in state && (
          <>
            <p className="text-lg">
              <strong>{state.ready}</strong> new members ready to add. <strong>{state.existing}</strong> already registered and left unchanged.{" "}
              <strong>{state.issues.length}</strong> rows rejected.
            </p>
            {state.sample.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="table">
                  <caption className="pb-2 text-left text-sm text-muted">First {state.sample.length} new members</caption>
                  <thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Institution</th></tr></thead>
                  <tbody>{state.sample.map((r) => <tr key={r.membership_id}><td>{r.membership_id}</td><td>{r.full_name}</td><td>{r.email}</td><td>{r.institution}</td></tr>)}</tbody>
                </table>
              </div>
            )}
            {state.issues.length > 0 && (
              <div className="mt-6 max-h-96 overflow-auto">
                <table className="table">
                  <caption className="pb-2 text-left text-sm text-muted">Rejected rows</caption>
                  <thead><tr><th>Row</th><th>ID</th><th>Problem</th></tr></thead>
                  <tbody>{state.issues.map((i) => <tr key={i.row}><td>{i.row}</td><td>{i.id}</td><td>{i.problem}</td></tr>)}</tbody>
                </table>
              </div>
            )}
            <button type="button" className="btn-primary mt-6" disabled={!state.ready || pending} onClick={() => submit(true)}>
              {pending ? "Adding…" : `Add ${state.ready} members`}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
