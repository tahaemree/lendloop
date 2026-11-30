"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { AlertCircle, ShieldCheck, Trash2 } from "lucide-react";
import { api, type Id } from "../lib/convex";
import { extractErrorMessage, formatTimestamp } from "../lib/constants";
import {
  CategoryBadge,
  ConditionBadge,
  LoanStatusBadge,
  TrustedLenderBadge,
} from "./StatusBadges";

function TableSkeleton({ label }: { label: string }) {
  return (
    <div aria-label={label} className="divide-y divide-[#E7E5E4]">
      {[0, 1, 2].map((row) => (
        <div
          key={row}
          className="flex items-center justify-between gap-4 px-5 py-3.5"
        >
          <div className="h-4 w-1/3 animate-pulse rounded bg-[#F5F4F0]" />
          <div className="h-4 w-1/4 animate-pulse rounded bg-[#F5F4F0]" />
          <div className="h-6 w-20 animate-pulse rounded bg-[#F5F4F0]" />
        </div>
      ))}
    </div>
  );
}

function DeliveryStatusBadge({ status }: { status: string }) {
  const style =
    status === "sent"
      ? "border-[#BBF7D0] bg-[#ECFDF5] text-[#15803D]"
      : status === "failed"
        ? "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
        : status === "pending"
          ? "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]"
          : "border-[#E7E5E4] bg-[#F5F4F0] text-[#57534E]";

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-xs font-medium ${style}`}
    >
      {status}
    </span>
  );
}

export function AdminPanelTab() {
  const users = useQuery(api.admin.listUsers, {});
  const allTools = useQuery(api.tools.listBrowse, {});
  const allLoans = useQuery(api.admin.listAllLoans, {});
  const automationEvents = useQuery(api.admin.listAutomationEvents, {
    limit: 50,
  });

  const setTrustedLender = useMutation(api.admin.setTrustedLender);
  const removeTool = useMutation(api.tools.remove);

  const [togglingUserId, setTogglingUserId] = useState<Id<"users"> | null>(
    null
  );
  const [confirmRemoveToolId, setConfirmRemoveToolId] =
    useState<Id<"tools"> | null>(null);
  const [removingToolId, setRemovingToolId] = useState<Id<"tools"> | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  async function handleToggleTrusted(
    userId: Id<"users">,
    nextValue: boolean
  ) {
    setError(null);
    setTogglingUserId(userId);
    try {
      await setTrustedLender({ userId, isTrustedLender: nextValue });
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setTogglingUserId(null);
    }
  }

  async function handleRemoveListing(toolId: Id<"tools">) {
    setError(null);
    setRemovingToolId(toolId);
    try {
      await removeTool({ toolId });
      setConfirmRemoveToolId(null);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setRemovingToolId(null);
    }
  }

  return (
    <section aria-labelledby="admin-panel-heading" className="space-y-8">
      <div>
        <h2
          id="admin-panel-heading"
          className="text-base font-semibold text-[#1C1917]"
        >
          Neighborhood administration
        </h2>
        <p className="text-sm text-[#57534E]">
          Manage Trusted Lender badges, moderate listings, inspect active loans,
          and review n8n automation logs.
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

      {/* 1. Members & Trusted Lender Toggle */}
      <div className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF]">
        <div className="border-b border-[#E7E5E4] px-5 py-4">
          <h3 className="text-sm font-semibold text-[#1C1917]">
            Members &amp; Trusted Lenders
          </h3>
        </div>
        {users === undefined ? (
          <TableSkeleton label="Loading members" />
        ) : users.length === 0 ? (
          <div className="p-5 text-sm text-[#57534E]">No members found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E7E5E4] bg-[#F5F4F0] text-xs font-semibold text-[#57534E]">
                  <th className="px-5 py-3">Member</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Trust status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5E4]">
                {users.map((user) => {
                  const isBusy = togglingUserId === user._id;
                  return (
                    <tr key={user._id}>
                      <td className="px-5 py-3 font-medium text-[#1C1917]">
                        {user.displayName}
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-[#57534E]">
                        {user.role}
                      </td>
                      <td className="px-5 py-3">
                        {user.isTrustedLender ? (
                          <TrustedLenderBadge />
                        ) : (
                          <span className="text-xs text-[#57534E]">
                            Standard member
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleToggleTrusted(
                              user._id,
                              !user.isTrustedLender
                            )
                          }
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                            user.isTrustedLender
                              ? "border-[#E7E5E4] bg-[#FFFFFF] text-[#57534E] hover:bg-[#FAF9F6]"
                              : "border-[#C7D2FE] bg-[#EEF2FF] text-[#3730A3] hover:bg-[#E0E7FF]"
                          }`}
                        >
                          <ShieldCheck
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          {isBusy
                            ? "Updating..."
                            : user.isTrustedLender
                              ? "Revoke Trusted"
                              : "Grant Trusted"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 2. Listing Moderation */}
      <div className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF]">
        <div className="border-b border-[#E7E5E4] px-5 py-4">
          <h3 className="text-sm font-semibold text-[#1C1917]">
            Tool Listing Moderation
          </h3>
        </div>
        {allTools === undefined ? (
          <TableSkeleton label="Loading listings" />
        ) : allTools.length === 0 ? (
          <div className="p-5 text-sm text-[#57534E]">
            No active listings.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E7E5E4] bg-[#F5F4F0] text-xs font-semibold text-[#57534E]">
                  <th className="px-5 py-3">Tool</th>
                  <th className="px-5 py-3">Category</th>
                  <th className="px-5 py-3">Condition</th>
                  <th className="px-5 py-3">Owner</th>
                  <th className="px-5 py-3 text-right">Moderation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5E4]">
                {allTools.map((tool) => {
                  const isConfirming = confirmRemoveToolId === tool._id;
                  const isRemoving = removingToolId === tool._id;

                  return (
                    <tr key={tool._id}>
                      <td className="px-5 py-3 font-medium text-[#1C1917]">
                        {tool.name}
                      </td>
                      <td className="px-5 py-3">
                        <CategoryBadge category={tool.category} />
                      </td>
                      <td className="px-5 py-3">
                        <ConditionBadge condition={tool.condition} />
                      </td>
                      <td className="px-5 py-3 text-[#57534E]">
                        {tool.owner.displayName}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {isConfirming ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isRemoving}
                              onClick={() => void handleRemoveListing(tool._id)}
                              className="rounded-lg bg-[#B91C1C] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#991B1B] disabled:opacity-50"
                            >
                              {isRemoving ? "Removing..." : "Confirm"}
                            </button>
                            <button
                              type="button"
                              disabled={isRemoving}
                              onClick={() => setConfirmRemoveToolId(null)}
                              className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-2.5 py-1 text-xs font-medium text-[#1C1917]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveToolId(tool._id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 text-xs font-medium text-[#B91C1C] hover:bg-[#FEE2E2]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Remove
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 3. All Loans */}
      <div className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF]">
        <div className="border-b border-[#E7E5E4] px-5 py-4">
          <h3 className="text-sm font-semibold text-[#1C1917]">All Loans</h3>
        </div>
        {allLoans === undefined ? (
          <TableSkeleton label="Loading loans" />
        ) : allLoans.length === 0 ? (
          <div className="p-5 text-sm text-[#57534E]">No loans recorded.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E7E5E4] bg-[#F5F4F0] text-xs font-semibold text-[#57534E]">
                  <th className="px-5 py-3">Tool</th>
                  <th className="px-5 py-3">Borrower</th>
                  <th className="px-5 py-3">Owner</th>
                  <th className="px-5 py-3">Dates</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Reminders</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5E4]">
                {allLoans.map((loan) => (
                  <tr key={loan._id}>
                    <td className="px-5 py-3 font-medium text-[#1C1917]">
                      {loan.toolNameSnapshot}
                    </td>
                    <td className="px-5 py-3 text-[#57534E]">
                      {loan.borrowerDisplayName}
                    </td>
                    <td className="px-5 py-3 text-[#57534E]">
                      {loan.ownerDisplayName}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs tabular-nums text-[#1C1917]">
                      {loan.startDate} → {loan.endDate}
                    </td>
                    <td className="px-5 py-3">
                      <LoanStatusBadge
                        status={loan.status}
                        isOverdue={loan.isOverdue}
                      />
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs tabular-nums text-[#57534E]">
                      {loan.reminderCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. Automation Events Log */}
      <div className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF]">
        <div className="border-b border-[#E7E5E4] px-5 py-4">
          <h3 className="text-sm font-semibold text-[#1C1917]">
            Automation Events Log (n8n Webhooks &amp; Reminders)
          </h3>
        </div>
        {automationEvents === undefined ? (
          <TableSkeleton label="Loading automation log" />
        ) : automationEvents.length === 0 ? (
          <div className="p-5 text-sm text-[#57534E]">
            No automation events logged yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E7E5E4] bg-[#F5F4F0] text-xs font-semibold text-[#57534E]">
                  <th className="px-5 py-3">Timestamp</th>
                  <th className="px-5 py-3">Event</th>
                  <th className="px-5 py-3">Source</th>
                  <th className="px-5 py-3">Delivery</th>
                  <th className="px-5 py-3">Summary &amp; Errors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5E4]">
                {automationEvents.map((event) => (
                  <tr key={event._id}>
                    <td className="whitespace-nowrap px-5 py-3 font-mono text-xs tabular-nums text-[#57534E]">
                      {formatTimestamp(event.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-[#1C1917]">
                      {event.eventType}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-[#57534E]">
                      {event.source}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <DeliveryStatusBadge status={event.deliveryStatus} />
                    </td>
                    <td className="px-5 py-3 text-xs text-[#1C1917]">
                      <p>{event.summary}</p>
                      {event.errorDetail && (
                        <p className="mt-1 font-mono text-[#B91C1C]">
                          {event.errorDetail}
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
