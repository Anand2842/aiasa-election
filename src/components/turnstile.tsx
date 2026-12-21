"use client";

import { useEffect, useRef } from "react";

type Api = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: Api;
  }
}

let loading: Promise<Api> | undefined;
const load = () =>
  (loading ??= new Promise((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile);
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.onload = () => resolve(window.turnstile!);
    script.onerror = () => {
      loading = undefined;
      reject(new Error("Turnstile failed to load"));
    };
    document.head.append(script);
  }));

if (typeof window !== "undefined") load().catch(() => {});

/** Tokens work once; change `key` to get a fresh one. */
export function Turnstile({ siteKey, onToken, onFail }: { siteKey: string; onToken: (token: string) => void; onFail: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const handlers = useRef({ onToken, onFail });
  useEffect(() => {
    handlers.current = { onToken, onFail };
  });
  useEffect(() => {
    let id: string | undefined;
    let gone = false;
    load().then(
      (api) => {
        if (gone || !box.current) return;
        id = api.render(box.current, {
          sitekey: siteKey,
          size: "flexible",
          theme: "light",
          callback: (t: string) => handlers.current.onToken(t),
          "expired-callback": () => handlers.current.onToken(""),
          "error-callback": () => handlers.current.onFail(),
        });
      },
      () => handlers.current.onFail(),
    );
    return () => {
      gone = true;
      if (id) window.turnstile?.remove(id);
    };
  }, [siteKey]);
  return <div ref={box} className="min-h-[65px]" />;
}
