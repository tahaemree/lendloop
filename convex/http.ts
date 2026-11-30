import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { verifySignedRequest } from "./lib/hmac";

const http = httpRouter();

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function authorizeN8nRequest(
  request: Request,
): Promise<{ ok: true; rawBody: string } | { ok: false; response: Response }> {
  const url = new URL(request.url);
  const rawBody = await request.text();
  const verification = await verifySignedRequest({
    secret: process.env.N8N_TO_CONVEX_HMAC_SECRET,
    method: request.method,
    pathname: url.pathname,
    rawBody,
    timestampHeader: request.headers.get("x-lendloop-timestamp"),
    signatureHeader: request.headers.get("x-lendloop-signature"),
  });

  if (!verification.ok) {
    return {
      ok: false,
      response: jsonResponse({ error: "Unauthorized" }, 401),
    };
  }

  return { ok: true, rawBody };
}

http.route({
  path: "/api/n8n/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const authResult = await authorizeN8nRequest(request);
    if (!authResult.ok) {
      return authResult.response;
    }

    const digest = await ctx.runQuery(
      internal.automation.listOverdueLoansForDigest,
      {},
    );
    return jsonResponse(digest, 200);
  }),
});

http.route({
  path: "/api/n8n/overdue-reminders",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const authResult = await authorizeN8nRequest(request);
    if (!authResult.ok) {
      return authResult.response;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(authResult.rawBody);
    } catch {
      return jsonResponse({ error: "Invalid JSON body." }, 400);
    }

    if (
      typeof parsed !== "object" ||
      parsed === null ||
      typeof (parsed as Record<string, unknown>).loanId !== "string" ||
      typeof (parsed as Record<string, unknown>).idempotencyKey !== "string"
    ) {
      return jsonResponse(
        { error: "loanId and idempotencyKey strings are required." },
        400,
      );
    }

    const payload = parsed as {
      loanId: string;
      idempotencyKey: string;
      summary?: unknown;
    };

    const result = await ctx.runMutation(
      internal.automation.recordOverdueReminder,
      {
        loanId: payload.loanId,
        idempotencyKey: payload.idempotencyKey,
        summary:
          typeof payload.summary === "string" ? payload.summary : undefined,
      },
    );

    if (!result.ok) {
      return jsonResponse({ error: result.error }, result.status);
    }

    return jsonResponse(
      { ok: true, deduplicated: result.deduplicated },
      200,
    );
  }),
});

http.route({
  path: "/api/n8n/automation-error",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const authResult = await authorizeN8nRequest(request);
    if (!authResult.ok) {
      return authResult.response;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(authResult.rawBody);
    } catch {
      return jsonResponse({ error: "Invalid JSON body." }, 400);
    }

    if (typeof parsed !== "object" || parsed === null) {
      return jsonResponse({ error: "JSON object body required." }, 400);
    }

    const payload = parsed as Record<string, unknown>;
    await ctx.runMutation(internal.automation.recordAutomationError, {
      loanId: typeof payload.loanId === "string" ? payload.loanId : undefined,
      idempotencyKey:
        typeof payload.idempotencyKey === "string"
          ? payload.idempotencyKey
          : undefined,
      summary:
        typeof payload.summary === "string" ? payload.summary : undefined,
      errorDetail:
        typeof payload.errorDetail === "string"
          ? payload.errorDetail
          : undefined,
    });

    return jsonResponse({ ok: true }, 200);
  }),
});

export default http;
