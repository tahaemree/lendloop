import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { requireUser } from "./lib/auth";
import {
  daysBetweenUTC,
  getTodayUTC,
  isValidIsoDate,
  rangesOverlap,
} from "./lib/dates";

const MAX_LOAN_SPAN_DAYS = 30;
const MAX_NOTE_LENGTH = 500;

export const requestBorrow = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);

    if (!tool || tool.deletedAt !== undefined) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Tool not found.",
      });
    }

    if (tool.ownerId === user._id) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "You cannot borrow your own tool.",
      });
    }

    if (!isValidIsoDate(args.startDate) || !isValidIsoDate(args.endDate)) {
      throw new ConvexError({
        code: "VALIDATION_ERROR",
        message: "Dates must be valid YYYY-MM-DD calendar dates.",
      });
    }

    const todayUTC = getTodayUTC();
    if (args.startDate < todayUTC) {
      throw new ConvexError({
        code: "VALIDATION_ERROR",
        message: "Start date cannot be in the past.",
      });
    }

    if (args.startDate > args.endDate) {
      throw new ConvexError({
        code: "VALIDATION_ERROR",
        message: "End date must be on or after start date.",
      });
    }

    if (daysBetweenUTC(args.startDate, args.endDate) > MAX_LOAN_SPAN_DAYS) {
      throw new ConvexError({
        code: "VALIDATION_ERROR",
        message: "Borrow window cannot exceed 30 days.",
      });
    }

    let note: string | undefined;
    if (args.note !== undefined) {
      const trimmed = args.note.trim();
      if (trimmed.length > MAX_NOTE_LENGTH) {
        throw new ConvexError({
          code: "VALIDATION_ERROR",
          message: "Note cannot exceed 500 characters.",
        });
      }
      if (trimmed.length > 0) {
        note = trimmed;
      }
    }

    const [approvedLoans, pendingLoans] = await Promise.all([
      ctx.db
        .query("loans")
        .withIndex("by_tool_status", (q) =>
          q.eq("toolId", tool._id).eq("status", "approved"),
        )
        .collect(),
      ctx.db
        .query("loans")
        .withIndex("by_tool_status", (q) =>
          q.eq("toolId", tool._id).eq("status", "pending"),
        )
        .collect(),
    ]);

    for (const existing of approvedLoans) {
      if (
        rangesOverlap(
          existing.startDate,
          existing.endDate,
          args.startDate,
          args.endDate,
        )
      ) {
        throw new ConvexError({
          code: "CONFLICT",
          message: "Requested dates overlap an already approved loan.",
        });
      }
    }

    for (const existing of pendingLoans) {
      if (
        existing.borrowerId === user._id &&
        rangesOverlap(
          existing.startDate,
          existing.endDate,
          args.startDate,
          args.endDate,
        )
      ) {
        throw new ConvexError({
          code: "CONFLICT",
          message:
            "You already have an overlapping pending request for this tool.",
        });
      }
    }

    const now = Date.now();
    const loanId = await ctx.db.insert("loans", {
      toolId: tool._id,
      toolNameSnapshot: tool.name,
      ownerId: tool.ownerId,
      borrowerId: user._id,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "pending",
      note,
      reminderCount: 0,
      createdAt: now,
      updatedAt: now,
    });

    const eventId = await ctx.db.insert("automationEvents", {
      loanId,
      eventType: "request_created",
      idempotencyKey: `request_created:${loanId}`,
      source: "convex",
      deliveryStatus: "pending",
      summary: `Borrow request for ${tool.name} (${args.startDate} to ${args.endDate})`,
      createdAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.webhooks.sendLoanEvent, {
      eventId,
      loanId,
      eventType: "request_created",
      actorUserId: user._id,
    });

    return loanId;
  },
});

export const approveRequest = mutation({
  args: {
    loanId: v.id("loans"),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);

    if (!loan) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Loan request not found.",
      });
    }

    if (loan.ownerId !== user._id) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Only the tool owner can approve this request.",
      });
    }

    if (loan.status !== "pending") {
      throw new ConvexError({
        code: "CONFLICT",
        message: "Only pending requests can be approved.",
      });
    }

    const todayUTC = getTodayUTC();
    if (loan.endDate < todayUTC) {
      throw new ConvexError({
        code: "CONFLICT",
        message: "Cannot approve a request whose return date has already passed.",
      });
    }

    const tool = await ctx.db.get(loan.toolId);
    if (!tool || tool.deletedAt !== undefined) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Tool is no longer available.",
      });
    }

    // Re-query approved loans inside the transaction to prevent double-booking races
    // and ensure no overdue unreturned loan is holding the physical tool.
    const approvedLoans = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", loan.toolId).eq("status", "approved"),
      )
      .collect();

    for (const existing of approvedLoans) {
      if (
        rangesOverlap(
          existing.startDate,
          existing.endDate,
          loan.startDate,
          loan.endDate,
        )
      ) {
        throw new ConvexError({
          code: "CONFLICT",
          message: "Another approved loan overlaps these dates.",
        });
      }
      if (existing.endDate < todayUTC) {
        throw new ConvexError({
          code: "CONFLICT",
          message:
            "Cannot approve while an overdue loan for this tool remains unreturned.",
        });
      }
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: "approved",
      approvedAt: now,
      updatedAt: now,
    });

    const eventId = await ctx.db.insert("automationEvents", {
      loanId: loan._id,
      eventType: "request_approved",
      idempotencyKey: `request_approved:${loan._id}`,
      source: "convex",
      deliveryStatus: "pending",
      summary: `Approved ${loan.toolNameSnapshot} (${loan.startDate} to ${loan.endDate})`,
      createdAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.webhooks.sendLoanEvent, {
      eventId,
      loanId: loan._id,
      eventType: "request_approved",
      actorUserId: user._id,
    });

    return loan._id;
  },
});

export const declineRequest = mutation({
  args: {
    loanId: v.id("loans"),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);

    if (!loan) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Loan request not found.",
      });
    }

    if (loan.ownerId !== user._id) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Only the tool owner can decline this request.",
      });
    }

    if (loan.status !== "pending") {
      throw new ConvexError({
        code: "CONFLICT",
        message: "Only pending requests can be declined.",
      });
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: "declined",
      updatedAt: now,
    });

    const eventId = await ctx.db.insert("automationEvents", {
      loanId: loan._id,
      eventType: "request_declined",
      idempotencyKey: `request_declined:${loan._id}`,
      source: "convex",
      deliveryStatus: "pending",
      summary: `Declined ${loan.toolNameSnapshot} (${loan.startDate} to ${loan.endDate})`,
      createdAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.webhooks.sendLoanEvent, {
      eventId,
      loanId: loan._id,
      eventType: "request_declined",
      actorUserId: user._id,
    });

    return loan._id;
  },
});

export const cancelRequest = mutation({
  args: {
    loanId: v.id("loans"),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);

    if (!loan) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Loan request not found.",
      });
    }

    if (loan.borrowerId !== user._id) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Only the borrower can cancel this request.",
      });
    }

    if (loan.status !== "pending") {
      throw new ConvexError({
        code: "CONFLICT",
        message: "Only pending requests can be cancelled.",
      });
    }

    await ctx.db.patch(loan._id, {
      status: "cancelled",
      updatedAt: Date.now(),
    });

    return loan._id;
  },
});

export const markReturned = mutation({
  args: {
    loanId: v.id("loans"),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);

    if (!loan) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Loan not found.",
      });
    }

    if (loan.ownerId !== user._id && user.role !== "admin") {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Only the tool owner or an admin can mark a loan returned.",
      });
    }

    if (loan.status !== "approved") {
      throw new ConvexError({
        code: "CONFLICT",
        message: "Only approved loans can be marked returned.",
      });
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: "returned",
      returnedAt: now,
      updatedAt: now,
    });

    const eventId = await ctx.db.insert("automationEvents", {
      loanId: loan._id,
      eventType: "loan_returned",
      idempotencyKey: `loan_returned:${loan._id}`,
      source: "convex",
      deliveryStatus: "pending",
      summary: `Marked ${loan.toolNameSnapshot} returned`,
      createdAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.webhooks.sendLoanEvent, {
      eventId,
      loanId: loan._id,
      eventType: "loan_returned",
      actorUserId: user._id,
    });

    return loan._id;
  },
});

async function fetchRecentAutomationEventsMap(
  ctx: QueryCtx,
  loanIds: ReadonlyArray<Id<"loans">>,
) {
  const map = new Map<
    Id<"loans">,
    Array<{
      _id: Id<"automationEvents">;
      eventType:
        | "request_created"
        | "request_approved"
        | "request_declined"
        | "loan_returned"
        | "overdue_reminder_sent"
        | "automation_failed";
      source: "convex" | "n8n";
      deliveryStatus: "pending" | "sent" | "recorded" | "failed";
      summary: string;
      createdAt: number;
    }>
  >();

  if (loanIds.length === 0) {
    return map;
  }

  const recentLists = await Promise.all(
    loanIds.map((loanId) =>
      ctx.db
        .query("automationEvents")
        .withIndex("by_loan_created", (q) => q.eq("loanId", loanId))
        .order("desc")
        .take(3),
    ),
  );

  loanIds.forEach((loanId, idx) => {
    map.set(
      loanId,
      recentLists[idx].map((evt) => ({
        _id: evt._id,
        eventType: evt.eventType,
        source: evt.source,
        deliveryStatus: evt.deliveryStatus,
        summary: evt.summary,
        createdAt: evt.createdAt,
      })),
    );
  });

  return map;
}

function mergeUniqueLoans(
  ...batches: ReadonlyArray<ReadonlyArray<Doc<"loans">>>
): Doc<"loans">[] {
  const byId = new Map<Id<"loans">, Doc<"loans">>();
  for (const batch of batches) {
    for (const loan of batch) {
      byId.set(loan._id, loan);
    }
  }
  return Array.from(byId.values());
}

export const listMyRequests = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const todayUTC = getTodayUTC();

    const [pendingLoans, approvedLoans, recentHistory] = await Promise.all([
      ctx.db
        .query("loans")
        .withIndex("by_borrower_status", (q) =>
          q.eq("borrowerId", user._id).eq("status", "pending"),
        )
        .collect(),
      ctx.db
        .query("loans")
        .withIndex("by_borrower_status", (q) =>
          q.eq("borrowerId", user._id).eq("status", "approved"),
        )
        .collect(),
      ctx.db
        .query("loans")
        .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
        .order("desc")
        .take(100),
    ]);
    const loans = mergeUniqueLoans(pendingLoans, approvedLoans, recentHistory);

    const uniqueOwnerIds = Array.from(new Set(loans.map((l) => l.ownerId)));
    const [ownerDocs, eventsByLoan] = await Promise.all([
      Promise.all(uniqueOwnerIds.map((id) => ctx.db.get(id))),
      fetchRecentAutomationEventsMap(
        ctx,
        loans.map((l) => l._id),
      ),
    ]);

    const ownerMap = new Map<
      Id<"users">,
      { displayName: string; isTrustedLender: boolean }
    >();
    for (const owner of ownerDocs) {
      if (owner) {
        ownerMap.set(owner._id, {
          displayName: owner.displayName,
          isTrustedLender: owner.isTrustedLender,
        });
      }
    }

    return loans
      .map((loan) => {
        const owner = ownerMap.get(loan.ownerId) ?? {
          displayName: "Neighbor",
          isTrustedLender: false,
        };

        return {
          _id: loan._id,
          toolId: loan.toolId,
          toolNameSnapshot: loan.toolNameSnapshot,
          ownerId: loan.ownerId,
          ownerDisplayName: owner.displayName,
          ownerIsTrustedLender: owner.isTrustedLender,
          borrowerId: loan.borrowerId,
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
          note: loan.note,
          approvedAt: loan.approvedAt,
          returnedAt: loan.returnedAt,
          lastReminderSentAt: loan.lastReminderSentAt,
          reminderCount: loan.reminderCount,
          isOverdue: loan.status === "approved" && loan.endDate < todayUTC,
          createdAt: loan.createdAt,
          updatedAt: loan.updatedAt,
          recentAutomationEvents: eventsByLoan.get(loan._id) ?? [],
        };
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const listIncomingRequests = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const todayUTC = getTodayUTC();

    const [pendingLoans, approvedLoans, recentHistory] = await Promise.all([
      ctx.db
        .query("loans")
        .withIndex("by_owner_status", (q) =>
          q.eq("ownerId", user._id).eq("status", "pending"),
        )
        .collect(),
      ctx.db
        .query("loans")
        .withIndex("by_owner_status", (q) =>
          q.eq("ownerId", user._id).eq("status", "approved"),
        )
        .collect(),
      ctx.db
        .query("loans")
        .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
        .order("desc")
        .take(100),
    ]);
    const loans = mergeUniqueLoans(pendingLoans, approvedLoans, recentHistory);

    const uniqueBorrowerIds = Array.from(
      new Set(loans.map((l) => l.borrowerId)),
    );
    const [borrowerDocs, eventsByLoan] = await Promise.all([
      Promise.all(uniqueBorrowerIds.map((id) => ctx.db.get(id))),
      fetchRecentAutomationEventsMap(
        ctx,
        loans.map((l) => l._id),
      ),
    ]);

    const borrowerMap = new Map<Id<"users">, { displayName: string }>();
    for (const borrower of borrowerDocs) {
      if (borrower) {
        borrowerMap.set(borrower._id, {
          displayName: borrower.displayName,
        });
      }
    }

    return loans
      .map((loan) => {
        const borrower = borrowerMap.get(loan.borrowerId) ?? {
          displayName: "Neighbor",
        };

        return {
          _id: loan._id,
          toolId: loan.toolId,
          toolNameSnapshot: loan.toolNameSnapshot,
          ownerId: loan.ownerId,
          borrowerId: loan.borrowerId,
          borrowerDisplayName: borrower.displayName,
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
          note: loan.note,
          approvedAt: loan.approvedAt,
          returnedAt: loan.returnedAt,
          lastReminderSentAt: loan.lastReminderSentAt,
          reminderCount: loan.reminderCount,
          isOverdue: loan.status === "approved" && loan.endDate < todayUTC,
          createdAt: loan.createdAt,
          updatedAt: loan.updatedAt,
          recentAutomationEvents: eventsByLoan.get(loan._id) ?? [],
        };
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  },
});
