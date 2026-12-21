import type { Metadata } from "next";
import { Public_Sans } from "next/font/google";
import { connection } from "next/server";
import "./globals.css";

const publicSans = Public_Sans({ variable: "--font-public-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "AIASA Election", template: "%s · AIASA Election" },
  description: "Official voting portal for registered AIASA members.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Every page is rendered per request, so each gets its own Content-Security-Policy nonce.
  await connection();
  return (
    <html lang="en" className={`${publicSans.variable} antialiased`}>
      <body className="flex min-h-dvh flex-col">{children}</body>
    </html>
  );
}
