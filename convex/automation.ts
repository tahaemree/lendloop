import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation, internalQuery } from "./_generated/server";
import { daysBetweenUTC, getTodayUTC } from "./lib/dates";
import { sanitizeLogText } from "./lib/sanitize";

export type OverdueLoanDigestItem = {
  loanId: Id<"loans">;
  toolName: string;
  endDate: string;
  daysOverdue: number;
  borrowerDisplayName: string;
  borrowerEmail: string | null;
};

export const listOverdueLoansForDigest = internalQuery({
  args: {},
  handler: async (
    ctx,
  ): Promise<{ utcDay: string; loans: OverdueLoanDigestItem[] }> => {
    const todayUTC = getTodayUTC();

    const overdueLoans = await ctx.db
      .query("loans")
      .withIndex("by_status_end_date", (q) =>
        q.eq("status", "approved").lt("endDate", todayUTC),
      )
      .collect();

    const existingEvents = await Promise.all(
      overdueLoans.map((loan) =>
        ctx.db
          .query("automationEvents")
          .withIndex("by_idempotency_key", (q) =>
            q.eq("idempotencyKey", `overdue:${loan._id}:${todayUTC}`),
          )
          .first(),
      ),
    );

    const pendingReminderLoans = overdueLoans.filter(
      (_, idx) => existingEvents[idx] === null,
    );

    const uniqueBorrowerIds = Array.from(
      new Set(pendingReminderLoans.map((loan) => loan.borrowerId)),
    );
    const borrowerDocs = await Promise.all(
      uniqueBorrowerIds.map((id) => ctx.db.get(id)),
    );
    const borrowerMap = new Map<
      Id<"users">,
      { displayName: string; email: string | null }
    >();
    for (const borrower of borrowerDocs) {
      if (borrower) {
        borrowerMap.set(borrower._id, {
          displayName: borrower.displayName,
          email: borrower.email ?? null,
        });
      }
    }

    const loans: OverdueLoanDigestItem[] = pendingReminderLoans.map((loan) => {
      const borrower = borrowerMap.get(loan.borrowerId);
      return {
        loanId: loan._id,
        toolName: loan.toolNameSnapshot,
        endDate: loan.endDate,
        daysOverdue: daysBetweenUTC(loan.endDate, todayUTC),
        borrowerDisplayName: borrower?.displayName ?? "Neighbor",
        borrowerEmail: borrower?.email ?? null,
      };
    });

    return {
      utcDay: todayUTC,
      loans,
    };
  },
});

export const recordOverdueReminder = internalMutation({
  args: {
    loanId: v.string(),
    idempotencyKey: v.string(),
    summary: v.optional(v.string()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<
    | { ok: true; deduplicated: boolean }
    | { ok: false; status: 400 | 404 | 409; error: string }
  > => {
    const idempotencyKey = args.idempotencyKey.trim();
    if (!idempotencyKey) {
      return { ok: false, status: 400, error: "idempotencyKey is required." };
    }

    const existingEvent = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotency_key", (q) =>
        q.eq("idempotencyKey", idempotencyKey),
      )
      .first();

    if (existingEvent) {
      return { ok: true, deduplicated: true };
    }

    const normalizedLoanId = ctx.db.normalizeId("loans", args.loanId);
    if (!normalizedLoanId) {
      return { ok: false, status: 400, error: "Invalid loanId." };
    }

    const loan = await ctx.db.get(normalizedLoanId);
    if (!loan) {
      return { ok: false, status: 404, error: "Loan not found." };
    }
    if (loan.status !== "approved") {
      return {
        ok: false,
        status: 409,
        error: "Overdue reminders can only be recorded for approved loans.",
      };
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, {
      lastReminderSentAt: now,
      reminderCount: loan.reminderCount + 1,
      updatedAt: now,
    });

    await ctx.db.insert("automationEvents", {
      loanId: loan._id,
      eventType: "overdue_reminder_sent",
      idempotencyKey,
      source: "n8n",
      deliveryStatus: "recorded",
      summary: sanitizeLogText(
        args.summary,
        `Overdue reminder sent for ${loan.toolNameSnapshot}`,
      ),
      createdAt: now,
    });

    return { ok: true, deduplicated: false };
  },
});

export const recordAutomationError = internalMutation({
  args: {
    loanId: v.optional(v.string()),
    idempotencyKey: v.optional(v.string()),
    summary: v.optional(v.string()),
    errorDetail: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ ok: true; deduplicated: boolean }> => {
    const now = Date.now();
    const idempotencyKey =
      args.idempotencyKey?.trim() ||
      `automation_failed:${args.loanId ?? "none"}:${sanitizeLogText(args.summary, "error")}`;

    const existingEvent = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotency_key", (q) =>
        q.eq("idempotencyKey", idempotencyKey),
      )
      .first();

    if (existingEvent) {
      return { ok: true, deduplicated: true };
    }

    const normalizedLoanId = args.loanId
      ? (ctx.db.normalizeId("loans", args.loanId) ?? undefined)
      : undefined;

    await ctx.db.insert("automationEvents", {
      loanId: normalizedLoanId,
      eventType: "automation_failed",
      idempotencyKey,
      source: "n8n",
      deliveryStatus: "failed",
      summary: sanitizeLogText(args.summary, "n8n automation error"),
      errorDetail: sanitizeLogText(args.errorDetail, "Automation workflow failed"),
      createdAt: now,
    });

    return { ok: true, deduplicated: false };
  },
});
