import type { Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { getTodayUTC } from "./lib/dates";

const MS_PER_DAY = 86_400_000;

const SENTINEL_USERS = [
  {
    clerkId: "seed:maya_trusted",
    displayName: "Maya R.",
    email: "maya.demo@lendloop.local",
    isTrustedLender: true,
  },
  {
    clerkId: "seed:leo_borrower",
    displayName: "Leo K.",
    email: "leo.demo@lendloop.local",
    isTrustedLender: false,
  },
  {
    clerkId: "seed:sam_neighbor",
    displayName: "Sam P.",
    email: "sam.demo@lendloop.local",
    isTrustedLender: false,
  },
] as const;

function addDaysUTC(isoDate: string, offsetDays: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`) + offsetDays * MS_PER_DAY;
  return new Date(ms).toISOString().slice(0, 10);
}

async function getOrCreateSeedUser(
  ctx: MutationCtx,
  spec: (typeof SENTINEL_USERS)[number],
  now: number,
): Promise<{ id: Id<"users">; created: boolean }> {
  const existing = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkId", spec.clerkId))
    .unique();
  if (existing) {
    return { id: existing._id, created: false };
  }
  const id = await ctx.db.insert("users", {
    clerkId: spec.clerkId,
    displayName: spec.displayName,
    email: spec.email,
    role: "user",
    isTrustedLender: spec.isTrustedLender,
    createdAt: now,
    updatedAt: now,
  });
  return { id, created: true };
}

/**
 * Idempotent demo neighborhood seed for local evaluation.
 * Run via: npx convex run seed:seedDemoNeighborhood
 */
export const seedDemoNeighborhood = internalMutation({
  args: {},
  handler: async (
    ctx,
  ): Promise<
    | { seeded: false; reason: "already_seeded" }
    | {
        seeded: true;
        usersCreated: number;
        toolsCreated: number;
        loansCreated: number;
      }
  > => {
    const now = Date.now();
    const todayUTC = getTodayUTC(now);
    const yesterdayUTC = addDaysUTC(todayUTC, -1);

    const existingUsers = await Promise.all(
      SENTINEL_USERS.map((u) =>
        ctx.db
          .query("users")
          .withIndex("by_clerk_id", (q) => q.eq("clerkId", u.clerkId))
          .unique(),
      ),
    );

    if (existingUsers.every((u) => u !== null)) {
      const maya = existingUsers[0]!;
      const existingTool = await ctx.db
        .query("tools")
        .withIndex("by_owner", (q) => q.eq("ownerId", maya._id))
        .first();
      if (existingTool) {
        return { seeded: false, reason: "already_seeded" };
      }
    }

    const mayaRes = await getOrCreateSeedUser(ctx, SENTINEL_USERS[0], now);
    const leoRes = await getOrCreateSeedUser(ctx, SENTINEL_USERS[1], now);
    const samRes = await getOrCreateSeedUser(ctx, SENTINEL_USERS[2], now);

    const usersCreated = [mayaRes, leoRes, samRes].filter(
      (r) => r.created,
    ).length;

    const drillId = await ctx.db.insert("tools", {
      ownerId: mayaRes.id,
      name: "DeWalt 20V Brushless Drill",
      category: "power_tools",
      condition: "like_new",
      description:
        "Cordless hammer drill/driver with two 5Ah batteries, charger, and masonry bit case.",
      createdAt: now - 10 * MS_PER_DAY,
      updatedAt: now - 10 * MS_PER_DAY,
    });

    const prunerId = await ctx.db.insert("tools", {
      ownerId: mayaRes.id,
      name: "Telescoping Pole Pruner",
      category: "garden",
      condition: "good",
      description:
        "Extends up to 14 ft for backyard fruit tree trimming; sharp bypass blade.",
      createdAt: now - 9 * MS_PER_DAY,
      updatedAt: now - 9 * MS_PER_DAY,
    });

    const pastaMakerId = await ctx.db.insert("tools", {
      ownerId: samRes.id,
      name: "Marcato Atlas Pasta Roller",
      category: "kitchen",
      condition: "like_new",
      description:
        "Stainless steel hand-crank pasta machine with fettuccine and tagliolini cutters.",
      createdAt: now - 8 * MS_PER_DAY,
      updatedAt: now - 8 * MS_PER_DAY,
    });

    const lanternId = await ctx.db.insert("tools", {
      ownerId: mayaRes.id,
      name: "4-Person Dome Tent & Lantern Kit",
      category: "camping",
      condition: "good",
      description:
        "Weatherproof weekend tent with aluminum poles, footprint tarp, and rechargeable LED lantern.",
      createdAt: now - 7 * MS_PER_DAY,
      updatedAt: now - 7 * MS_PER_DAY,
    });

    const dollyId = await ctx.db.insert("tools", {
      ownerId: samRes.id,
      name: "Foldable Aluminum Hand Truck",
      category: "other",
      condition: "fair",
      description:
        "Lightweight 300-lb capacity moving dolly with bungee straps for appliances or boxes.",
      createdAt: now - 6 * MS_PER_DAY,
      updatedAt: now - 6 * MS_PER_DAY,
    });

    // 1) Approved overdue loan (5 days ago -> 2 days ago) with yesterday's reminder recorded
    const overdueLoanId = await ctx.db.insert("loans", {
      toolId: drillId,
      toolNameSnapshot: "DeWalt 20V Brushless Drill",
      ownerId: mayaRes.id,
      borrowerId: leoRes.id,
      startDate: addDaysUTC(todayUTC, -5),
      endDate: addDaysUTC(todayUTC, -2),
      status: "approved",
      note: "Hanging floating shelves in the entryway.",
      approvedAt: now - 5 * MS_PER_DAY,
      lastReminderSentAt: now - MS_PER_DAY,
      reminderCount: 1,
      createdAt: now - 6 * MS_PER_DAY,
      updatedAt: now - MS_PER_DAY,
    });

    await ctx.db.insert("automationEvents", {
      loanId: overdueLoanId,
      eventType: "request_approved",
      idempotencyKey: `request_approved:${overdueLoanId}`,
      source: "convex",
      deliveryStatus: "sent",
      summary: `Approved DeWalt 20V Brushless Drill (${addDaysUTC(todayUTC, -5)} to ${addDaysUTC(todayUTC, -2)})`,
      createdAt: now - 5 * MS_PER_DAY,
    });

    await ctx.db.insert("automationEvents", {
      loanId: overdueLoanId,
      eventType: "overdue_reminder_sent",
      idempotencyKey: `overdue:${overdueLoanId}:${yesterdayUTC}`,
      source: "n8n",
      deliveryStatus: "recorded",
      summary: "Sent overdue reminder email to Leo K. (1 day overdue)",
      createdAt: now - MS_PER_DAY,
    });

    // 2) Active upcoming pending request
    const pendingLoanId = await ctx.db.insert("loans", {
      toolId: lanternId,
      toolNameSnapshot: "4-Person Dome Tent & Lantern Kit",
      ownerId: mayaRes.id,
      borrowerId: samRes.id,
      startDate: addDaysUTC(todayUTC, 2),
      endDate: addDaysUTC(todayUTC, 4),
      status: "pending",
      note: "Family overnight trip at Pine Ridge campground.",
      reminderCount: 0,
      createdAt: now - 3_600_000,
      updatedAt: now - 3_600_000,
    });

    await ctx.db.insert("automationEvents", {
      loanId: pendingLoanId,
      eventType: "request_created",
      idempotencyKey: `request_created:${pendingLoanId}`,
      source: "convex",
      deliveryStatus: "sent",
      summary: `Borrow request for 4-Person Dome Tent & Lantern Kit (${addDaysUTC(todayUTC, 2)} to ${addDaysUTC(todayUTC, 4)})`,
      createdAt: now - 3_600_000,
    });

    // 3) Completed returned loan
    const returnedLoanId = await ctx.db.insert("loans", {
      toolId: pastaMakerId,
      toolNameSnapshot: "Marcato Atlas Pasta Roller",
      ownerId: samRes.id,
      borrowerId: leoRes.id,
      startDate: addDaysUTC(todayUTC, -9),
      endDate: addDaysUTC(todayUTC, -7),
      status: "returned",
      note: "Sunday dinner ravioli night!",
      approvedAt: now - 9 * MS_PER_DAY,
      returnedAt: now - 7 * MS_PER_DAY,
      reminderCount: 0,
      createdAt: now - 10 * MS_PER_DAY,
      updatedAt: now - 7 * MS_PER_DAY,
    });

    await ctx.db.insert("automationEvents", {
      loanId: returnedLoanId,
      eventType: "loan_returned",
      idempotencyKey: `loan_returned:${returnedLoanId}`,
      source: "convex",
      deliveryStatus: "sent",
      summary: "Marked Marcato Atlas Pasta Roller returned",
      createdAt: now - 7 * MS_PER_DAY,
    });

    // Keep references used cleanly without unused warnings
    void prunerId;
    void dollyId;

    return {
      seeded: true,
      usersCreated,
      toolsCreated: 5,
      loansCreated: 3,
    };
  },
});
