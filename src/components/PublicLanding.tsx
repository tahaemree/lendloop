"use client";

import { SignInButton } from "@clerk/nextjs";
import { api } from "../lib/convex";
import { useAppQuery } from "../lib/convex-hooks";
import { PublicToolList } from "./PublicToolList";

export function PublicLanding() {
  const tools = useAppQuery(api.tools.listPublicAvailable, {});

  return (
    <PublicToolList
      tools={tools}
      isLoading={tools === undefined}
      signInAction={
        <SignInButton mode="modal">
          <button
            type="button"
            className="inline-flex items-center justify-center rounded-lg bg-[#C2410C] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412]"
          >
            Sign in to lend or borrow
          </button>
        </SignInButton>
      }
    />
  );
}
