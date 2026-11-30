import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import {
  createNotificationServer,
  MAX_BODY_BYTES,
  maskEmail,
} from "../notification-sink/server.mjs";

async function startTestServer(): Promise<{
  server: http.Server;
  baseUrl: string;
}> {
  const server = createNotificationServer();
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address() as AddressInfo;
  return {
    server,
    baseUrl: `http://127.0.0.1:${addr.port}`,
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

  it("masks email addresses safely without leaking the local part", () => {
    expect(maskEmail("alice@example.com")).toBe("a***@example.com");
    expect(maskEmail("b@sub.domain.org")).toBe("b***@sub.domain.org");
    expect(maskEmail(null)).toBeNull();
    expect(maskEmail("invalid")).toBeNull();
  });

  it("handles /health, POST /notify, GET /notifications masking, and DELETE /notifications", async () => {
    const { server, baseUrl } = await startTestServer();
    activeServer = server;

    const healthRes = await fetch(`${baseUrl}/health`);
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({
      ok: true,
      service: "lendloop-notification-sink",
    });

    const notifyRes = await fetch(`${baseUrl}/notify`, {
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
        message: "Approved for Dec 2-4",
      }),
    });
    expect(notifyRes.status).toBe(200);
    expect(await notifyRes.json()).toEqual({
      ok: true,
      received: true,
      idempotencyKey: "loan_101:request_approved",
    });

    const listRes = await fetch(`${baseUrl}/notifications`);
    expect(listRes.status).toBe(200);
    const listData = (await listRes.json()) as {
      count: number;
      notifications: Array<Record<string, unknown>>;
    };
    expect(listData.count).toBe(1);
    expect(listData.notifications[0].recipientMaskedEmail).toBe("n***@example.com");
    expect(JSON.stringify(listData)).not.toContain("neighbor@example.com");

    const delRes = await fetch(`${baseUrl}/notifications`, { method: "DELETE" });
    expect(delRes.status).toBe(200);

    const afterDel = (await (await fetch(`${baseUrl}/notifications`)).json()) as {
      count: number;
    };
    expect(afterDel.count).toBe(0);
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

  it("flushes a clean 413 JSON response when payload exceeds MAX_BODY_BYTES", async () => {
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
          headers: { "Content-Type": "application/json" },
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
      req.on("error", () => {
        // Expected if socket closes right after 413 flush while writing trailing bytes
      });
      req.on("timeout", () => reject(new Error("Timed out waiting for 413")));
      req.end(oversizedPayload);
    });

    expect(res.status).toBe(413);
    expect(JSON.parse(res.body)).toEqual({ ok: false, error: "Payload too large" });
  });
});
