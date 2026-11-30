"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { AlertCircle, AlertTriangle, Calendar, Check, X } from "lucide-react";
import { api, type Id } from "../lib/convex";
import { extractErrorMessage } from "../lib/constants";
import { AutomationBadge, LoanStatusBadge } from "./StatusBadges";

export function IncomingRequestsTab() {
  const requests = useQuery(api.loans.listIncomingRequests, {});
  const approveRequest = useMutation(api.loans.approveRequest);
  const declineRequest = useMutation(api.loans.declineRequest);
  const markReturned = useMutation(api.loans.markReturned);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runAction(
    key: string,
    action: () => Promise<unknown>
  ) {
    setError(null);
    setBusyKey(key);
    try {
      await action();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <section aria-labelledby="incoming-requests-heading" className="space-y-5">
      <div>
        <h2
          id="incoming-requests-heading"
          className="text-base font-semibold text-[#1C1917]"
        >
          Incoming borrow requests
        </h2>
        <p className="text-sm text-[#57534E]">
          Approve pickup dates, decline conflicts, and mark tools returned once
          they are back.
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
          aria-label="Loading incoming requests"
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
            No incoming borrow requests yet
          </p>
          <p className="mt-1 text-sm text-[#57534E]">
            When a neighbor requests one of your tools, it will appear here.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {requests.map((loan) => {
            const approving = busyKey === `approve:${loan._id}`;
            const declining = busyKey === `decline:${loan._id}`;
            const returning = busyKey === `return:${loan._id}`;
            const isBusy = approving || declining || returning;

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
                      Overdue — expected back on{" "}
                      <span className="font-mono tabular-nums">
                        {loan.endDate}
                      </span>{" "}
                      from {loan.borrowerDisplayName}.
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
                      <span>
                        Borrower:{" "}
                        <strong className="font-medium text-[#1C1917]">
                          {loan.borrowerDisplayName}
                        </strong>
                      </span>
                    </div>

                    {loan.note && (
                      <p className="rounded-lg border border-[#E7E5E4] bg-[#FAF9F6] px-3 py-2 text-sm text-[#57534E]">
                        <span className="font-medium text-[#1C1917]">
                          Borrower note:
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

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {loan.status === "pending" && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void runAction(`approve:${loan._id}`, () =>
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
                            void runAction(`decline:${loan._id}`, () =>
                              declineRequest({ loanId: loan._id as Id<"loans"> })
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#1C1917] transition-colors hover:bg-[#FAF9F6] disabled:opacity-50"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          {declining ? "Declining..." : "Decline"}
                        </button>
                      </>
                    )}

                    {loan.status === "approved" && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void runAction(`return:${loan._id}`, () =>
                            markReturned({ loanId: loan._id as Id<"loans"> })
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] px-3.5 py-2 text-xs font-semibold text-[#15803D] transition-colors hover:bg-[#D1FAE5] disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        {returning ? "Updating..." : "Mark Returned"}
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
