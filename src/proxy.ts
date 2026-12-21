import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/session-cookie";

export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const supabaseUrl = process.env.SUPABASE_URL!;
  const turnstile = "https://challenges.cloudflare.com";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${new URL(supabaseUrl).origin}`,
    `connect-src 'self' ${turnstile}`,
    `frame-src ${turnstile}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  const respond = () => {
    const headers = new Headers(request.headers);
    headers.set("Content-Security-Policy", csp);
    return NextResponse.next({ request: { headers } });
  };
  let response = respond();

  // Renew an expiring session before the page reads it. This is a local check unless a renewal
  // is due; the pages themselves verify who the visitor is.
  if (/^\/(vote|admin)/.test(request.nextUrl.pathname)) {
    const supabase = createServerClient(supabaseUrl, process.env.SUPABASE_ANON_KEY!, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = respond();
          for (const { name, value, options } of list)
            response.cookies.set(name, value, { ...options, ...SESSION_COOKIE, maxAge: value ? SESSION_COOKIE.maxAge : 0 });
        },
      },
    });
    await supabase.auth.getSession();
  }

  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|aiasa-emblem.webp|aiasa-banner.png).*)"],
};
