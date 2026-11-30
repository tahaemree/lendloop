"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import { api, type Id } from "../lib/convex";
import { useAppMutation, useAppQuery } from "../lib/convex-hooks";
import { extractErrorMessage } from "../lib/constants";
import { ErrorBanner } from "./ErrorBanner";
import { LoanCardShell } from "./LoanCardShell";

export function IncomingRequestsTab() {
  const requests = useAppQuery(api.loans.listIncomingRequests, {});
  const approveRequest = useAppMutation(api.loans.approveRequest);
  const declineRequest = useAppMutation(api.loans.declineRequest);
  const markReturned = useAppMutation(api.loans.markReturned);

  const [filterMode, setFilterMode] = useState<"active" | "all">("active");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  async function runAction(
    key: string,
    confirmationText: string,
    action: () => Promise<unknown>
  ) {
    setError(null);
    setStatusMessage(null);
    setBusyKey(key);
    try {
      await action();
      setStatusMessage(confirmationText);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyKey(null);
    }
  }

  const visibleRequests = requests
    ? [...requests]
        .filter((loan) =>
          filterMode === "active"
            ? loan.status === "pending" || loan.status === "approved"
            : true
        )
        .sort((a, b) => {
          const priority = (item: typeof a) =>
            item.isOverdue ? 0 : item.status === "pending" ? 1 : item.status === "approved" ? 2 : 3;
          const diff = priority(a) - priority(b);
          return diff !== 0 ? diff : b.createdAt - a.createdAt;
        })
    : undefined;

  return (
    <section aria-labelledby="incoming-requests-heading" className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2
            id="incoming-requests-heading"
            className="text-base font-semibold text-[#1C1917]"
          >
            Incoming borrow requests
          </h2>
          <p className="text-sm text-[#57534E]">
            Approve pickup dates, decline conflicts, and mark tools returned
            once they are back.
          </p>
        </div>

        <div
          role="group"
          aria-label="Filter incoming requests"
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
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] px-4 py-3 text-sm text-[#15803D]"
        >
          <div className="flex items-center gap-2">
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{statusMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-xs font-semibold underline hover:no-underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && <ErrorBanner message={error} />}

      {visibleRequests === undefined ? (
        <div aria-label="Loading incoming requests" className="space-y-3">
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
              ? "No active incoming requests"
              : "No incoming borrow requests yet"}
          </p>
          <p className="mt-1 text-sm text-[#57534E]">
            {filterMode === "active" && requests && requests.length > 0
              ? "Switch to All to review past returned or declined loans."
              : "When a neighbor requests one of your tools, it will appear here."}
          </p>
          {filterMode === "active" && requests && requests.length > 0 && (
            <button
              type="button"
              onClick={() => setFilterMode("all")}
              className="mt-4 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#1C1917] transition-colors hover:bg-[#FAF9F6]"
            >
              Show all requests
            </button>
          )}
        </div>
      ) : (
        <ul className="space-y-3">
          {visibleRequests.map((loan) => {
            const approving = busyKey === `approve:${loan._id}`;
            const declining = busyKey === `decline:${loan._id}`;
            const returning = busyKey === `return:${loan._id}`;
            const isBusy = approving || declining || returning;

            return (
              <LoanCardShell
                key={loan._id}
                toolName={loan.toolNameSnapshot}
                status={loan.status}
                isOverdue={loan.isOverdue}
                overdueMessage={`Overdue — expected back on ${loan.endDate} from ${loan.borrowerDisplayName}.`}
                startDate={loan.startDate}
                endDate={loan.endDate}
                partyLabel="Borrower"
                partyName={loan.borrowerDisplayName}
                noteLabel="Borrower note"
                note={loan.note}
                lastReminderSentAt={loan.lastReminderSentAt}
                reminderCount={loan.reminderCount}
                recentAutomationEvents={loan.recentAutomationEvents}
                actions={
                  loan.status === "pending" ? (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void runAction(
                            `approve:${loan._id}`,
                            `Approved ${loan.borrowerDisplayName}'s request for "${loan.toolNameSnapshot}".`,
                            () =>
                              approveRequest({ loanId: loan._id as Id<"loans"> })
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#C2410C] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#9A3412] disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        {approving ? "Approving..." : "Approve"}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void runAction(
                            `decline:${loan._id}`,
                            `Declined ${loan.borrowerDisplayName}'s request for "${loan.toolNameSnapshot}".`,
                            () =>
                              declineRequest({ loanId: loan._id as Id<"loans"> })
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#1C1917] transition-colors hover:bg-[#FAF9F6] disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        {declining ? "Declining..." : "Decline"}
                      </button>
                    </>
                  ) : loan.status === "approved" ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void runAction(
                          `return:${loan._id}`,
                          `Marked "${loan.toolNameSnapshot}" as returned.`,
                          () =>
                            markReturned({ loanId: loan._id as Id<"loans"> })
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] px-3.5 py-2 text-xs font-semibold text-[#15803D] transition-colors hover:bg-[#D1FAE5] disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      {returning ? "Updating..." : "Mark Returned"}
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
