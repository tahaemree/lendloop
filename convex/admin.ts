import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { getTodayUTC } from "./lib/dates";

export const listUsers = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);

    const users = await ctx.db.query("users").order("desc").take(200);
    return users
      .map((user) => ({
        _id: user._id,
        displayName: user.displayName,
        role: user.role,
        isTrustedLender: user.isTrustedLender,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const setTrustedLender = mutation({
  args: {
    userId: v.id("users"),
    isTrustedLender: v.boolean(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);

    const target = await ctx.db.get(args.userId);
    if (!target) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "User not found.",
      });
    }

    await ctx.db.patch(target._id, {
      isTrustedLender: args.isTrustedLender,
      updatedAt: Date.now(),
    });
    return target._id;
  },
});

export const listAllLoans = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const todayUTC = getTodayUTC();

    const loans = await ctx.db.query("loans").order("desc").take(200);
    const userIds = Array.from(
      new Set(loans.flatMap((loan) => [loan.ownerId, loan.borrowerId])),
    );
    const userDocs = await Promise.all(userIds.map((id) => ctx.db.get(id)));
    const userMap = new Map<Id<"users">, { displayName: string }>();
    for (const user of userDocs) {
      if (user) {
        userMap.set(user._id, { displayName: user.displayName });
      }
    }

    return loans
      .map((loan) => ({
        _id: loan._id,
        toolId: loan.toolId,
        toolNameSnapshot: loan.toolNameSnapshot,
        ownerId: loan.ownerId,
        ownerDisplayName: userMap.get(loan.ownerId)?.displayName ?? "Neighbor",
        borrowerId: loan.borrowerId,
        borrowerDisplayName:
          userMap.get(loan.borrowerId)?.displayName ?? "Neighbor",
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
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const listAutomationEvents = query({
  args: {
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const limit = Math.min(Math.max(Math.floor(args.limit ?? 50), 1), 200);

    return await ctx.db
      .query("automationEvents")
      .withIndex("by_created")
      .order("desc")
      .take(limit);
  },
});
