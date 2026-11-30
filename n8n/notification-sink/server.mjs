import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const MAX_STORED = 50;
export const MAX_BODY_BYTES = 64 * 1024;
export const REQUEST_TIMEOUT_MS = 10_000;

export function maskEmail(email) {
  if (typeof email !== "string" || !email.includes("@")) {
    return null;
  }
  const [local, domain] = email.split("@");
  if (!local || !domain) return null;
  const visible = local.slice(0, 1);
  return `${visible}***@${domain}`;
}

function toSummary(payload) {
  return {
    receivedAt: new Date().toISOString(),
    eventType: typeof payload.eventType === "string" ? payload.eventType : "unknown",
    loanId: typeof payload.loanId === "string" ? payload.loanId : null,
    toolName: typeof payload.toolName === "string" ? payload.toolName : null,
    recipientRole: typeof payload.recipientRole === "string" ? payload.recipientRole : null,
    recipientMaskedEmail: maskEmail(payload.recipientEmail ?? payload.borrowerEmail ?? null),
    idempotencyKey: typeof payload.idempotencyKey === "string" ? payload.idempotencyKey : null,
    channel: typeof payload.channel === "string" ? payload.channel : "notification",
    subject: typeof payload.subject === "string" ? payload.subject.slice(0, 160) : null,
    message: typeof payload.message === "string" ? payload.message.slice(0, 240) : null,
  };
}

function sendJson(res, status, data, extraHeaders = {}, onFinish) {
  if (res.writableEnded) return;
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    ...extraHeaders,
  });
  res.end(JSON.stringify(data, null, 2), onFinish);
}

export function createNotificationServer() {
  const deliveries = [];

  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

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
            () => {
              req.destroy();
            },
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
  server.listen(port, "0.0.0.0", () => {
    console.log(`LendLoop local notification-sink listening on port ${port}`);
  });
}
