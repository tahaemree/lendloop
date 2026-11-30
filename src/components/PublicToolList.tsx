import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import { type ToolCategory } from "../lib/constants";
import { CategoryBadge } from "./StatusBadges";

export interface PublicToolItem {
  _id: string;
  name: string;
  category: ToolCategory | string;
}

export interface PublicToolListProps {
  tools: PublicToolItem[] | undefined;
  isLoading?: boolean;
  signInAction?: ReactNode;
}

export function PublicToolList({
  tools,
  isLoading = false,
  signInAction,
}: PublicToolListProps) {
  const showSkeleton = isLoading || tools === undefined;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
      <section className="max-w-2xl">
        <h1 className="text-3xl font-bold tracking-tight text-[#1C1917] sm:text-4xl">
          Borrow what you need. Lend what you don’t.
        </h1>
        <p className="mt-3 text-base leading-7 text-[#57534E]">
          A neighborhood lending library where neighbors share reliable tools
          without buying equipment that sits idle in a garage.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          {signInAction ?? (
            <button
              type="button"
              disabled={isLoading}
              className="inline-flex items-center justify-center rounded-lg bg-[#C2410C] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:opacity-60"
            >
              Sign in to lend or borrow
            </button>
          )}
          <span className="inline-flex items-center gap-1.5 text-xs text-[#57534E]">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            Neighbor names and pickup notes stay private until sign-in
          </span>
        </div>
      </section>

      <section aria-labelledby="public-board-heading" className="mt-12">
        <div className="flex flex-col gap-1 border-b border-[#E7E5E4] pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2
              id="public-board-heading"
              className="text-lg font-semibold text-[#1C1917]"
            >
              Available in the neighborhood
            </h2>
            <p className="text-sm text-[#57534E]">
              Sign in to view tool conditions, lender profiles, and open borrow
              dates.
            </p>
          </div>
          {!showSkeleton && tools.length > 0 && (
            <p className="font-mono text-xs tabular-nums text-[#57534E]">
              {tools.length} {tools.length === 1 ? "tool" : "tools"} available
            </p>
          )}
        </div>

        {showSkeleton ? (
          <div
            aria-label="Loading available tools"
            className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
          >
            {[0, 1, 2, 3, 4, 5].map((slot) => (
              <div
                key={slot}
                className="h-24 animate-pulse rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-4"
              >
                <div className="h-4 w-2/3 rounded bg-[#F5F4F0]" />
                <div className="mt-3 h-5 w-24 rounded bg-[#F5F4F0]" />
              </div>
            ))}
          </div>
        ) : tools.length === 0 ? (
          <div className="mt-6 rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-8 text-center">
            <p className="text-sm font-medium text-[#1C1917]">
              No tools are listed as available right now.
            </p>
            <p className="mt-1 text-sm text-[#57534E]">
              Sign in to list the first tool from your shed or kitchen.
            </p>
          </div>
        ) : (
          <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tools.map((tool) => (
              <li
                key={tool._id}
                className="flex flex-col justify-between gap-3 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-4"
              >
                <h3 className="text-base font-semibold text-[#1C1917]">
                  {tool.name}
                </h3>
                <div>
                  <CategoryBadge category={tool.category} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
