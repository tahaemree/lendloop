"use client";

import { useState } from "react";
import { Search, X } from "lucide-react";
import { api } from "../lib/convex";
import { useAppQuery } from "../lib/convex-hooks";
import { TOOL_CATEGORIES, type ToolCategory } from "../lib/constants";
import { BorrowModal, type BorrowModalTool } from "./BorrowModal";
import { StatusBanner } from "./StatusBanner";
import {
  AvailabilityBadge,
  CategoryBadge,
  ConditionBadge,
  TrustedLenderBadge,
} from "./StatusBadges";

interface BrowseToolsTabProps {
  onManageListings?: () => void;
}

export function BrowseToolsTab({ onManageListings }: BrowseToolsTabProps) {
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<
    ToolCategory | "all"
  >("all");
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [borrowingTool, setBorrowingTool] = useState<BorrowModalTool | null>(
    null
  );
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const tools = useAppQuery(api.tools.listBrowse, {
    category: selectedCategory === "all" ? undefined : selectedCategory,
    onlyAvailable: onlyAvailable ? true : undefined,
    search: search.trim() ? search.trim() : undefined,
  });

  const hasActiveFilters =
    search.trim().length > 0 || selectedCategory !== "all" || onlyAvailable;

  function clearFilters() {
    setSearch("");
    setSelectedCategory("all");
    setOnlyAvailable(false);
  }

  return (
    <section aria-labelledby="browse-tools-heading" className="space-y-6">
      <div className="flex flex-col gap-4 rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#78716C]"
              aria-hidden="true"
            />
            <label htmlFor="tool-search" className="sr-only">
              Search tools by name or description
            </label>
            <input
              id="tool-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search drills, ladders, camp stoves..."
              className="w-full rounded-lg border border-[#E7E5E4] bg-[#FAF9F6] py-2 pr-9 pl-9 text-sm text-[#1C1917] placeholder:text-[#78716C]"
            />
            {search.length > 0 && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch("")}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[#78716C] transition-colors hover:bg-[#E7E5E4]/60 hover:text-[#1C1917]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2.5 self-start rounded-lg border border-[#E7E5E4] bg-[#FAF9F6] px-3 py-2 text-sm font-medium text-[#1C1917] sm:self-auto">
            <input
              type="checkbox"
              checked={onlyAvailable}
              onChange={(event) => setOnlyAvailable(event.target.checked)}
              className="h-4 w-4 accent-[#C2410C]"
            />
            <span>Available now</span>
          </label>
        </div>

        <div
          role="group"
          aria-label="Filter by category"
          className="flex flex-wrap gap-2"
        >
          <button
            type="button"
            onClick={() => setSelectedCategory("all")}
            aria-pressed={selectedCategory === "all"}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              selectedCategory === "all"
                ? "border-[#1C1917] bg-[#1C1917] text-white"
                : "border-[#E7E5E4] bg-[#FFFFFF] text-[#57534E] hover:bg-[#FAF9F6] hover:text-[#1C1917]"
            }`}
          >
            All Categories
          </button>
          {TOOL_CATEGORIES.map((category) => {
            const active = selectedCategory === category.value;
            return (
              <button
                key={category.value}
                type="button"
                onClick={() => setSelectedCategory(category.value)}
                aria-pressed={active}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-[#1C1917] bg-[#1C1917] text-white"
                    : "border-[#E7E5E4] bg-[#FFFFFF] text-[#57534E] hover:bg-[#FAF9F6] hover:text-[#1C1917]"
                }`}
              >
                {category.label}
              </button>
            );
          })}
        </div>
      </div>

      {successMessage && (
        <StatusBanner
          message={successMessage}
          onDismiss={() => setSuccessMessage(null)}
        />
      )}

      <div className="flex items-baseline justify-between">
        <h2
          id="browse-tools-heading"
          className="text-base font-semibold text-[#1C1917]"
        >
          Neighborhood tools
        </h2>
        {tools && (
          <p className="font-mono text-xs tabular-nums text-[#57534E]">
            {tools.length} {tools.length === 1 ? "listing" : "listings"}
          </p>
        )}
      </div>

      {tools === undefined ? (
        <div
          aria-label="Loading tools"
          className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
        >
          {[0, 1, 2, 3, 4, 5].map((slot) => (
            <div
              key={slot}
              className="h-56 animate-pulse rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5"
            >
              <div className="h-5 w-2/3 rounded bg-[#F5F4F0]" />
              <div className="mt-3 flex gap-2">
                <div className="h-5 w-20 rounded bg-[#F5F4F0]" />
                <div className="h-5 w-16 rounded bg-[#F5F4F0]" />
              </div>
              <div className="mt-4 h-12 w-full rounded bg-[#F5F4F0]" />
            </div>
          ))}
        </div>
      ) : tools.length === 0 ? (
        <div className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-10 text-center">
          <p className="text-sm font-semibold text-[#1C1917]">
            No matching tools found
          </p>
          <p className="mt-1 text-sm text-[#57534E]">
            {hasActiveFilters
              ? "Try clearing your search or switching category filters."
              : "No neighborhood tools have been listed yet."}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#1C1917] transition-colors hover:bg-[#FAF9F6]"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => (
            <li
              key={tool._id}
              className="flex flex-col justify-between rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-semibold text-[#1C1917]">
                    {tool.name}
                  </h3>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <CategoryBadge category={tool.category} />
                  <ConditionBadge condition={tool.condition} />
                  <AvailabilityBadge
                    isAvailableToday={tool.isAvailableToday}
                  />
                </div>

                <p className="mt-3 line-clamp-3 text-sm leading-6 text-[#57534E]">
                  {tool.description}
                </p>
              </div>

              <div className="mt-5 border-t border-[#E7E5E4] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#57534E]">
                    <span>Owner:</span>
                    <span className="font-medium text-[#1C1917]">
                      {tool.owner.displayName}
                    </span>
                    {tool.owner.isTrustedLender && <TrustedLenderBadge />}
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
                  {tool.activeApprovedRanges.length > 0 ? (
                    <div className="min-w-0 font-mono text-[11px] leading-4 tabular-nums text-[#57534E]">
                      <span>Booked </span>
                      <span className="whitespace-nowrap">
                        {tool.activeApprovedRanges[0].startDate} →{" "}
                        {tool.activeApprovedRanges[0].endDate}
                      </span>
                      {tool.activeApprovedRanges.length > 1 && (
                        <span className="whitespace-nowrap">
                          {" "}
                          (+{tool.activeApprovedRanges.length - 1} more)
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs text-[#57534E]">
                      Open calendar
                    </span>
                  )}

                  {tool.isOwnTool ? (
                    <button
                      type="button"
                      onClick={() => onManageListings?.()}
                      className="shrink-0 whitespace-nowrap rounded-lg border border-[#E7E5E4] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#1C1917] transition-colors hover:bg-[#F5F4F0]"
                    >
                      Manage listing
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setBorrowingTool(tool)}
                      className="shrink-0 whitespace-nowrap rounded-lg bg-[#C2410C] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#9A3412]"
                    >
                      Request to Borrow
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {borrowingTool && (
        <BorrowModal
          tool={borrowingTool}
          onClose={() => setBorrowingTool(null)}
          onSuccess={() => {
            const toolName = borrowingTool.name;
            setBorrowingTool(null);
            setSuccessMessage(
              `Borrow request sent for "${toolName}". Check My Requests for status updates.`
            );
          }}
        />
      )}
    </section>
  );
}
