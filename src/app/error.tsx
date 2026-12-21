"use client";

import Link from "next/link";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-3xl font-bold">Something went wrong</h1>
      <p className="mt-4 mb-6">Votes you have already cast are safe. Check your connection and try again.</p>
      <div className="flex flex-wrap gap-3">
        <button className="btn-primary" onClick={() => { reset(); window.location.reload(); }}>Try again</button>
        <Link className="btn-quiet" href="/vote">Go to my ballot</Link>
      </div>
    </main>
  );
}
