import Link from "next/link";
import type { Election, Phase } from "@/lib/election";

export function Wordmark({ href = "/", sub }: { href?: string; sub?: string }) {
  return (
    <Link href={href} className="flex min-h-11 min-w-0 items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/aiasa-emblem.webp" alt="" width={56} height={57} className="h-12 w-auto shrink-0 sm:h-14" />
      <span className="min-w-0 leading-tight">
        <span lang="hi" className="hidden text-sm font-semibold text-brand sm:block">अखिल भारतीय कृषि छात्र संघ</span>
        <span className="block font-bold text-brand sm:hidden">AIASA</span>
        <span className="hidden text-lg font-bold text-brand sm:block">All India Agricultural Students Association</span>
        <span className="block text-sm text-muted">{sub ?? "Election portal"}</span>
      </span>
    </Link>
  );
}

export function SiteShell({ children, action, election }: { children: React.ReactNode; action?: React.ReactNode; election?: Election }) {
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:bg-white focus:p-3">
        Skip to content
      </a>
      <header className="border-b-3 border-gold">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
          <Wordmark />
          {action}
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        {children}
      </main>
      <footer className="border-t border-line">
        <div className="mx-auto max-w-5xl px-4 py-6 text-sm text-muted sm:px-6">
          {election?.support_email ? (
            <>
              Trouble voting? Write to{" "}
              <a className="link" href={`mailto:${election.support_email}`}>
                {election.support_email}
              </a>
            </>
          ) : (
            "Official voting portal for registered AIASA members."
          )}
        </div>
      </footer>
    </>
  );
}

const phaseText: Record<Phase, string> = {
  draft: "Being prepared",
  upcoming: "Not open yet",
  live: "Voting is open",
  paused: "Voting is paused",
  closed: "Voting has closed",
};

export function PhaseBadge({ phase }: { phase: Phase }) {
  const tone =
    phase === "live" ? "bg-leaf text-white" : phase === "paused" ? "bg-marigold-wash text-marigold" : "bg-wash text-ink";
  return <span className={`inline-block rounded px-2.5 py-1 text-sm font-semibold ${tone}`}>{phaseText[phase]}</span>;
}

export function Tick({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden="true">
      <path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Shown the instant someone taps a link, while the page is fetched. */
export function LoadingPage() {
  return (
    <SiteShell>
      <div className="mx-auto max-w-2xl" role="status" aria-label="Loading">
        <div className="skeleton h-7 w-32" />
        <div className="skeleton mt-4 h-9 w-2/3" />
        {[0, 1, 2].map((i) => <div key={i} className="skeleton mt-6 h-20" />)}
      </div>
    </SiteShell>
  );
}
