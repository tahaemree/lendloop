"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { AlertCircle, AlertTriangle, Calendar } from "lucide-react";
import { api, type Id } from "../lib/convex";
import { extractErrorMessage } from "../lib/constants";
import {
  AutomationBadge,
  LoanStatusBadge,
  TrustedLenderBadge,
} from "./StatusBadges";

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

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3.5 text-sm text-[#B91C1C]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {requests === undefined ? (
        <div
          aria-label="Loading your requests"
          className="space-y-3"
        >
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
              <li
                key={loan._id}
                className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5"
              >
                {loan.isOverdue && (
                  <div
                    role="alert"
                    className="mb-4 flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]"
                  >
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Overdue return — this loan ended on{" "}
                      <span className="font-mono tabular-nums">
                        {loan.endDate}
                      </span>
                      . Please coordinate returning it to{" "}
                      {loan.ownerDisplayName}.
                    </span>
                  </div>
                )}

                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-[#1C1917]">
                        {loan.toolNameSnapshot}
                      </h3>
                      <LoanStatusBadge
                        status={loan.status}
                        isOverdue={loan.isOverdue}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#57534E]">
                      <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[#1C1917]">
                        <Calendar
                          className="h-3.5 w-3.5 text-[#57534E]"
                          aria-hidden="true"
                        />
                        {loan.startDate} → {loan.endDate}
                      </span>

                      <span className="inline-flex items-center gap-1.5">
                        Owner:{" "}
                        <strong className="font-medium text-[#1C1917]">
                          {loan.ownerDisplayName}
                        </strong>
                        {loan.ownerIsTrustedLender && <TrustedLenderBadge />}
                      </span>
                    </div>

                    {loan.note && (
                      <p className="text-sm text-[#57534E]">
                        <span className="font-medium text-[#1C1917]">
                          Your note:
                        </span>{" "}
                        {loan.note}
                      </p>
                    )}

                    <div className="pt-1">
                      <AutomationBadge
                        lastReminderSentAt={loan.lastReminderSentAt}
                        reminderCount={loan.reminderCount}
                        recentAutomationEvents={loan.recentAutomationEvents}
                      />
                    </div>
                  </div>

                  {loan.status === "pending" && (
                    <div className="shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCancel(loan._id)}
                        disabled={isCancelling}
                        className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#1C1917] transition-colors hover:bg-[#FAF9F6] disabled:opacity-50"
                      >
                        {isCancelling ? "Cancelling..." : "Cancel request"}
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
