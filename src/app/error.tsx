"use client";

import Link from "next/link";
import { AlertTriangle, Wrench } from "lucide-react";

export default function GlobalErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF9F6] text-[#1C1917]">
      <header className="border-b border-[#E7E5E4] bg-[#FFFFFF]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-md transition-opacity hover:opacity-85"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E7E5E4] bg-[#FAF9F6] text-[#C2410C]">
              <Wrench className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-lg font-bold tracking-tight text-[#1C1917]">
              LendLoop
            </span>
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-16 sm:px-6">
        <div
          role="alert"
          className="rounded-xl border border-[#FECACA] bg-[#FFFFFF] p-8"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]"
              aria-hidden="true"
            />
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[#1C1917]">
                Something went wrong
              </h1>
              <p className="mt-2 text-sm leading-6 text-[#57534E]">
                An unexpected error interrupted loading this view. You can try
                reloading the section or return to the neighborhood board.
              </p>
              {error.digest && (
                <p className="mt-2 font-mono text-xs tabular-nums text-[#78716C]">
                  Error reference: {error.digest}
                </p>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={reset}
                  className="inline-flex items-center justify-center rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412]"
                >
                  Try again
                </button>
                <Link
                  href="/"
                  className="inline-flex items-center justify-center rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1C1917] transition-colors hover:bg-[#FAF9F6]"
                >
                  Return home
                </Link>
                <Link
                  href="/demo"
                  className="inline-flex items-center justify-center rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1C1917] transition-colors hover:bg-[#FAF9F6]"
                >
                  Explore Interactive UI Demo
                </Link>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
