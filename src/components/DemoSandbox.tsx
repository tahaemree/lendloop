"use client";

import { useContext, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { Check, RotateCcw, Wrench } from "lucide-react";
import { api } from "../lib/convex";
import { useAppQuery } from "../lib/convex-hooks";
import {
  DemoStoreContext,
  DemoStoreProvider,
  type DemoPersona,
} from "../lib/demo-store";
import { AuthenticatedWorkspace } from "./AuthenticatedWorkspace";
import { PublicToolList } from "./PublicToolList";

const PERSONA_OPTIONS: ReadonlyArray<{ id: DemoPersona; label: string }> = [
  { id: "public", label: "Public (Signed-out)" },
  { id: "maya", label: "Maya Chen · Member (Trusted Lender)" },
  { id: "samira", label: "Samira Patel · Admin" },
];

function DemoPublicView({ onSignIn }: { onSignIn: () => void }) {
  const tools = useAppQuery(api.tools.listPublicAvailable, {});

  return (
    <PublicToolList
      tools={tools}
      isLoading={tools === undefined}
      signInAction={
        <button
          type="button"
          onClick={onSignIn}
          className="inline-flex items-center justify-center rounded-lg bg-[#C2410C] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412]"
        >
          Sign in to lend or borrow
        </button>
      }
    />
  );
}

function DemoShell() {
  const demo = useContext(DemoStoreContext);
  const [resetNonce, setResetNonce] = useState(0);
  const [justReset, setJustReset] = useState(false);

  useEffect(() => {
    if (!justReset) return;
    const timer = window.setTimeout(() => {
      setJustReset(false);
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [justReset]);

  if (!demo) return null;

  function handleReset() {
    demo?.resetDemo();
    setResetNonce((prev) => prev + 1);
    setJustReset(true);
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF9F6] text-[#1C1917]">
      <div className="border-b border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-xs text-[#92400E] sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
          <p>
            <strong className="font-semibold">
              Interactive UI Demo Sandbox
            </strong>{" "}
            — running locally in memory with realistic sample neighborhood
            data. Changes stay in your browser session.
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 rounded-md border border-[#F59E0B]/40 bg-[#FFFFFF] px-2.5 py-1 text-xs font-medium text-[#92400E] transition-colors hover:bg-[#FEF3C7]"
            >
              {justReset ? (
                <>
                  <Check className="h-3 w-3" aria-hidden="true" />
                  Demo reset
                </>
              ) : (
                <>
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  Reset Demo Data
                </>
              )}
            </button>
            <Link
              href="/"
              className="font-medium underline underline-offset-4 hover:text-[#1C1917]"
            >
              Exit demo
            </Link>
          </div>
        </div>
      </div>

      <header className="sticky top-0 z-30 border-b border-[#E7E5E4] bg-[#FFFFFF]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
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
              <span className="text-xs text-[#57534E]">Demo Preview</span>
            </div>
          </Link>

          <div
            role="group"
            aria-label="Switch demo persona"
            className="flex flex-wrap items-center gap-1.5"
          >
            {PERSONA_OPTIONS.map((option) => {
              const active = demo.persona === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => demo.setPersona(option.id)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "border-[#1C1917] bg-[#1C1917] text-white"
                      : "border-[#E7E5E4] bg-[#FFFFFF] text-[#57534E] hover:bg-[#FAF9F6] hover:text-[#1C1917]"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {demo.persona === "public" ? (
          <DemoPublicView
            key={`public-${resetNonce}`}
            onSignIn={() => demo.setPersona("maya")}
          />
        ) : (
          <AuthenticatedWorkspace key={`${demo.persona}-${resetNonce}`} />
        )}
      </main>

      <footer className="border-t border-[#E7E5E4] bg-[#FFFFFF]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 text-xs text-[#57534E] sm:px-6">
          <span>LendLoop · Interactive Demo Sandbox</span>
          <Link
            href="/"
            className="font-medium text-[#1C1917] underline underline-offset-4 hover:text-[#C2410C]"
          >
            Return to app
          </Link>
        </div>
      </footer>
    </div>
  );
}

export function DemoSandbox({
  initialPersona = "maya",
}: {
  initialPersona?: DemoPersona;
}) {
  const dummyClient = useMemo(
    () =>
      new ConvexReactClient("https://demo-preview.invalid", {
        logger: false,
      }),
    []
  );

  return (
    <ConvexProvider client={dummyClient}>
      <DemoStoreProvider initialPersona={initialPersona}>
        <DemoShell />
      </DemoStoreProvider>
    </ConvexProvider>
  );
}
