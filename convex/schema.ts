import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  automationDeliveryStatusValidator,
  automationEventTypeValidator,
  automationSourceValidator,
  loanStatusValidator,
  toolCategoryValidator,
  toolConditionValidator,
  userRoleValidator,
} from "./lib/validators";

export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    displayName: v.string(),
    email: v.optional(v.string()),
    role: userRoleValidator,
    isTrustedLender: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_clerk_id", ["clerkId"])
    .index("by_role", ["role"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: toolCategoryValidator,
    condition: toolConditionValidator,
    description: v.string(),
    deletedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_category_deleted_at", ["category", "deletedAt"])
    .index("by_deleted_at", ["deletedAt"]),

  loans: defineTable({
    toolId: v.id("tools"),
    toolNameSnapshot: v.string(),
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    startDate: v.string(),
    endDate: v.string(),
    status: loanStatusValidator,
    note: v.optional(v.string()),
    approvedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
    lastReminderSentAt: v.optional(v.number()),
    reminderCount: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_tool_status", ["toolId", "status"])
    .index("by_owner", ["ownerId"])
    .index("by_borrower", ["borrowerId"])
    .index("by_owner_status", ["ownerId", "status"])
    .index("by_borrower_status", ["borrowerId", "status"])
    .index("by_status_end_date", ["status", "endDate"]),

  automationEvents: defineTable({
    loanId: v.optional(v.id("loans")),
    eventType: automationEventTypeValidator,
    idempotencyKey: v.string(),
    source: automationSourceValidator,
    deliveryStatus: automationDeliveryStatusValidator,
    summary: v.string(),
    errorDetail: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_idempotency_key", ["idempotencyKey"])
    .index("by_loan_created", ["loanId", "createdAt"])
    .index("by_created", ["createdAt"]),
});
