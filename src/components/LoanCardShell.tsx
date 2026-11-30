import type { ReactNode } from "react";
import { AlertTriangle, Calendar } from "lucide-react";
import type { AutomationEventSummary, LoanStatus } from "../lib/constants";
import { AutomationBadge, LoanStatusBadge } from "./StatusBadges";

interface LoanCardShellProps {
  toolName: string;
  status: LoanStatus | string;
  isOverdue: boolean;
  overdueMessage: string;
  startDate: string;
  endDate: string;
  partyLabel: string;
  partyName: string;
  partyBadge?: ReactNode;
  noteLabel?: string;
  note?: string;
  lastReminderSentAt?: number | null;
  reminderCount?: number;
  recentAutomationEvents?: AutomationEventSummary[];
  actions?: ReactNode;
}

export function LoanCardShell({
  toolName,
  status,
  isOverdue,
  overdueMessage,
  startDate,
  endDate,
  partyLabel,
  partyName,
  partyBadge,
  noteLabel = "Note",
  note,
  lastReminderSentAt,
  reminderCount,
  recentAutomationEvents,
  actions,
}: LoanCardShellProps) {
  return (
    <li className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5">
      {isOverdue && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{overdueMessage}</span>
        </div>
      )}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-[#1C1917]">
              {toolName}
            </h3>
            <LoanStatusBadge status={status} isOverdue={isOverdue} />
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#57534E]">
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[#1C1917]">
              <Calendar
                className="h-3.5 w-3.5 text-[#57534E]"
                aria-hidden="true"
              />
              {startDate} → {endDate}
            </span>

            <span className="inline-flex items-center gap-1.5">
              {partyLabel}:{" "}
              <strong className="font-medium text-[#1C1917]">{partyName}</strong>
              {partyBadge}
            </span>
          </div>

          {note && (
            <p className="rounded-lg border border-[#E7E5E4] bg-[#FAF9F6] px-3 py-2 text-sm text-[#57534E]">
              <span className="font-medium text-[#1C1917]">{noteLabel}:</span>{" "}
              {note}
            </p>
          )}

          <div className="pt-1">
            <AutomationBadge
              lastReminderSentAt={lastReminderSentAt}
              reminderCount={reminderCount}
              recentAutomationEvents={recentAutomationEvents}
            />
          </div>
        </div>

        {actions && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {actions}
          </div>
        )}
      </div>
    </li>
  );
}
