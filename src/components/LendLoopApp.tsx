"use client";

import { Suspense } from "react";
import Link from "next/link";
import { Show, SignOutButton } from "@clerk/nextjs";
import { AuthLoading, Authenticated, Unauthenticated } from "convex/react";
import { AlertTriangle } from "lucide-react";
import { AuthenticatedWorkspace } from "./AuthenticatedWorkspace";
import { PublicLanding } from "./PublicLanding";
import { PublicToolList } from "./PublicToolList";
import { SiteHeader } from "./SiteHeader";

function WorkspaceSkeleton() {
  return (
    <div
      aria-label="Loading workspace"
      className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6"
    >
      <div className="h-8 w-64 animate-pulse rounded bg-[#E7E5E4]" />
      <div className="h-10 w-full max-w-md animate-pulse rounded bg-[#F5F4F0]" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[0, 1, 2].map((slot) => (
          <div
            key={slot}
            className="h-44 animate-pulse rounded-xl border border-[#E7E5E4] bg-[#FFFFFF]"
          />
        ))}
      </div>
    </div>
  );
}

function ConvexAuthIssueCard() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <div
        role="alert"
        className="rounded-xl border border-[#FECACA] bg-[#FFFFFF] p-6 sm:p-8"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]"
            aria-hidden="true"
          />
          <div>
            <h1 className="text-lg font-semibold text-[#1C1917]">
              Could not verify your session with Convex
            </h1>
            <p className="mt-2 text-sm leading-6 text-[#57534E]">
              You are signed in with Clerk, but Convex did not accept the
              authentication token. Verify that a Clerk JWT template named{" "}
              <code className="rounded bg-[#F5F4F0] px-1.5 py-0.5 font-mono text-xs text-[#1C1917]">
                convex
              </code>{" "}
              exists and that{" "}
              <code className="rounded bg-[#F5F4F0] px-1.5 py-0.5 font-mono text-xs text-[#1C1917]">
                CLERK_JWT_ISSUER_DOMAIN
              </code>{" "}
              is configured in your Convex deployment.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412]"
              >
                Retry connection
              </button>
              <SignOutButton>
                <button
                  type="button"
                  className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1C1917] transition-colors hover:bg-[#FAF9F6]"
                >
                  Sign out
                </button>
              </SignOutButton>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LendLoopApp() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF9F6] text-[#1C1917]">
      <SiteHeader />

      <main className="flex-1">
        <Suspense fallback={<WorkspaceSkeleton />}>
          <Show when="signed-out">
            <AuthLoading>
              <PublicToolList tools={undefined} isLoading />
            </AuthLoading>
            <Unauthenticated>
              <PublicLanding />
            </Unauthenticated>
          </Show>

          <Show when="signed-in">
            <AuthLoading>
              <WorkspaceSkeleton />
            </AuthLoading>
            <Unauthenticated>
              <ConvexAuthIssueCard />
            </Unauthenticated>
            <Authenticated>
              <AuthenticatedWorkspace />
            </Authenticated>
          </Show>
        </Suspense>
      </main>

      <footer className="border-t border-[#E7E5E4] bg-[#FFFFFF]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-[#57534E] sm:px-6">
          <span>LendLoop · Neighborhood Tool Library</span>
          <Suspense fallback={null}>
            <Show when="signed-out">
              <Link
                href="/demo"
                className="font-medium text-[#1C1917] underline underline-offset-4 hover:text-[#C2410C]"
              >
                Explore Interactive UI Demo →
              </Link>
            </Show>
          </Suspense>
        </div>
      </footer>
    </div>
  );
}
