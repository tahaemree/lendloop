import http from "node:http";
import net from "node:net";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import {
  createNotificationServer,
  MAX_BODY_BYTES,
  maskEmail,
  stripControlChars,
} from "../notification-sink/server.mjs";

async function startTestServer(): Promise<{
  server: http.Server;
  baseUrl: string;
  port: number;
}> {
  const server = createNotificationServer();
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address() as AddressInfo;
  return {
    server,
    baseUrl: `http://127.0.0.1:${addr.port}`,
    port: addr.port,
  };
}

describe("notification-sink HTTP server", () => {
  let activeServer: http.Server | null = null;

  afterEach(async () => {
    if (activeServer) {
      const toClose = activeServer;
      activeServer = null;
      await new Promise<void>((resolve) => toClose.close(() => resolve()));
    }
  });

  it("masks email addresses safely and strips ASCII control chars", () => {
    expect(maskEmail("alice@example.com")).toBe("a***@example.com");
    expect(maskEmail("b@sub.domain.org")).toBe("b***@sub.domain.org");
    expect(maskEmail(null)).toBeNull();
    expect(maskEmail("invalid")).toBeNull();
    expect(stripControlChars("Hello\r\n\u0000\u001bWorld\u007f")).toBe("HelloWorld");
  });

  it("handles /health, POST /notify, GET /notifications masking, security headers, and DELETE /notifications", async () => {
    const { server, baseUrl } = await startTestServer();
    activeServer = server;

    const healthRes = await fetch(`${baseUrl}/health`);
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get("cache-control")).toBe("no-store");
    expect(healthRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await healthRes.json()).toEqual({
      ok: true,
      service: "lendloop-notification-sink",
    });

    const notifyRes = await fetch(`${baseUrl}/notify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventType: "request_approved\n",
        loanId: "loan_101",
        toolName: "Miter\u0000 Saw",
        recipientRole: "borrower\r",
        recipientEmail: "neighbor@example.com",
        idempotencyKey: "loan_101:request_approved",
        subject: "Borrow request approved:\u001b Miter Saw",
        message: "Approved\n for Dec 2-4\u007f",
      }),
    });
    expect(notifyRes.status).toBe(200);
    expect(notifyRes.headers.get("cache-control")).toBe("no-store");
    expect(notifyRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await notifyRes.json()).toEqual({
      ok: true,
      received: true,
      idempotencyKey: "loan_101:request_approved",
    });

    const dupNotifyRes = await fetch(`${baseUrl}/notify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventType: "request_approved",
        loanId: "loan_101",
        toolName: "Miter Saw",
        recipientRole: "borrower",
        recipientEmail: "neighbor@example.com",
        idempotencyKey: "loan_101:request_approved",
        subject: "Borrow request approved: Miter Saw",
        message: "Duplicate retry",
      }),
    });
    expect(dupNotifyRes.status).toBe(200);
    expect(await dupNotifyRes.json()).toEqual({
      ok: true,
      received: true,
      deduplicated: true,
      idempotencyKey: "loan_101:request_approved",
    });

    const listRes = await fetch(`${baseUrl}/notifications`);
    expect(listRes.status).toBe(200);
    const listData = (await listRes.json()) as {
      count: number;
      notifications: Array<Record<string, unknown>>;
    };
    expect(listData.count).toBe(1);
    expect(listData.notifications[0]).toMatchObject({
      eventType: "request_approved",
      toolName: "Miter Saw",
      recipientRole: "borrower",
      recipientMaskedEmail: "n***@example.com",
      subject: "Borrow request approved: Miter Saw",
      message: "Approved for Dec 2-4",
    });
    expect(JSON.stringify(listData)).not.toContain("neighbor@example.com");

    const delRes = await fetch(`${baseUrl}/notifications`, { method: "DELETE" });
    expect(delRes.status).toBe(200);

    const afterDel = (await (await fetch(`${baseUrl}/notifications`)).json()) as {
      count: number;
    };
    expect(afterDel.count).toBe(0);
  });

  it("returns 400 on malformed Host header without crashing", async () => {
    const { server, port, baseUrl } = await startTestServer();
    activeServer = server;

    const rawResponse = await new Promise<string>((resolve, reject) => {
      const socket = net.connect(port, "127.0.0.1", () => {
        socket.write("GET /health HTTP/1.1\r\nHost: bad host:invalid\r\nConnection: close\r\n\r\n");
      });
      const chunks: Buffer[] = [];
      socket.on("data", (chunk) => chunks.push(chunk));
      socket.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      socket.on("error", reject);
    });

    expect(rawResponse).toContain("400 Bad Request");
    expect(rawResponse).toContain("Invalid request URL or Host header");

    // Verify server remained alive for subsequent valid requests
    const followUp = await fetch(`${baseUrl}/health`);
    expect(followUp.status).toBe(200);
  });

  it("returns 400 on invalid JSON or non-object payloads", async () => {
    const { server, baseUrl } = await startTestServer();
    activeServer = server;

    const badJson = await fetch(`${baseUrl}/notify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{not-json",
    });
    expect(badJson.status).toBe(400);
    expect(await badJson.json()).toEqual({ ok: false, error: "Invalid JSON" });

    const arrayJson = await fetch(`${baseUrl}/notify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(["nope"]),
    });
    expect(arrayJson.status).toBe(400);
    expect(await arrayJson.json()).toEqual({
      ok: false,
      error: "JSON object expected",
    });
  });

  it("immediately rejects declared Content-Length > MAX_BODY_BYTES with 413", async () => {
    const { server, baseUrl } = await startTestServer();
    activeServer = server;

    const res = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const url = new URL(`${baseUrl}/notify`);
      const req = http.request(
        {
          hostname: url.hostname,
          port: url.port,
          path: url.pathname,
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Content-Length": String(MAX_BODY_BYTES + 1024),
          },
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on("data", (chunk: Buffer) => chunks.push(chunk));
          response.on("end", () => {
            resolve({
              status: response.statusCode ?? 0,
              body: Buffer.concat(chunks).toString("utf8"),
            });
          });
        },
      );
      req.on("error", () => {});
      req.on("timeout", () => reject(new Error("Timed out waiting for Content-Length 413")));
      req.end("{}");
    });

    expect(res.status).toBe(413);
    expect(JSON.parse(res.body)).toEqual({ ok: false, error: "Payload too large" });
  });

  it("flushes a clean 413 JSON response when chunked payload exceeds MAX_BODY_BYTES", async () => {
    const { server, baseUrl } = await startTestServer();
    activeServer = server;

    const oversizedPayload = JSON.stringify({
      eventType: "request_created",
      padding: "x".repeat(MAX_BODY_BYTES + 8192),
    });

    const res = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const url = new URL(`${baseUrl}/notify`);
      const req = http.request(
        {
          hostname: url.hostname,
          port: url.port,
          path: url.pathname,
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Transfer-Encoding": "chunked",
          },
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on("data", (chunk: Buffer) => chunks.push(chunk));
          response.on("end", () => {
            resolve({
              status: response.statusCode ?? 0,
              body: Buffer.concat(chunks).toString("utf8"),
            });
          });
        },
      );
      req.on("error", () => {});
      req.on("timeout", () => reject(new Error("Timed out waiting for 413")));
      const half = Math.floor(oversizedPayload.length / 2);
      req.write(oversizedPayload.slice(0, half));
      req.end(oversizedPayload.slice(half));
    });

    expect(res.status).toBe(413);
    expect(JSON.parse(res.body)).toEqual({ ok: false, error: "Payload too large" });
  });
});
