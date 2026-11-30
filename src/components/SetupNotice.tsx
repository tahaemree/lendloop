import Link from "next/link";
import { AlertTriangle, Wrench } from "lucide-react";

interface SetupNoticeProps {
  missingClerk?: boolean;
  missingConvex?: boolean;
}

export function SetupNotice({
  missingClerk = false,
  missingConvex = false,
}: SetupNoticeProps) {
  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1C1917]">
      <header className="border-b border-[#E7E5E4] bg-[#FFFFFF]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E7E5E4] bg-[#FAF9F6] text-[#C2410C]">
              <Wrench className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-lg font-bold tracking-tight text-[#1C1917]">
              LendLoop
            </span>
          </div>
          <span className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1 text-xs font-medium text-[#B45309]">
            Local setup required
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-6 sm:p-8">
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-[#B45309]"
              aria-hidden="true"
            />
            <div>
              <h1 className="text-xl font-semibold text-[#1C1917]">
                Connect Clerk and Convex to run LendLoop
              </h1>
              <p className="mt-2 text-sm leading-6 text-[#57534E]">
                The application shell is running, but required environment
                variables are not configured yet. Add the missing keys to{" "}
                <code className="rounded bg-[#F5F4F0] px-1.5 py-0.5 font-mono text-xs text-[#1C1917]">
                  .env.local
                </code>{" "}
                and restart the dev server.
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Link
                  href="/demo"
                  className="inline-flex items-center justify-center rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412]"
                >
                  Explore Interactive UI Demo →
                </Link>
                <span className="text-xs text-[#57534E]">
                  No account or API keys needed
                </span>
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-3 border-t border-[#E7E5E4] pt-6 text-sm">
            {missingClerk && (
              <div className="rounded-lg border border-[#E7E5E4] bg-[#FAF9F6] p-4">
                <p className="font-medium text-[#1C1917]">
                  Clerk authentication keys missing
                </p>
                <pre className="mt-2 overflow-x-auto font-mono text-xs leading-5 text-[#57534E]">
                  {`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...\nCLERK_SECRET_KEY=sk_test_...`}
                </pre>
              </div>
            )}

            {missingConvex && (
              <div className="rounded-lg border border-[#E7E5E4] bg-[#FAF9F6] p-4">
                <p className="font-medium text-[#1C1917]">
                  Convex deployment URL missing
                </p>
                <pre className="mt-2 overflow-x-auto font-mono text-xs leading-5 text-[#57534E]">
                  {`NEXT_PUBLIC_CONVEX_URL=https://your-deployment.convex.cloud`}
                </pre>
                <p className="mt-2 text-xs text-[#57534E]">
                  Also set{" "}
                  <code className="font-mono text-[#1C1917]">
                    CLERK_JWT_ISSUER_DOMAIN
                  </code>{" "}
                  in your Convex environment variables via{" "}
                  <code className="font-mono text-[#1C1917]">
                    npx convex env set
                  </code>
                  .
                </p>
              </div>
            )}

            <div className="rounded-lg border border-[#E7E5E4] bg-[#FAF9F6] p-4">
              <p className="font-medium text-[#1C1917]">
                Reviewing locally without live keys?
              </p>
              <p className="mt-1 text-xs text-[#57534E]">
                You can run the full Convex + frontend test suite right now with{" "}
                <code className="rounded bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-[#1C1917]">
                  npm run test:once
                </code>{" "}
                — no Clerk or Convex keys required.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
