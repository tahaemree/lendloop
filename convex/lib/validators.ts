import { v } from "convex/values";

export const userRoleValidator = v.union(v.literal("user"), v.literal("admin"));

export const toolCategoryValidator = v.union(
  v.literal("power_tools"),
  v.literal("garden"),
  v.literal("kitchen"),
  v.literal("camping"),
  v.literal("other"),
);

export const toolConditionValidator = v.union(
  v.literal("like_new"),
  v.literal("good"),
  v.literal("fair"),
);

export const loanStatusValidator = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
);

export const automationEventTypeValidator = v.union(
  v.literal("request_created"),
  v.literal("request_approved"),
  v.literal("request_declined"),
  v.literal("loan_returned"),
  v.literal("overdue_reminder_sent"),
  v.literal("automation_failed"),
);

export const automationSourceValidator = v.union(
  v.literal("convex"),
  v.literal("n8n"),
);

export const automationDeliveryStatusValidator = v.union(
  v.literal("pending"),
  v.literal("sent"),
  v.literal("recorded"),
  v.literal("failed"),
);
