import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const MAX_STORED = 50;
export const MAX_BODY_BYTES = 64 * 1024;
export const REQUEST_TIMEOUT_MS = 10_000;

export function stripControlChars(value) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001F\u007F]/g, "");
}

export function maskEmail(email) {
  if (typeof email !== "string" || !email.includes("@")) {
    return null;
  }
  const cleaned = stripControlChars(email).trim();
  const [local, domain] = cleaned.split("@");
  if (!local || !domain) return null;
  const visible = local.slice(0, 1);
  return `${visible}***@${domain}`;
}

function cleanStringField(value, maxLen) {
  if (typeof value !== "string") return null;
  const cleaned = stripControlChars(value);
  return maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

function toSummary(payload) {
  return {
    receivedAt: new Date().toISOString(),
    eventType: cleanStringField(payload.eventType, 80) ?? "unknown",
    loanId: cleanStringField(payload.loanId, 128),
    toolName: cleanStringField(payload.toolName, 120),
    recipientRole: cleanStringField(payload.recipientRole, 40),
    recipientMaskedEmail: maskEmail(payload.recipientEmail ?? payload.borrowerEmail ?? null),
    idempotencyKey: cleanStringField(payload.idempotencyKey, 160),
    channel: cleanStringField(payload.channel, 40) ?? "notification",
    subject: cleanStringField(payload.subject, 160),
    message: cleanStringField(payload.message, 240),
  };
}

function sendJson(res, status, data, extraHeaders = {}, onFinish) {
  if (res.writableEnded) return;
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  });
  res.end(JSON.stringify(data, null, 2), onFinish);
}

export function createNotificationServer() {
  const deliveries = [];

  const server = http.createServer((req, res) => {
    let url;
    try {
      url = new URL(req.url ?? "/", `http://${req.headers.host || "localhost"}`);
    } catch {
      return sendJson(res, 400, { ok: false, error: "Invalid request URL or Host header" });
    }

    if (req.method === "GET" && url.pathname === "/health") {
      return sendJson(res, 200, { ok: true, service: "lendloop-notification-sink" });
    }

    if (req.method === "GET" && url.pathname === "/notifications") {
      return sendJson(res, 200, {
        count: deliveries.length,
        notifications: deliveries,
      });
    }

    if (req.method === "DELETE" && url.pathname === "/notifications") {
      deliveries.length = 0;
      return sendJson(res, 200, { ok: true, cleared: true });
    }

    if (req.method === "POST" && url.pathname === "/notify") {
      const contentLengthHeader = req.headers["content-length"];
      if (typeof contentLengthHeader === "string" && /^\d+$/.test(contentLengthHeader.trim())) {
        const declaredBytes = Number(contentLengthHeader.trim());
        if (Number.isFinite(declaredBytes) && declaredBytes > MAX_BODY_BYTES) {
          req.pause();
          sendJson(
            res,
            413,
            { ok: false, error: "Payload too large" },
            { Connection: "close" },
          );
          return;
        }
      }

      let totalBytes = 0;
      let oversized = false;
      let responded = false;
      const chunks = [];

      req.on("data", (chunk) => {
        if (oversized || responded) {
          return;
        }
        totalBytes += chunk.length;
        if (totalBytes > MAX_BODY_BYTES) {
          oversized = true;
          responded = true;
          chunks.length = 0;
          req.pause();
          sendJson(
            res,
            413,
            { ok: false, error: "Payload too large" },
            { Connection: "close" },
          );
          return;
        }
        chunks.push(chunk);
      });

      req.on("end", () => {
        if (oversized || responded) {
          return;
        }
        responded = true;

        const raw = Buffer.concat(chunks).toString("utf8");
        let parsed;
        try {
          parsed = raw ? JSON.parse(raw) : {};
        } catch {
          return sendJson(res, 400, { ok: false, error: "Invalid JSON" });
        }

        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
          return sendJson(res, 400, { ok: false, error: "JSON object expected" });
        }

        const summary = toSummary(parsed);
        if (
          summary.idempotencyKey &&
          deliveries.some((d) => d.idempotencyKey === summary.idempotencyKey)
        ) {
          return sendJson(res, 200, {
            ok: true,
            received: true,
            deduplicated: true,
            idempotencyKey: summary.idempotencyKey,
          });
        }

        deliveries.unshift(summary);
        if (deliveries.length > MAX_STORED) {
          deliveries.length = MAX_STORED;
        }

        console.log(JSON.stringify({ type: "notification_received", ...summary }));

        return sendJson(res, 200, {
          ok: true,
          received: true,
          idempotencyKey: summary.idempotencyKey,
        });
      });

      return;
    }

    return sendJson(res, 404, { ok: false, error: "Not found" });
  });

  server.requestTimeout = REQUEST_TIMEOUT_MS;
  return server;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  const port = Number(process.env.PORT || 4000);
  const server = createNotificationServer();
  const shutdown = (signal) => {
    console.log(`Received ${signal}, closing notification-sink server...`);
    server.close(() => {
      process.exit(0);
    });
    server.closeIdleConnections?.();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
  server.listen(port, "0.0.0.0", () => {
    console.log(`LendLoop local notification-sink listening on port ${port}`);
  });
}
