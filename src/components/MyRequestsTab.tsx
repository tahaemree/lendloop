"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api, type Id } from "../lib/convex";
import { extractErrorMessage } from "../lib/constants";
import { ErrorBanner } from "./ErrorBanner";
import { LoanCardShell } from "./LoanCardShell";
import { TrustedLenderBadge } from "./StatusBadges";

export function MyRequestsTab() {
  const requests = useQuery(api.loans.listMyRequests, {});
  const cancelRequest = useMutation(api.loans.cancelRequest);

  const [cancellingId, setCancellingId] = useState<Id<"loans"> | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleCancel(loanId: Id<"loans">) {
    setError(null);
    setCancellingId(loanId);
    try {
      await cancelRequest({ loanId });
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <section aria-labelledby="my-requests-heading" className="space-y-5">
      <div>
        <h2
          id="my-requests-heading"
          className="text-base font-semibold text-[#1C1917]"
        >
          Your borrow requests
        </h2>
        <p className="text-sm text-[#57534E]">
          Track approvals, due dates, and return reminders for tools you borrow.
        </p>
      </div>

      {error && <ErrorBanner message={error} />}

      {requests === undefined ? (
        <div aria-label="Loading your requests" className="space-y-3">
          {[0, 1, 2].map((slot) => (
            <div
              key={slot}
              className="h-32 animate-pulse rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5"
            />
          ))}
        </div>
      ) : requests.length === 0 ? (
        <div className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-10 text-center">
          <p className="text-sm font-semibold text-[#1C1917]">
            No borrow requests yet
          </p>
          <p className="mt-1 text-sm text-[#57534E]">
            Browse All Tools to request a tool from a neighbor.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {requests.map((loan) => {
            const isCancelling = cancellingId === loan._id;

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
                      onClick={() => void handleCancel(loan._id)}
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
