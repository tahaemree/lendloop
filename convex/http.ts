import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { validateTimestampHeader, verifySignedRequest } from "./lib/hmac";

const MAX_BODY_BYTES = 64 * 1024;
const utf8Encoder = new TextEncoder();

const http = httpRouter();

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function validateJsonContentType(request: Request): Response | null {
  const contentType = request.headers.get("content-type");
  if (
    contentType !== null &&
    !contentType.toLowerCase().includes("application/json")
  ) {
    return jsonResponse(
      { ok: false, error: "Expected application/json content type" },
      415,
    );
  }
  return null;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    utf8Encoder.encode(value),
  );
  const view = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < view.length; i++) {
    hex += view[i].toString(16).padStart(2, "0");
  }
  return hex;
}

async function authorizeN8nRequest(
  request: Request,
): Promise<
  | {
      ok: true;
      rawBody: string;
      timestampHeader: string;
      signatureHeader: string;
    }
  | { ok: false; response: Response }
> {
  const secret = process.env.N8N_TO_CONVEX_HMAC_SECRET;
  const timestampHeader = request.headers.get("x-lendloop-timestamp");
  const signatureHeader = request.headers.get("x-lendloop-signature");

  // Fast-fail missing/invalid/stale auth headers before buffering the request body.
  if (!secret || !timestampHeader || !signatureHeader) {
    return {
      ok: false,
      response: jsonResponse({ error: "Unauthorized" }, 401),
    };
  }
  const tsCheck = validateTimestampHeader(timestampHeader);
  if (!tsCheck.ok) {
    return {
      ok: false,
      response: jsonResponse({ error: "Unauthorized" }, 401),
    };
  }

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader.trim());
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return {
        ok: false,
        response: jsonResponse({ error: "Payload Too Large" }, 413),
      };
    }
  }

  const rawBody = await request.text();
  if (utf8Encoder.encode(rawBody).length > MAX_BODY_BYTES) {
    return {
      ok: false,
      response: jsonResponse({ error: "Payload Too Large" }, 413),
    };
  }

  const url = new URL(request.url);
  const verification = await verifySignedRequest({
    secret,
    method: request.method,
    pathname: url.pathname,
    rawBody,
    timestampHeader,
    signatureHeader,
  });

  if (!verification.ok) {
    return {
      ok: false,
      response: jsonResponse({ error: "Unauthorized" }, 401),
    };
  }

  return {
    ok: true,
    rawBody,
    timestampHeader: timestampHeader.trim(),
    signatureHeader: signatureHeader.trim().toLowerCase(),
  };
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

    const contentTypeError = validateJsonContentType(request);
    if (contentTypeError) {
      return contentTypeError;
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

    const contentTypeError = validateJsonContentType(request);
    if (contentTypeError) {
      return contentTypeError;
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
    const explicitKey =
      typeof payload.idempotencyKey === "string"
        ? payload.idempotencyKey.trim()
        : "";
    const idempotencyKey =
      explicitKey ||
      `error_replay:${await sha256Hex(
        `${authResult.timestampHeader}.${authResult.signatureHeader}`,
      )}`;

    const result = await ctx.runMutation(
      internal.automation.recordAutomationError,
      {
        loanId: typeof payload.loanId === "string" ? payload.loanId : undefined,
        idempotencyKey,
        summary:
          typeof payload.summary === "string" ? payload.summary : undefined,
        errorDetail:
          typeof payload.errorDetail === "string"
            ? payload.errorDetail
            : undefined,
      },
    );

    return jsonResponse(
      { ok: true, deduplicated: result.deduplicated },
      200,
    );
  }),
});

export default http;
