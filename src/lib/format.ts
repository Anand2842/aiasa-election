const zone = { timeZone: "Asia/Kolkata" } as const;

export const formatDate = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { ...zone, day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));

export const formatTime = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { ...zone, hour: "numeric", minute: "2-digit", hour12: true })
    .format(new Date(iso))
    .toUpperCase() + " IST";

export const formatDateTime = (iso: string) => `${formatDate(iso)}, ${formatTime(iso)}`;

/** Value for <input type="datetime-local">, in IST. */
export const toLocalInput = (iso: string) =>
  new Date(new Date(iso).getTime() + 5.5 * 3600_000).toISOString().slice(0, 16);

export const percent = (part: number, whole: number) => (whole ? `${((part / whole) * 100).toFixed(1)}%` : "0.0%");

export function maskEmail(email: string) {
  const [name, domain] = email.split("@");
  return `${name.slice(0, 2)}${"•".repeat(Math.max(3, name.length - 2))}@${domain}`;
}

/** Whoever has the most votes: one is a winner, several is a tie, none means no votes were cast. */
export function leaders<T extends { votes: number }>(candidates: T[]) {
  const top = Math.max(0, ...candidates.map((c) => c.votes));
  return top ? candidates.filter((c) => c.votes === top) : [];
}
