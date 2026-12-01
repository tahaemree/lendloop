interface LoanFilterBarProps {
  headingId: string;
  title: string;
  description: string;
  filterLabel: string;
  filterMode: "active" | "all";
  onFilterChange: (mode: "active" | "all") => void;
  shownCount?: number;
  totalCount?: number;
}

export function LoanFilterBar({
  headingId,
  title,
  description,
  filterLabel,
  filterMode,
  onFilterChange,
  shownCount,
  totalCount,
}: LoanFilterBarProps) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <div className="flex items-baseline gap-2">
          <h2
            id={headingId}
            className="text-base font-semibold text-[#1C1917]"
          >
            {title}
          </h2>
          {shownCount !== undefined && totalCount !== undefined && (
            <span className="font-mono text-xs tabular-nums text-[#57534E]">
              ({shownCount} of {totalCount})
            </span>
          )}
        </div>
        <p className="text-sm text-[#57534E]">{description}</p>
      </div>

      <div
        role="group"
        aria-label={filterLabel}
        className="inline-flex self-start rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-0.5 sm:self-auto"
      >
        <button
          type="button"
          onClick={() => onFilterChange("active")}
          aria-pressed={filterMode === "active"}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            filterMode === "active"
              ? "bg-[#1C1917] text-white"
              : "text-[#57534E] hover:text-[#1C1917]"
          }`}
        >
          Active
        </button>
        <button
          type="button"
          onClick={() => onFilterChange("all")}
          aria-pressed={filterMode === "all"}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            filterMode === "all"
              ? "bg-[#1C1917] text-white"
              : "text-[#57534E] hover:text-[#1C1917]"
          }`}
        >
          All
        </button>
      </div>
    </div>
  );
}
