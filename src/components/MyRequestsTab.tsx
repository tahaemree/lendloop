"use client";

import { useState } from "react";
import { api, type Id } from "../lib/convex";
import { useAppMutation, useAppQuery } from "../lib/convex-hooks";
import { extractErrorMessage, sortLoansByPriority } from "../lib/constants";
import { ErrorBanner } from "./ErrorBanner";
import { LoanCardShell } from "./LoanCardShell";
import { StatusBanner } from "./StatusBanner";
import { TrustedLenderBadge } from "./StatusBadges";

interface MyRequestsTabProps {
  onBrowseTools?: () => void;
}

export function MyRequestsTab({ onBrowseTools }: MyRequestsTabProps) {
  const requests = useAppQuery(api.loans.listMyRequests, {});
  const cancelRequest = useAppMutation(api.loans.cancelRequest);

  const [filterMode, setFilterMode] = useState<"active" | "all">("active");
  const [busyIds, setBusyIds] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  async function handleCancel(loanId: Id<"loans">, toolName: string) {
    setError(null);
    setStatusMessage(null);
    setBusyIds((prev) => new Set(prev).add(loanId));
    try {
      await cancelRequest({ loanId });
      setStatusMessage(`Cancelled your borrow request for "${toolName}".`);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(loanId);
        return next;
      });
    }
  }

  const visibleRequests = requests
    ? sortLoansByPriority(
        requests.filter((loan) =>
          filterMode === "active"
            ? loan.status === "pending" || loan.status === "approved"
            : true
        )
      )
    : undefined;

  return (
    <section aria-labelledby="my-requests-heading" className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2
            id="my-requests-heading"
            className="text-base font-semibold text-[#1C1917]"
          >
            Your borrow requests
          </h2>
          <p className="text-sm text-[#57534E]">
            Track approvals, due dates, and return reminders for tools you
            borrow.
          </p>
        </div>

        <div
          role="group"
          aria-label="Filter borrow requests"
          className="inline-flex self-start rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-0.5 sm:self-auto"
        >
          <button
            type="button"
            onClick={() => setFilterMode("active")}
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
            onClick={() => setFilterMode("all")}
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

      {statusMessage && (
        <StatusBanner
          message={statusMessage}
          onDismiss={() => setStatusMessage(null)}
        />
      )}

      {error && (
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
      )}

      {visibleRequests === undefined ? (
        <div aria-label="Loading your requests" className="space-y-3">
          {[0, 1, 2].map((slot) => (
            <div
              key={slot}
              className="h-32 animate-pulse rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5"
            />
          ))}
        </div>
      ) : visibleRequests.length === 0 ? (
        <div className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-10 text-center">
          <p className="text-sm font-semibold text-[#1C1917]">
            {filterMode === "active" && requests && requests.length > 0
              ? "No active borrow requests"
              : "No borrow requests yet"}
          </p>
          <p className="mt-1 text-sm text-[#57534E]">
            {filterMode === "active" && requests && requests.length > 0
              ? "Switch to All to review past returned or cancelled loans."
              : "Browse available tools to request a tool from a neighbor."}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {filterMode === "active" && requests && requests.length > 0 && (
              <button
                type="button"
                onClick={() => setFilterMode("all")}
                className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#1C1917] transition-colors hover:bg-[#FAF9F6]"
              >
                Show all requests
              </button>
            )}
            {onBrowseTools && (
              <button
                type="button"
                onClick={onBrowseTools}
                className="rounded-lg bg-[#C2410C] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#9A3412]"
              >
                Browse All Tools
              </button>
            )}
          </div>
        </div>
      ) : (
        <ul className="space-y-3">
          {visibleRequests.map((loan) => {
            const isCancelling = busyIds.has(loan._id);

            return (
              <LoanCardShell
                key={loan._id}
                toolName={loan.toolNameSnapshot}
                status={loan.status}
                isOverdue={loan.isOverdue}
                overdueMessage={`Overdue return — this loan ended on ${loan.endDate}. Please coordinate returning it to ${loan.ownerDisplayName}.`}
                startDate={loan.startDate}
                endDate={loan.endDate}
                partyLabel="Owner"
                partyName={loan.ownerDisplayName}
                partyBadge={
                  loan.ownerIsTrustedLender ? <TrustedLenderBadge /> : undefined
                }
                noteLabel="Your note"
                note={loan.note}
                lastReminderSentAt={loan.lastReminderSentAt}
                reminderCount={loan.reminderCount}
                recentAutomationEvents={loan.recentAutomationEvents}
                actions={
                  loan.status === "pending" ? (
                    <button
                      type="button"
                      onClick={() =>
                        void handleCancel(loan._id, loan.toolNameSnapshot)
                      }
                      disabled={isCancelling}
                      className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#1C1917] transition-colors hover:bg-[#FAF9F6] disabled:opacity-50"
                    >
                      {isCancelling ? "Cancelling..." : "Cancel request"}
                    </button>
                  ) : undefined
                }
              />
            );
          })}
        </ul>
      )}
    </section>
  );
}
