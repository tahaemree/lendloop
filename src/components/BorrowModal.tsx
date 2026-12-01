"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, Calendar, Info } from "lucide-react";
import { LOAN_VALIDATION_LIMITS } from "../../convex/lib/validation";
import { api, type Id } from "../lib/convex";
import { useAppMutation } from "../lib/convex-hooks";
import {
  type ApprovedRange,
  type ToolCategory,
  type ToolCondition,
  daysBetweenUTC,
  extractErrorMessage,
  rangesOverlap,
  todayIsoDate,
} from "../lib/constants";
import { ErrorBanner } from "./ErrorBanner";
import { ModalDialog } from "./ModalDialog";
import {
  CategoryBadge,
  ConditionBadge,
  TrustedLenderBadge,
} from "./StatusBadges";

export interface BorrowModalTool {
  _id: Id<"tools">;
  name: string;
  category: ToolCategory;
  condition: ToolCondition;
  description: string;
  hasOverdueLoan?: boolean;
  activeApprovedRanges: ApprovedRange[];
  owner: {
    _id: Id<"users">;
    displayName: string;
    isTrustedLender: boolean;
  };
}

interface BorrowModalProps {
  tool: BorrowModalTool;
  onClose: () => void;
  onSuccess: () => void;
}

function findEarliestAvailableDate(
  minDate: string,
  ranges: ApprovedRange[]
): string {
  const baseMs = Date.parse(`${minDate}T00:00:00Z`);
  if (!Number.isFinite(baseMs) || ranges.length === 0) {
    return minDate;
  }
  for (let offset = 0; offset <= 90; offset += 1) {
    const candidate = new Date(baseMs + offset * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const overlaps = ranges.some((range) =>
      rangesOverlap(candidate, candidate, range.startDate, range.endDate)
    );
    if (!overlaps) {
      return candidate;
    }
  }
  return minDate;
}

export function BorrowModal({ tool, onClose, onSuccess }: BorrowModalProps) {
  const requestBorrow = useAppMutation(api.loans.requestBorrow);
  const minDate = todayIsoDate();
  const initialDate = findEarliestAvailableDate(
    minDate,
    tool.activeApprovedRanges
  );

  const [startDate, setStartDate] = useState(initialDate);
  const [endDate, setEndDate] = useState(initialDate);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isPastStartDate = Boolean(startDate && startDate < minDate);
  const hasValidRange = Boolean(startDate && endDate && endDate >= startDate);
  const spanDays = hasValidRange ? daysBetweenUTC(startDate, endDate) : 0;
  const loanDays = spanDays + 1;
  const spanTooLong =
    hasValidRange && spanDays > LOAN_VALIDATION_LIMITS.maxSpanDays;

  const conflictingRange = hasValidRange
    ? tool.activeApprovedRanges.find((range) =>
        rangesOverlap(startDate, endDate, range.startDate, range.endDate)
      )
    : undefined;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (!startDate || !endDate) {
      setError("Please select both a start date and a return date.");
      return;
    }
    if (startDate < minDate) {
      setError("Start date cannot be in the past.");
      return;
    }
    if (endDate < startDate) {
      setError("Return date must be on or after the start date.");
      return;
    }
    if (spanTooLong) {
      setError(
        `Borrow window cannot exceed ${LOAN_VALIDATION_LIMITS.maxSpanDays} days.`
      );
      return;
    }
    if (conflictingRange) {
      setError(
        `Those dates overlap an approved loan (${conflictingRange.startDate} to ${conflictingRange.endDate}). Choose different dates.`
      );
      return;
    }

    setSubmitting(true);
    try {
      await requestBorrow({
        toolId: tool._id,
        startDate,
        endDate,
        note: note.trim() ? note.trim() : undefined,
      });
      onSuccess();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      titleId="borrow-modal-title"
      title="Request to borrow"
      closeLabel="Close borrow dialog"
      disabled={submitting}
      onClose={onClose}
      headerContent={
        <>
          <p className="mt-0.5 text-sm font-medium text-[#57534E]">
            {tool.name}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <CategoryBadge category={tool.category} />
            <ConditionBadge condition={tool.condition} />
            <span className="text-xs text-[#57534E]">
              Listed by{" "}
              <strong className="font-medium text-[#1C1917]">
                {tool.owner.displayName}
              </strong>
            </span>
            {tool.owner.isTrustedLender && <TrustedLenderBadge />}
          </div>
          {tool.description && (
            <p className="mt-2.5 text-sm leading-5 text-[#57534E]">
              {tool.description}
            </p>
          )}
        </>
      }
    >
      {tool.hasOverdueLoan && (
        <div
          role="note"
          className="mt-4 flex items-start gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#B45309]"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            A prior loan for this tool is currently overdue. You can submit a
            request for upcoming dates, and the owner will approve once it is
            marked returned.
          </span>
        </div>
      )}

      <div className="mt-4 rounded-lg border border-[#E7E5E4] bg-[#FAF9F6] p-3.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1C1917]">
          <Calendar className="h-3.5 w-3.5 text-[#57534E]" aria-hidden="true" />
          <span>Already booked dates</span>
        </div>
        {tool.activeApprovedRanges.length === 0 ? (
          <p className="mt-1 text-xs text-[#57534E]">
            No approved bookings right now. Any upcoming dates are open.
          </p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-2">
            {tool.activeApprovedRanges.map((range, index) => (
              <li
                key={`${range.startDate}-${range.endDate}-${index}`}
                className="rounded border border-[#E7E5E4] bg-[#FFFFFF] px-2 py-1 font-mono text-xs tabular-nums text-[#1C1917]"
              >
                {range.startDate} → {range.endDate}
              </li>
            ))}
          </ul>
        )}
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="borrow-start-date"
              className="block text-xs font-medium text-[#1C1917]"
            >
              Pickup date
            </label>
            <input
              id="borrow-start-date"
              type="date"
              required
              data-autofocus
              min={minDate}
              value={startDate}
              onChange={(event) => {
                const next = event.target.value;
                setStartDate(next);
                if (endDate < next) {
                  setEndDate(next);
                }
              }}
              className="mt-1 w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 font-mono text-sm tabular-nums text-[#1C1917]"
            />
          </div>

          <div>
            <label
              htmlFor="borrow-end-date"
              className="block text-xs font-medium text-[#1C1917]"
            >
              Return date
            </label>
            <input
              id="borrow-end-date"
              type="date"
              required
              min={startDate || minDate}
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              className="mt-1 w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 font-mono text-sm tabular-nums text-[#1C1917]"
            />
          </div>
        </div>

        {isPastStartDate && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#B91C1C]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Start date cannot be in the past.</span>
          </div>
        )}

        {hasValidRange && (
          <div className="space-y-0.5">
            <p className="font-mono text-xs tabular-nums text-[#57534E]">
              {spanDays === 0
                ? `Same-day loan · max ${LOAN_VALIDATION_LIMITS.maxSpanDays}-day span`
                : `${loanDays} days (${spanDays}-day span · ${LOAN_VALIDATION_LIMITS.maxSpanDays}-day max)`}
            </p>
            <p className="text-[11px] text-[#78716C]">
              Pickup &amp; return dates follow UTC calendar days.
            </p>
          </div>
        )}

        {spanTooLong && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#B45309]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Borrow window cannot exceed {LOAN_VALIDATION_LIMITS.maxSpanDays}{" "}
              days.
            </span>
          </div>
        )}

        {conflictingRange && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#B45309]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Overlaps an approved booking (
              <span className="font-mono tabular-nums">
                {conflictingRange.startDate} → {conflictingRange.endDate}
              </span>
              ). Pick another range.
            </span>
          </div>
        )}

        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor="borrow-note"
              className="block text-xs font-medium text-[#1C1917]"
            >
              Note to neighbor{" "}
              <span className="font-normal text-[#57534E]">(optional)</span>
            </label>
            <span className="font-mono text-[11px] tabular-nums text-[#78716C]">
              {note.length}/{LOAN_VALIDATION_LIMITS.maxNoteLength}
            </span>
          </div>
          <textarea
            id="borrow-note"
            rows={3}
            maxLength={LOAN_VALIDATION_LIMITS.maxNoteLength}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Share what you are working on or preferred pickup window."
            className="mt-1 w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#78716C]"
          />
        </div>

        {error && (
          <ErrorBanner
            message={error}
            compact
            onDismiss={() => setError(null)}
          />
        )}

        <div className="flex items-center justify-end gap-2 border-t border-[#E7E5E4] pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1C1917] transition-colors hover:bg-[#FAF9F6]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={
              submitting ||
              isPastStartDate ||
              spanTooLong ||
              Boolean(conflictingRange)
            }
            className="rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Sending request..." : "Send borrow request"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
