import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { requireUser } from "./lib/auth";
import { getTodayUTC } from "./lib/dates";
import { toolCategoryValidator, toolConditionValidator } from "./lib/validators";

const MIN_NAME_LENGTH = 2;
const MAX_NAME_LENGTH = 80;
const MIN_DESCRIPTION_LENGTH = 3;
const MAX_DESCRIPTION_LENGTH = 500;

function validateToolFields(nameInput: string, descriptionInput: string) {
  const name = nameInput.trim();
  const description = descriptionInput.trim();

  if (name.length < MIN_NAME_LENGTH || name.length > MAX_NAME_LENGTH) {
    throw new ConvexError({
      code: "VALIDATION_ERROR",
      message: `Tool name must be between ${MIN_NAME_LENGTH} and ${MAX_NAME_LENGTH} characters.`,
    });
  }
  if (description.length < MIN_DESCRIPTION_LENGTH) {
    throw new ConvexError({
      code: "VALIDATION_ERROR",
      message: `Tool description must be at least ${MIN_DESCRIPTION_LENGTH} characters.`,
    });
  }
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    throw new ConvexError({
      code: "VALIDATION_ERROR",
      message: `Tool description cannot exceed ${MAX_DESCRIPTION_LENGTH} characters.`,
    });
  }

  return { name, description };
}

function isToolAvailableToday(
  approvedLoans: ReadonlyArray<Doc<"loans">>,
  todayUTC: string,
): boolean {
  // Any approved unreturned loan whose startDate <= todayUTC is either active today
  // or overdue and still physically out with the borrower.
  return !approvedLoans.some((loan) => loan.startDate <= todayUTC);
}

function groupLoansByToolId(
  loans: ReadonlyArray<Doc<"loans">>,
): Map<Id<"tools">, Doc<"loans">[]> {
  const byTool = new Map<Id<"tools">, Doc<"loans">[]>();
  for (const loan of loans) {
    const list = byTool.get(loan.toolId);
    if (list) {
      list.push(loan);
    } else {
      byTool.set(loan.toolId, [loan]);
    }
  }
  return byTool;
}

/**
 * Unauthenticated public landing projection.
 * Strictly returns ONLY { _id, name, category } for active tools available today.
 */
export const listPublicAvailable = query({
  args: {},
  handler: async (ctx) => {
    const todayUTC = getTodayUTC();

    const [activeTools, approvedLoans] = await Promise.all([
      ctx.db
        .query("tools")
        .withIndex("by_deleted_at", (q) => q.eq("deletedAt", undefined))
        .order("desc")
        .take(500),
      ctx.db
        .query("loans")
        .withIndex("by_status_end_date", (q) => q.eq("status", "approved"))
        .take(500),
    ]);

    const unavailableToolIds = new Set<Id<"tools">>();
    for (const loan of approvedLoans) {
      if (loan.startDate <= todayUTC) {
        unavailableToolIds.add(loan.toolId);
      }
    }

    return activeTools
      .filter((tool) => !unavailableToolIds.has(tool._id))
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((tool) => ({
        _id: tool._id,
        name: tool.name,
        category: tool.category,
      }));
  },
});

export const listBrowse = query({
  args: {
    category: v.optional(toolCategoryValidator),
    onlyAvailable: v.optional(v.boolean()),
    search: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const todayUTC = getTodayUTC();

    const toolsQuery = args.category
      ? ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", args.category!))
          .filter((q) => q.eq(q.field("deletedAt"), undefined))
      : ctx.db
          .query("tools")
          .withIndex("by_deleted_at", (q) => q.eq("deletedAt", undefined));

    const [activeTools, approvedLoans] = await Promise.all([
      toolsQuery.order("desc").take(500),
      ctx.db
        .query("loans")
        .withIndex("by_status_end_date", (q) => q.eq("status", "approved"))
        .take(500),
    ]);

    const searchLower = args.search?.trim().toLowerCase() ?? "";
    const filteredTools = searchLower
      ? activeTools.filter(
          (tool) =>
            tool.name.toLowerCase().includes(searchLower) ||
            tool.description.toLowerCase().includes(searchLower),
        )
      : activeTools;

    const approvedByTool = groupLoansByToolId(approvedLoans);

    const uniqueOwnerIds = Array.from(
      new Set(filteredTools.map((tool) => tool.ownerId)),
    );
    const ownerDocs = await Promise.all(
      uniqueOwnerIds.map((ownerId) => ctx.db.get(ownerId)),
    );
    const ownerMap = new Map<
      Id<"users">,
      { _id: Id<"users">; displayName: string; isTrustedLender: boolean }
    >();
    for (const owner of ownerDocs) {
      if (owner) {
        ownerMap.set(owner._id, {
          _id: owner._id,
          displayName: owner.displayName,
          isTrustedLender: owner.isTrustedLender,
        });
      }
    }

    const results = filteredTools
      .map((tool) => {
        const toolApproved = approvedByTool.get(tool._id) ?? [];
        const availableToday = isToolAvailableToday(toolApproved, todayUTC);
        const hasOverdueLoan = toolApproved.some(
          (loan) => loan.endDate < todayUTC,
        );
        const activeApprovedRanges = toolApproved
          .map((loan) => ({
            startDate: loan.startDate,
            endDate: loan.endDate,
          }))
          .sort((a, b) => a.startDate.localeCompare(b.startDate));

        const owner = ownerMap.get(tool.ownerId) ?? {
          _id: tool.ownerId,
          displayName: "Neighbor",
          isTrustedLender: false,
        };

        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          isAvailableToday: availableToday,
          hasOverdueLoan,
          activeApprovedRanges,
          owner,
          isOwnTool: tool.ownerId === user._id,
          createdAt: tool.createdAt,
        };
      })
      .filter((item) =>
        args.onlyAvailable === true ? item.isAvailableToday : true,
      )
      .sort((a, b) => b.createdAt - a.createdAt);

    return results;
  },
});

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const todayUTC = getTodayUTC();

    const [myTools, pendingLoans, approvedLoans] = await Promise.all([
      ctx.db
        .query("tools")
        .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
        .filter((q) => q.eq(q.field("deletedAt"), undefined))
        .collect(),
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
    ]);

    const pendingCountByTool = new Map<Id<"tools">, number>();
    for (const loan of pendingLoans) {
      pendingCountByTool.set(
        loan.toolId,
        (pendingCountByTool.get(loan.toolId) ?? 0) + 1,
      );
    }

    const approvedByTool = groupLoansByToolId(approvedLoans);

    return myTools
      .map((tool) => {
        const toolApproved = approvedByTool.get(tool._id) ?? [];
        return {
          _id: tool._id,
          ownerId: tool.ownerId,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          createdAt: tool.createdAt,
          updatedAt: tool.updatedAt,
          pendingCount: pendingCountByTool.get(tool._id) ?? 0,
          approvedCount: toolApproved.length,
          isAvailableToday: isToolAvailableToday(toolApproved, todayUTC),
        };
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    category: toolCategoryValidator,
    condition: toolConditionValidator,
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const { name, description } = validateToolFields(
      args.name,
      args.description,
    );
    const now = Date.now();

    return await ctx.db.insert("tools", {
      ownerId: user._id,
      name,
      category: args.category,
      condition: args.condition,
      description,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category: toolCategoryValidator,
    condition: toolConditionValidator,
    description: v.string(),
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
    if (tool.ownerId !== user._id) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Only the tool owner can edit this tool.",
      });
    }

    const { name, description } = validateToolFields(
      args.name,
      args.description,
    );

    await ctx.db.patch(tool._id, {
      name,
      category: args.category,
      condition: args.condition,
      description,
      updatedAt: Date.now(),
    });
    return tool._id;
  },
});

export const remove = mutation({
  args: {
    toolId: v.id("tools"),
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
    if (tool.ownerId !== user._id && user.role !== "admin") {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Only the tool owner or an admin can delete this tool.",
      });
    }

    const activeApproved = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", tool._id).eq("status", "approved"),
      )
      .first();

    if (activeApproved) {
      throw new ConvexError({
        code: "CONFLICT",
        message: "Cannot remove a tool with an active approved loan.",
      });
    }

    const now = Date.now();
    await ctx.db.patch(tool._id, {
      deletedAt: now,
      updatedAt: now,
    });

    const pendingLoans = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", tool._id).eq("status", "pending"),
      )
      .collect();

    for (const loan of pendingLoans) {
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
        summary: `Request declined because ${tool.name} was removed`,
        createdAt: now,
      });

      await ctx.scheduler.runAfter(0, internal.webhooks.sendLoanEvent, {
        eventId,
        loanId: loan._id,
        eventType: "request_declined",
        actorUserId: user._id,
      });
    }

    return tool._id;
  },
});
