import { Suspense } from "react";
import Link from "next/link";
import { SignUp } from "@clerk/nextjs";
import { Wrench } from "lucide-react";
import { isConfiguredClerkKey } from "../../../lib/env";

export default function SignUpPage() {
  const hasClerkKey = isConfiguredClerkKey(
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
  );

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF9F6] px-4 py-12 text-[#1C1917]">
      <Link
        href="/"
        className="mb-6 flex items-center gap-2 rounded-md text-lg font-bold tracking-tight text-[#1C1917] hover:opacity-85"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E7E5E4] bg-[#FFFFFF] text-[#C2410C]">
          <Wrench className="h-4 w-4" aria-hidden="true" />
        </span>
        <span>LendLoop</span>
      </Link>

      <Suspense
        fallback={
          <div className="h-96 w-full max-w-md animate-pulse rounded-xl border border-[#E7E5E4] bg-[#FFFFFF]" />
        }
      >
        {hasClerkKey ? (
          <SignUp />
        ) : (
          <div className="w-full max-w-md rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-6 text-center text-sm text-[#57534E]">
            Configure <code className="font-mono text-[#1C1917]">NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> to enable sign-up.
          </div>
        )}
      </Suspense>
    </div>
  );
}
