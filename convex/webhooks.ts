import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { signCanonicalPayload } from "./lib/hmac";
import { sanitizeLogText } from "./lib/sanitize";

const webhookEventTypeValidator = v.union(
  v.literal("request_created"),
  v.literal("request_approved"),
  v.literal("request_declined"),
  v.literal("loan_returned"),
);

export type LoanWebhookPayload = {
  eventId: Id<"automationEvents">;
  idempotencyKey: string;
  eventType:
    | "request_created"
    | "request_approved"
    | "request_declined"
    | "loan_returned";
  occurredAt: number;
  loanId: Id<"loans">;
  toolName: string;
  startDate: string;
  endDate: string;
  recipientRole: "owner" | "borrower";
  recipientDisplayName: string;
  recipientEmail: string | null;
  actorDisplayName: string;
};

export const getLoanWebhookPayload = internalQuery({
  args: {
    eventId: v.id("automationEvents"),
    loanId: v.id("loans"),
    eventType: webhookEventTypeValidator,
    actorUserId: v.optional(v.id("users")),
  },
  handler: async (ctx, args): Promise<LoanWebhookPayload | null> => {
    const [event, loan] = await Promise.all([
      ctx.db.get(args.eventId),
      ctx.db.get(args.loanId),
    ]);
    if (!event || !loan) {
      return null;
    }

    const [owner, borrower, actor] = await Promise.all([
      ctx.db.get(loan.ownerId),
      ctx.db.get(loan.borrowerId),
      args.actorUserId ? ctx.db.get(args.actorUserId) : Promise.resolve(null),
    ]);

    const ownerName = owner?.displayName ?? "Neighbor";
    const borrowerName = borrower?.displayName ?? "Neighbor";

    let recipientRole: "owner" | "borrower" = "owner";
    let recipientDisplayName = ownerName;
    let recipientEmail: string | null = owner?.email ?? null;
    let actorDisplayName = actor?.displayName ?? borrowerName;

    if (
      args.eventType === "request_approved" ||
      args.eventType === "request_declined"
    ) {
      recipientRole = "borrower";
      recipientDisplayName = borrowerName;
      recipientEmail = borrower?.email ?? null;
      actorDisplayName = actor?.displayName ?? ownerName;
    } else if (args.eventType === "loan_returned") {
      if (args.actorUserId && args.actorUserId === loan.ownerId) {
        recipientRole = "borrower";
        recipientDisplayName = borrowerName;
        recipientEmail = borrower?.email ?? null;
        actorDisplayName = ownerName;
      } else {
        recipientRole = "owner";
        recipientDisplayName = ownerName;
        recipientEmail = owner?.email ?? null;
        actorDisplayName = actor?.displayName ?? "Admin";
      }
    }

    return {
      eventId: event._id,
      idempotencyKey: event.idempotencyKey,
      eventType: args.eventType,
      occurredAt: event.createdAt,
      loanId: loan._id,
      toolName: loan.toolNameSnapshot,
      startDate: loan.startDate,
      endDate: loan.endDate,
      recipientRole,
      recipientDisplayName,
      recipientEmail,
      actorDisplayName,
    };
  },
});

export const updateAutomationDelivery = internalMutation({
  args: {
    eventId: v.id("automationEvents"),
    deliveryStatus: v.union(v.literal("sent"), v.literal("failed")),
    errorDetail: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<void> => {
    const event = await ctx.db.get(args.eventId);
    if (!event) {
      return;
    }
    await ctx.db.patch(event._id, {
      deliveryStatus: args.deliveryStatus,
      errorDetail:
        args.errorDetail !== undefined
          ? sanitizeLogText(args.errorDetail)
          : undefined,
    });
  },
});

const RETRY_DELAYS_MS = [1000, 2000] as const;
const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;

function isTransientHttpStatus(status: number): boolean {
  return status >= 500 || status === 429;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const sendLoanEvent = internalAction({
  args: {
    eventId: v.id("automationEvents"),
    loanId: v.id("loans"),
    eventType: webhookEventTypeValidator,
    actorUserId: v.optional(v.id("users")),
  },
  handler: async (ctx, args): Promise<void> => {
    const payload = await ctx.runQuery(internal.webhooks.getLoanWebhookPayload, {
      eventId: args.eventId,
      loanId: args.loanId,
      eventType: args.eventType,
      actorUserId: args.actorUserId,
    });

    if (!payload) {
      return;
    }

    const webhookUrl = process.env.N8N_LOAN_WEBHOOK_URL?.trim();
    const secret = process.env.CONVEX_TO_N8N_HMAC_SECRET?.trim();

    if (!webhookUrl || !secret) {
      await ctx.runMutation(internal.webhooks.updateAutomationDelivery, {
        eventId: args.eventId,
        deliveryStatus: "failed",
        errorDetail:
          "skipped_unconfigured: N8N_LOAN_WEBHOOK_URL or CONVEX_TO_N8N_HMAC_SECRET missing",
      });
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(webhookUrl);
    } catch {
      await ctx.runMutation(internal.webhooks.updateAutomationDelivery, {
        eventId: args.eventId,
        deliveryStatus: "failed",
        errorDetail: "Invalid N8N_LOAN_WEBHOOK_URL configuration",
      });
      return;
    }

    const rawBody = JSON.stringify(payload);
    let lastErrorDetail = "Webhook delivery failed";

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        // Recompute timestamp and HMAC signature fresh on each attempt so retries stay inside the replay window.
        const timestamp = String(Math.floor(Date.now() / 1000));
        const signature = await signCanonicalPayload(
          secret,
          timestamp,
          "POST",
          parsedUrl.pathname,
          rawBody,
        );

        const response = await fetch(webhookUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-LendLoop-Timestamp": timestamp,
            "X-LendLoop-Signature": signature,
          },
          body: rawBody,
          signal: AbortSignal.timeout(8000),
        });

        if (response.ok) {
          await ctx.runMutation(internal.webhooks.updateAutomationDelivery, {
            eventId: args.eventId,
            deliveryStatus: "sent",
          });
          return;
        }

        lastErrorDetail = `Webhook responded with HTTP ${response.status}`;
        if (!isTransientHttpStatus(response.status)) {
          await ctx.runMutation(internal.webhooks.updateAutomationDelivery, {
            eventId: args.eventId,
            deliveryStatus: "failed",
            errorDetail: lastErrorDetail,
          });
          return;
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Webhook delivery failed";
        lastErrorDetail = sanitizeLogText(message, "Webhook delivery failed");
      }

      if (attempt < MAX_ATTEMPTS) {
        await sleep(RETRY_DELAYS_MS[attempt - 1]);
      }
    }

    await ctx.runMutation(internal.webhooks.updateAutomationDelivery, {
      eventId: args.eventId,
      deliveryStatus: "failed",
      errorDetail: sanitizeLogText(
        `${lastErrorDetail} (after ${MAX_ATTEMPTS} attempts)`,
        "Webhook delivery failed",
      ),
    });
  },
});
