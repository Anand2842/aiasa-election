"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  ["/admin", "Overview"],
  ["/admin/voters", "Voters"],
  ["/admin/candidates", "Candidates"],
  ["/admin/election", "Election"],
  ["/admin/results", "Results"],
  ["/admin/activity", "Activity"],
];

export function AdminNav() {
  const path = usePathname();
  return (
    <nav aria-label="Admin" className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2 sm:px-4">
      {links.map(([href, label]) => {
        const current = href === "/admin" ? path === href : path.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={current ? "page" : undefined}
            className={`min-h-11 border-b-3 px-2.5 py-2.5 font-semibold ${current ? "border-brand text-brand" : "border-transparent text-muted hover:text-ink"}`}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
