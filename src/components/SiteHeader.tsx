"use client";

import { Suspense } from "react";
import Link from "next/link";
import { Show, SignInButton, SignUpButton, UserButton } from "@clerk/nextjs";
import { Wrench } from "lucide-react";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E7E5E4] bg-[#FFFFFF]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-md transition-opacity hover:opacity-85"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E7E5E4] bg-[#FAF9F6] text-[#C2410C]">
            <Wrench className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-bold tracking-tight text-[#1C1917]">
              LendLoop
            </span>
            <span className="hidden text-xs text-[#57534E] sm:inline">
              Neighborhood Tool Library
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-3">
          <Suspense
            fallback={
              <div className="h-9 w-36 animate-pulse rounded-lg bg-[#F5F4F0]" />
            }
          >
            <Show when="signed-out">
              <div className="flex items-center gap-2">
                <SignUpButton mode="modal">
                  <button
                    type="button"
                    className="hidden rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 text-sm font-medium text-[#1C1917] transition-colors hover:bg-[#FAF9F6] sm:inline-flex"
                  >
                    Create account
                  </button>
                </SignUpButton>
                <SignInButton mode="modal">
                  <button
                    type="button"
                    className="inline-flex items-center justify-center rounded-lg bg-[#C2410C] px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412]"
                  >
                    Sign in to lend or borrow
                  </button>
                </SignInButton>
              </div>
            </Show>

            <Show when="signed-in">
              <UserButton
                appearance={{
                  elements: {
                    avatarBox: "h-8 w-8",
                  },
                }}
              />
            </Show>
          </Suspense>
        </div>
      </div>
    </header>
  );
}
