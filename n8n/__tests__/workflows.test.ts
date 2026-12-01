import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { signCanonicalPayload, verifySignedRequest } from "../../convex/lib/hmac";

type WorkflowNode = {
  name: string;
  type: string;
  parameters?: Record<string, unknown>;
  credentials?: Record<string, { name?: string }>;
  onError?: string;
  retryOnFail?: boolean;
  maxTries?: number;
  waitBetweenTries?: number;
};

type WorkflowJson = {
  name: string;
  nodes: WorkflowNode[];
  connections?: Record<
    string,
    {
      main?: Array<Array<{ node: string; type: string; index: number }>>;
    }
  >;
  settings?: {
    errorWorkflow?: string;
    timezone?: string;
  };
};

type N8nBinaryEntry = {
  data?: string;
  id?: string;
  mimeType?: string;
};

type N8nItem = {
  json: Record<string, unknown>;
  binary?: Record<string, N8nBinaryEntry>;
  pairedItem?: { item: number } | Array<{ item: number }>;
};

function loadWorkflow(filename: string): { raw: string; parsed: WorkflowJson } {
  const fullPath = resolve(process.cwd(), "n8n/workflows", filename);
  const raw = readFileSync(fullPath, "utf8");
  return { raw, parsed: JSON.parse(raw) as WorkflowJson };
}

function getNode(workflow: WorkflowJson, name: string): WorkflowNode {
  const node = workflow.nodes.find((candidate) => candidate.name === name);
  if (!node) {
    throw new Error(`Node "${name}" not found in workflow "${workflow.name}"`);
  }
  return node;
}

function getCodeNodeJs(workflow: WorkflowJson, name: string): string {
  const node = getNode(workflow, name);
  if (node.type !== "n8n-nodes-base.code") {
    throw new Error(`Node "${name}" is type "${node.type}", expected n8n-nodes-base.code`);
  }
  const jsCode = node.parameters?.jsCode;
  if (typeof jsCode !== "string") {
    throw new Error(`Node "${name}" is missing parameters.jsCode`);
  }
  return jsCode;
}

type RunCodeOptions = {
  nodeOutputs?: Record<string, N8nItem[]>;
  getBinaryDataBuffer?: (itemIndex: number, propertyName: string) => Promise<Buffer>;
};

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
  ...args: string[]
) => (
  $input: { all: () => N8nItem[]; first: () => N8nItem | undefined },
  $: (nodeName: string) => { all: () => N8nItem[]; first: () => N8nItem | undefined },
) => Promise<N8nItem[]>;

async function runCodeNode(
  jsCode: string,
  inputItems: N8nItem[],
  options: RunCodeOptions = {},
): Promise<N8nItem[]> {
  const nodeOutputs = options.nodeOutputs ?? {};
  const defaultGetBinaryDataBuffer = async (
    itemIndex: number,
    propertyName: string,
  ): Promise<Buffer> => {
    const entry = inputItems[itemIndex]?.binary?.[propertyName];
    if (!entry?.data) {
      throw new Error(`Missing inline binary data for item ${itemIndex}.${propertyName}`);
    }
    return Buffer.from(entry.data, "base64");
  };

  const context = {
    helpers: {
      getBinaryDataBuffer: options.getBinaryDataBuffer ?? defaultGetBinaryDataBuffer,
    },
  };

  const inputApi = {
    all: () => inputItems,
    first: () => inputItems[0],
  };

  const nodeLookup = (nodeName: string) => {
    const outputs = nodeOutputs[nodeName] ?? [];
    return {
      all: () => outputs,
      first: () => outputs[0],
    };
  };

  const fn = new AsyncFunction("$input", "$", jsCode);
  return await fn.call(context, inputApi, nodeLookup);
}

function simulateCryptoHmacNode(
  items: N8nItem[],
  secret: string,
  valueField: string,
  dataPropertyName: string,
): N8nItem[] {
  return items.map((item) => {
    const value = String(item.json[valueField] ?? "");
    const digest = createHmac("sha256", secret).update(value, "utf8").digest("hex");
    return {
      ...item,
      json: {
        ...item.json,
        [dataPropertyName]: digest,
      },
    };
  });
}

describe("n8n workflow JSONs — cross-layer HMAC & runtime contract", () => {
  const INBOUND_SECRET = "11".repeat(32);
  const OUTBOUND_SECRET = "22".repeat(32);

  it("never embeds require('crypto') or hardcoded secrets in any exported workflow", () => {
    for (const filename of [
      "lendloop-loan-notifications.json",
      "lendloop-overdue-reminders.json",
      "lendloop-error-handler.json",
    ]) {
      const { raw } = loadWorkflow(filename);
      expect(raw).not.toMatch(/require\s*\(\s*['"]crypto['"]\s*\)/);
      expect(raw).not.toContain(INBOUND_SECRET);
      expect(raw).not.toContain(OUTBOUND_SECRET);
    }
  });

  describe("lendloop-loan-notifications.json", () => {
    const { parsed: workflow } = loadWorkflow("lendloop-loan-notifications.json");
    const prepareCode = getCodeNodeJs(workflow, "Prepare Verification");
    const verifyCode = getCodeNodeJs(workflow, "Verify Signature Constant-Time");
    const formatCode = getCodeNodeJs(workflow, "Format Minimal Notification");

    it("enforces rawBody, responseNode, retry settings, first() pairing, and errorWorkflow", () => {
      const webhook = getNode(workflow, "Webhook");
      expect(webhook.parameters?.responseMode).toBe("responseNode");
      expect((webhook.parameters?.options as Record<string, unknown>)?.rawBody).toBe(true);

      const respond200 = getNode(workflow, "Respond 200 OK");
      expect(String(respond200.parameters?.responseBody)).toContain(".first().json.eventId");

      const sendNotification = getNode(workflow, "Send Notification");
      expect(sendNotification.retryOnFail).toBe(true);
      expect(sendNotification.maxTries).toBe(3);
      expect(sendNotification.waitBetweenTries).toBe(500);
      expect((sendNotification.parameters?.options as Record<string, unknown>)?.timeout).toBe(2500);
      expect(String(sendNotification.parameters?.url)).toContain(
        "($env.LENDLOOP_NOTIFICATION_SINK_URL || 'http://notification-sink:4000/notify').trim()",
      );

      expect(workflow.settings?.errorWorkflow).toBe("LendLoop Error Handler");
    });

    it("verifies a valid Convex-signed webhook and formats a minimized notification with occurredAt and pairedItem", async () => {
      const payload = {
        eventId: "evt_123",
        idempotencyKey: "loan_1:request_created",
        eventType: "request_created",
        loanId: "loan_1",
        toolName: "Cordless Drill",
        startDate: "2026-12-01",
        endDate: "2026-12-03",
        recipientRole: "owner",
        recipientDisplayName: "Alice",
        recipientEmail: "alice@example.com",
        actorDisplayName: "Bob",
        occurredAt: "2026-12-01T10:00:00.000Z",
      };
      const rawBody = JSON.stringify(payload);
      const ts = String(Math.floor(Date.now() / 1000));
      const signature = await signCanonicalPayload(
        INBOUND_SECRET,
        ts,
        "POST",
        "/webhook/lendloop-loan-events",
        rawBody,
      );

      const webhookItems: N8nItem[] = [
        {
          json: {
            headers: {
              "x-lendloop-timestamp": ts,
              "x-lendloop-signature": signature,
            },
            body: payload,
          },
          binary: {
            data: {
              data: Buffer.from(rawBody, "utf8").toString("base64"),
              mimeType: "application/json",
            },
          },
        },
      ];

      const prepared = await runCodeNode(prepareCode, webhookItems);
      const cryptoOut = simulateCryptoHmacNode(
        prepared,
        INBOUND_SECRET,
        "canonicalString",
        "expectedSignature",
      );
      const verified = await runCodeNode(verifyCode, cryptoOut);

      expect(verified).toHaveLength(1);
      expect(verified[0].json.isAuthorized).toBe(true);
      expect(verified[0].json.reason).toBe("ok");
      expect(verified[0].pairedItem).toEqual({ item: 0 });

      const formatted = await runCodeNode(formatCode, verified);
      expect(formatted).toHaveLength(1);
      expect(formatted[0].pairedItem).toEqual({ item: 0 });
      expect(formatted[0].json).toMatchObject({
        eventId: "evt_123",
        eventType: "request_created",
        loanId: "loan_1",
        toolName: "Cordless Drill",
        recipientRole: "owner",
        occurredAt: "2026-12-01T10:00:00.000Z",
        subject: "New borrow request: Cordless Drill",
        channel: "notification",
      });
    });

    it("supports filesystem binary mode via getBinaryDataBuffer and mixed-case headers", async () => {
      const payload = {
        eventId: "evt_fs",
        idempotencyKey: "loan_2:request_approved",
        eventType: "request_approved",
        loanId: "loan_2",
        toolName: "Pressure Washer",
        startDate: "2026-12-04",
        endDate: "2026-12-05",
        recipientRole: "borrower",
        recipientDisplayName: "Bob",
        recipientEmail: "bob@example.com",
        actorDisplayName: "Alice",
      };
      const rawBody = JSON.stringify(payload);
      const ts = String(Math.floor(Date.now() / 1000));
      const signature = await signCanonicalPayload(
        INBOUND_SECRET,
        ts,
        "POST",
        "/webhook/lendloop-loan-events",
        rawBody,
      );

      const webhookItems: N8nItem[] = [
        {
          json: {
            headers: {
              "X-LendLoop-Timestamp": ts,
              "X-LendLoop-Signature": signature.toUpperCase(),
            },
            body: payload,
          },
          binary: {
            data: {
              id: "filesystem-blob-001",
              mimeType: "application/json",
            },
          },
        },
      ];

      const prepared = await runCodeNode(prepareCode, webhookItems, {
        getBinaryDataBuffer: async () => Buffer.from(rawBody, "utf8"),
      });
      const cryptoOut = simulateCryptoHmacNode(
        prepared,
        INBOUND_SECRET,
        "canonicalString",
        "expectedSignature",
      );
      const verified = await runCodeNode(verifyCode, cryptoOut);

      expect(verified[0].json.isAuthorized).toBe(true);
      expect(verified[0].json.reason).toBe("ok");
    });

    it("rejects tampered payloads with isAuthorized: false and invalid_signature", async () => {
      const originalBody = JSON.stringify({ eventId: "evt_1", toolName: "Drill" });
      const tamperedBody = JSON.stringify({ eventId: "evt_1", toolName: "Chainsaw" });
      const ts = String(Math.floor(Date.now() / 1000));
      const signature = await signCanonicalPayload(
        INBOUND_SECRET,
        ts,
        "POST",
        "/webhook/lendloop-loan-events",
        originalBody,
      );

      const webhookItems: N8nItem[] = [
        {
          json: {
            headers: {
              "x-lendloop-timestamp": ts,
              "x-lendloop-signature": signature,
            },
          },
          binary: {
            data: {
              data: Buffer.from(tamperedBody, "utf8").toString("base64"),
            },
          },
        },
      ];

      const prepared = await runCodeNode(prepareCode, webhookItems);
      const cryptoOut = simulateCryptoHmacNode(
        prepared,
        INBOUND_SECRET,
        "canonicalString",
        "expectedSignature",
      );
      const verified = await runCodeNode(verifyCode, cryptoOut);

      expect(verified[0].json.isAuthorized).toBe(false);
      expect(verified[0].json.reason).toBe("invalid_signature");
      expect(verified[0].json.payload).toBeNull();
    });

    it("rejects timestamps outside the 300s replay window (stale and future)", async () => {
      const body = JSON.stringify({ eventId: "evt_old" });
      for (const offsetSec of [-301, 301]) {
        const skewedTs = String(Math.floor(Date.now() / 1000) + offsetSec);
        const signature = await signCanonicalPayload(
          INBOUND_SECRET,
          skewedTs,
          "POST",
          "/webhook/lendloop-loan-events",
          body,
        );

        const prepared = await runCodeNode(prepareCode, [
          {
            json: {
              headers: {
                "x-lendloop-timestamp": skewedTs,
                "x-lendloop-signature": signature,
              },
            },
            binary: {
              data: {
                data: Buffer.from(body, "utf8").toString("base64"),
              },
            },
          },
        ]);
        const cryptoOut = simulateCryptoHmacNode(
          prepared,
          INBOUND_SECRET,
          "canonicalString",
          "expectedSignature",
        );
        const verified = await runCodeNode(verifyCode, cryptoOut);

        expect(verified[0].json.isAuthorized).toBe(false);
        expect(verified[0].json.reason).toBe("timestamp_out_of_window");
      }
    });
  });

  describe("lendloop-overdue-reminders.json", () => {
    const { parsed: workflow } = loadWorkflow("lendloop-overdue-reminders.json");
    const prepareGetCode = getCodeNodeJs(workflow, "Prepare Signed GET");
    const splitLoansCode = getCodeNodeJs(workflow, "Split Overdue Loans");
    const prepareWriteBackCode = getCodeNodeJs(workflow, "Prepare Write-Back Payload");

    it("guards $env URLs, wires continueErrorOutput item error branches, and links errorWorkflow", () => {
      const fetchNode = getNode(workflow, "Fetch Overdue Loans");
      const sendNode = getNode(workflow, "Send Overdue Reminder");
      const recordNode = getNode(workflow, "Record Overdue Reminder");
      const reportErrorNode = getNode(workflow, "Report Item Error to Convex");
      const signItemErrorNode = getNode(workflow, "Sign Item Error HMAC");

      expect(String(fetchNode.parameters?.url)).toContain("($env.LENDLOOP_CONVEX_SITE_URL || '')");
      expect((fetchNode.parameters?.options as Record<string, unknown>)?.timeout).toBe(5000);
      expect(String(recordNode.parameters?.url)).toContain("($env.LENDLOOP_CONVEX_SITE_URL || '')");
      expect((recordNode.parameters?.options as Record<string, unknown>)?.timeout).toBe(5000);
      expect(String(reportErrorNode.parameters?.url)).toContain(
        "($env.LENDLOOP_CONVEX_SITE_URL || '')",
      );
      expect(reportErrorNode.parameters?.contentType).toBe("raw");
      expect(reportErrorNode.parameters?.rawContentType).toBe("application/json");
      expect(signItemErrorNode.credentials?.crypto?.name).toBe("LendLoop Outbound HMAC");

      expect(String(sendNode.parameters?.url)).toContain(
        "($env.LENDLOOP_NOTIFICATION_SINK_URL || 'http://notification-sink:4000/notify').trim()",
      );
      expect((sendNode.parameters?.options as Record<string, unknown>)?.timeout).toBe(5000);
      expect(sendNode.onError).toBe("continueErrorOutput");
      expect(recordNode.onError).toBe("continueErrorOutput");

      const sendMain = workflow.connections?.["Send Overdue Reminder"]?.main ?? [];
      expect(sendMain).toHaveLength(2);
      expect(sendMain[0]?.[0]?.node).toBe("Prepare Write-Back Payload");
      expect(sendMain[1]?.[0]?.node).toBe("Sanitize Item Error");

      const recordMain = workflow.connections?.["Record Overdue Reminder"]?.main ?? [];
      expect(recordMain).toHaveLength(2);
      expect(recordMain[0]).toEqual([]);
      expect(recordMain[1]?.[0]?.node).toBe("Sanitize Item Error");

      const sanitizeMain = workflow.connections?.["Sanitize Item Error"]?.main ?? [];
      expect(sanitizeMain[0]?.[0]?.node).toBe("Sign Item Error HMAC");
      const signErrMain = workflow.connections?.["Sign Item Error HMAC"]?.main ?? [];
      expect(signErrMain[0]?.[0]?.node).toBe("Report Item Error to Convex");

      expect(workflow.settings?.errorWorkflow).toBe("LendLoop Error Handler");
    });

    it("sanitizes per-item delivery and write-back errors and signs POST /api/n8n/automation-error", async () => {
      const sanitizeItemErrorCode = getCodeNodeJs(workflow, "Sanitize Item Error");
      const hex64 = "f".repeat(64);
      const splitLoans: N8nItem[] = [
        { json: { loanId: "loan_fail_1", toolName: "Saw", utcDay: "2026-12-01" } },
      ];

      const errItems: N8nItem[] = [
        {
          json: {
            error: {
              message: `Sink timeout Bearer secret.jwt X-LendLoop-Signature=${hex64} ` + "x".repeat(220),
            },
          },
          pairedItem: { item: 0 },
        },
        {
          json: {
            bodyString: JSON.stringify({ loanId: "loan_fail_2" }),
            error: { message: "Convex write-back 503 token=abc123" },
          },
          pairedItem: { item: 1 },
        },
      ];

      const prepared = await runCodeNode(sanitizeItemErrorCode, errItems, {
        nodeOutputs: { "Split Overdue Loans": splitLoans },
      });
      expect(prepared).toHaveLength(2);
      expect(prepared[0].pairedItem).toEqual({ item: 0 });
      expect(prepared[1].pairedItem).toEqual({ item: 1 });

      const firstBody = JSON.parse(String(prepared[0].json.bodyString)) as Record<string, string>;
      expect(firstBody.loanId).toBe("loan_fail_1");
      expect(firstBody.workflowName).toBe("LendLoop Overdue Reminders");
      expect(firstBody.errorDetail.length).toBeLessThanOrEqual(200);
      expect(firstBody.errorDetail).not.toContain("secret.jwt");
      expect(firstBody.errorDetail).not.toContain(hex64);

      const secondBody = JSON.parse(String(prepared[1].json.bodyString)) as Record<string, string>;
      expect(secondBody.loanId).toBe("loan_fail_2");
      expect(secondBody.errorDetail).not.toContain("abc123");

      const signed = simulateCryptoHmacNode(prepared, OUTBOUND_SECRET, "canonicalString", "signature");
      for (const item of signed) {
        const check = await verifySignedRequest({
          secret: OUTBOUND_SECRET,
          method: "POST",
          pathname: "/api/n8n/automation-error",
          rawBody: String(item.json.bodyString),
          timestampHeader: String(item.json.ts),
          signatureHeader: String(item.json.signature),
        });
        expect(check).toEqual({ ok: true });
      }
    });

    it("correlates array-form pairedItem on partial failures and prevents missing-loanId key collisions", async () => {
      const sanitizeItemErrorCode = getCodeNodeJs(workflow, "Sanitize Item Error");
      const splitLoans: N8nItem[] = [
        { json: { loanId: "loan_ok_0", toolName: "Drill", utcDay: "2026-12-01" } },
        { json: { loanId: "loan_partial_1", toolName: "Saw", utcDay: "2026-12-01" } },
      ];

      // Loan 0 succeeded, only loan 1 failed -> arrives at idx=0 with array-form pairedItem: [{ item: 1 }]
      const partialFail = await runCodeNode(
        sanitizeItemErrorCode,
        [
          {
            json: { error: { message: "502 Bad Gateway from sink" } },
            pairedItem: [{ item: 1 }],
          },
        ],
        { nodeOutputs: { "Split Overdue Loans": splitLoans } },
      );

      expect(partialFail).toHaveLength(1);
      expect(partialFail[0].pairedItem).toEqual({ item: 1 });
      const partialBody = JSON.parse(String(partialFail[0].json.bodyString)) as Record<
        string,
        string
      >;
      expect(partialBody.loanId).toBe("loan_partial_1");

      // Also verify Prepare Write-Back Payload preserves sourceIdx from array-form pairedItem
      const writeBackPartial = await runCodeNode(
        prepareWriteBackCode,
        [{ json: { ok: true }, pairedItem: [{ item: 1 }] }],
        { nodeOutputs: { "Split Overdue Loans": splitLoans } },
      );
      expect(writeBackPartial).toHaveLength(1);
      expect(writeBackPartial[0].pairedItem).toEqual({ item: 1 });
      expect(writeBackPartial[0].json.loanId).toBe("loan_partial_1");

      // Missing loanId at idx=0 from delivery vs writeback stages must not collide
      const deliveryMissing = await runCodeNode(
        sanitizeItemErrorCode,
        [{ json: { error: { message: "Delivery failed" } } }],
        { nodeOutputs: { "Split Overdue Loans": [] } },
      );
      const writebackMissing = await runCodeNode(
        sanitizeItemErrorCode,
        [{ json: { bodyString: "not-json", error: { message: "Writeback failed" } } }],
        { nodeOutputs: { "Split Overdue Loans": [] } },
      );
      expect(deliveryMissing[0].json.idempotencyKey).not.toBe(
        writebackMissing[0].json.idempotencyKey,
      );
    });

    it("produces a GET signature accepted by Convex verifySignedRequest", async () => {
      const prepared = await runCodeNode(prepareGetCode, [{ json: {} }]);
      const signed = simulateCryptoHmacNode(prepared, OUTBOUND_SECRET, "canonicalString", "signature");

      const check = await verifySignedRequest({
        secret: OUTBOUND_SECRET,
        method: "GET",
        pathname: "/api/n8n/overdue-loans",
        rawBody: "",
        timestampHeader: String(signed[0].json.ts),
        signatureHeader: String(signed[0].json.signature),
      });

      expect(check).toEqual({ ok: true });
    });

    it("handles 0 overdue loans cleanly and emits deterministic write-back POSTs for 2 loans", async () => {
      const emptyOut = await runCodeNode(splitLoansCode, [
        { json: { utcDay: "2026-11-30", loans: [] } },
      ]);
      expect(emptyOut).toEqual([]);

      const splitOut = await runCodeNode(splitLoansCode, [
        {
          json: {
            utcDay: "2026-11-30",
            loans: [
              {
                loanId: "loan_a",
                toolName: "Ladder",
                endDate: "2026-11-28",
                daysOverdue: 2,
                borrowerDisplayName: "Bob",
                borrowerEmail: "bob@example.com",
              },
              {
                loanId: "loan_b",
                toolName: "Mower",
                endDate: "2026-11-25",
                daysOverdue: 5,
                borrowerDisplayName: "Cara",
                borrowerEmail: null,
              },
            ],
          },
        },
      ]);

      expect(splitOut).toHaveLength(2);
      expect(splitOut[0].json.idempotencyKey).toBe("overdue:loan_a:2026-11-30");
      expect(splitOut[1].json.idempotencyKey).toBe("overdue:loan_b:2026-11-30");

      const simulatedSinkResponses: N8nItem[] = splitOut.map((_, idx) => ({
        json: { ok: true, received: true },
        pairedItem: { item: idx },
      }));

      const writeBackPrepared = await runCodeNode(prepareWriteBackCode, simulatedSinkResponses, {
        nodeOutputs: { "Split Overdue Loans": splitOut },
      });
      const writeBackSigned = simulateCryptoHmacNode(
        writeBackPrepared,
        OUTBOUND_SECRET,
        "canonicalString",
        "signature",
      );

      expect(writeBackSigned).toHaveLength(2);
      for (const item of writeBackSigned) {
        const bodyString = String(item.json.bodyString);
        const parsedBody = JSON.parse(bodyString) as Record<string, unknown>;
        expect(String(parsedBody.idempotencyKey)).toMatch(/^overdue:loan_[ab]:2026-11-30$/);

        const check = await verifySignedRequest({
          secret: OUTBOUND_SECRET,
          method: "POST",
          pathname: "/api/n8n/overdue-reminders",
          rawBody: bodyString,
          timestampHeader: String(item.json.ts),
          signatureHeader: String(item.json.signature),
        });
        expect(check).toEqual({ ok: true });
      }
    });
  });

  describe("lendloop-error-handler.json", () => {
    const { parsed: workflow } = loadWorkflow("lendloop-error-handler.json");
    const sanitizeCode = getCodeNodeJs(workflow, "Sanitize Error Payload");

    it("sanitizes secrets, caps lengths <= 200 chars, avoids unknown executionId collisions, and signs validly", async () => {
      const hexDigest = "a".repeat(64);
      const dirtyMessage =
        `Auth failed Bearer super.secret.jwt X-LendLoop-Signature: ${hexDigest} ` +
        `X-LendLoop-Timestamp=1764531600 token=my_secret_token ` +
        "z".repeat(220);

      const prepared = await runCodeNode(sanitizeCode, [
        {
          json: {
            workflow: { name: "LendLoop Loan Notifications" },
            execution: {
              loanId: "loan_ctx_99",
              lastNodeExecuted: "Send Notification",
              error: { message: dirtyMessage },
            },
          },
        },
      ]);

      expect(prepared).toHaveLength(1);
      expect(prepared[0].pairedItem).toEqual({ item: 0 });

      const bodyString = String(prepared[0].json.bodyString);
      const bodyObj = JSON.parse(bodyString) as Record<string, string>;

      expect(bodyObj.loanId).toBe("loan_ctx_99");
      expect(bodyObj.errorMessage.length).toBeLessThanOrEqual(200);
      expect(bodyObj.summary.length).toBeLessThanOrEqual(200);
      expect(bodyObj.errorMessage).not.toContain("super.secret.jwt");
      expect(bodyObj.errorMessage).not.toContain(hexDigest);
      expect(bodyObj.errorMessage).not.toContain("my_secret_token");
      expect(bodyObj.errorMessage).not.toContain("1764531600");
      expect(bodyObj.idempotencyKey).toMatch(
        /^automation_failed:LendLoop Loan Notifications:unknown:\d+$/,
      );

      const signed = simulateCryptoHmacNode(prepared, OUTBOUND_SECRET, "canonicalString", "signature");
      const check = await verifySignedRequest({
        secret: OUTBOUND_SECRET,
        method: "POST",
        pathname: "/api/n8n/automation-error",
        rawBody: bodyString,
        timestampHeader: String(signed[0].json.ts),
        signatureHeader: String(signed[0].json.signature),
      });
      expect(check).toEqual({ ok: true });
    });
  });
});
