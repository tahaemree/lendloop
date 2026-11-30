import { Suspense } from "react";
import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { ConvexClientProvider } from "../components/ConvexClientProvider";
import { isConfiguredClerkKey, parseValidConvexUrl } from "../lib/env";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "LendLoop — Neighborhood Tool Library",
  description:
    "Borrow what you need. Lend what you don’t. A neighborhood tool-sharing library.",
};

function AppShellFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF9F6] text-sm text-[#57534E]">
      Loading LendLoop…
    </div>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  const hasClerkKey = isConfiguredClerkKey(
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
  );
  const convexUrl = parseValidConvexUrl(process.env.NEXT_PUBLIC_CONVEX_URL);

  const content = (
    <ConvexClientProvider
      convexUrl={convexUrl ?? ""}
      hasClerkKey={hasClerkKey}
    >
      {children}
    </ConvexClientProvider>
  );

  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#FAF9F6] text-[#1C1917]">
        <Suspense fallback={<AppShellFallback />}>
          {hasClerkKey ? <ClerkProvider>{content}</ClerkProvider> : content}
        </Suspense>
      </body>
    </html>
  );
}
