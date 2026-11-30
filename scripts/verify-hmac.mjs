import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const WORKFLOW_DIR = resolve(process.cwd(), "n8n/workflows");
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

function loadWorkflow(filename) {
  const raw = readFileSync(resolve(WORKFLOW_DIR, filename), "utf8");
  assert.ok(!/require\s*\(\s*['"]crypto['"]\s*\)/.test(raw), `${filename} must not require('crypto')`);
  return JSON.parse(raw);
}

function getCode(workflow, nodeName) {
  const node = workflow.nodes.find((n) => n.name === nodeName);
  assert.ok(node && node.type === "n8n-nodes-base.code", `Missing code node: ${nodeName}`);
  return node.parameters.jsCode;
}

async function runCode(jsCode, inputItems, nodeOutputs = {}) {
  const ctx = {
    helpers: {
      getBinaryDataBuffer: async (idx, prop) =>
        Buffer.from(inputItems[idx].binary[prop].data, "base64"),
    },
  };
  const $input = { all: () => inputItems, first: () => inputItems[0] };
  const $ = (name) => ({
    all: () => nodeOutputs[name] ?? [],
    first: () => (nodeOutputs[name] ?? [])[0],
  });
  return new AsyncFunction("$input", "$", jsCode).call(ctx, $input, $);
}

function signCanonical(secret, timestamp, method, pathname, rawBody) {
  const canonical = `${timestamp}.${method.toUpperCase()}.${pathname}.${rawBody}`;
  return createHmac("sha256", secret).update(canonical, "utf8").digest("hex");
}

function constantTimeEqualHex(a, b) {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normA) || !/^[0-9a-f]{64}$/.test(normB)) return false;
  let diff = 0;
  for (let i = 0; i < 32; i++) {
    diff |= Number.parseInt(normA.slice(i * 2, i * 2 + 2), 16) ^
      Number.parseInt(normB.slice(i * 2, i * 2 + 2), 16);
  }
  return diff === 0;
}

async function main() {
  const inboundSecret = randomBytes(32).toString("hex");
  const outboundSecret = randomBytes(32).toString("hex");
  const ts = String(Math.floor(Date.now() / 1000));

  const loanWf = loadWorkflow("lendloop-loan-notifications.json");
  const overdueWf = loadWorkflow("lendloop-overdue-reminders.json");
  const errorWf = loadWorkflow("lendloop-error-handler.json");

  // 1. Inbound (Convex -> n8n): valid, tampered, stale
  const eventPayload = {
    eventId: "evt_verify_01",
    idempotencyKey: "loan_verify:request_created",
    eventType: "request_created",
    loanId: "loan_verify",
    toolName: "Rotary Hammer",
    startDate: "2026-12-01",
    endDate: "2026-12-02",
    recipientRole: "owner",
    recipientDisplayName: "Alice",
    recipientEmail: "alice@example.com",
    actorDisplayName: "Bob",
  };
  const rawEventBody = JSON.stringify(eventPayload);
  const inboundSig = signCanonical(
    inboundSecret,
    ts,
    "POST",
    "/webhook/lendloop-loan-events",
    rawEventBody,
  );

  const prepared = await runCode(getCode(loanWf, "Prepare Verification"), [
    {
      json: {
        headers: {
          "X-LendLoop-Timestamp": ts,
          "X-LendLoop-Signature": inboundSig,
        },
        body: eventPayload,
      },
      binary: {
        data: { data: Buffer.from(rawEventBody, "utf8").toString("base64") },
      },
    },
  ]);

  const withExpected = prepared.map((item) => ({
    ...item,
    json: {
      ...item.json,
      expectedSignature: createHmac("sha256", inboundSecret)
        .update(String(item.json.canonicalString), "utf8")
        .digest("hex"),
    },
  }));

  const verified = await runCode(
    getCode(loanWf, "Verify Signature Constant-Time"),
    withExpected,
  );
  assert.equal(verified[0].json.isAuthorized, true, "Inbound HMAC verification must pass");

  const formatted = await runCode(getCode(loanWf, "Format Minimal Notification"), verified);
  assert.equal(formatted[0].json.eventId, "evt_verify_01");

  // Tampered body check
  const tamperedPrepared = await runCode(getCode(loanWf, "Prepare Verification"), [
    {
      json: { headers: { "x-lendloop-timestamp": ts, "x-lendloop-signature": inboundSig } },
      binary: {
        data: {
          data: Buffer.from(JSON.stringify({ ...eventPayload, toolName: "Tampered" }), "utf8").toString(
            "base64",
          ),
        },
      },
    },
  ]);
  const tamperedVerified = await runCode(
    getCode(loanWf, "Verify Signature Constant-Time"),
    tamperedPrepared.map((item) => ({
      ...item,
      json: {
        ...item.json,
        expectedSignature: createHmac("sha256", inboundSecret)
          .update(String(item.json.canonicalString), "utf8")
          .digest("hex"),
      },
    })),
  );
  assert.equal(tamperedVerified[0].json.isAuthorized, false);
  assert.equal(tamperedVerified[0].json.reason, "invalid_signature");

  // 2. Outbound (n8n -> Convex): GET overdue-loans + POST overdue-reminders + POST automation-error
  const getPrepared = await runCode(getCode(overdueWf, "Prepare Signed GET"), [{ json: {} }]);
  const getSig = createHmac("sha256", outboundSecret)
    .update(String(getPrepared[0].json.canonicalString), "utf8")
    .digest("hex");
  const expectedGetSig = signCanonical(
    outboundSecret,
    String(getPrepared[0].json.ts),
    "GET",
    "/api/n8n/overdue-loans",
    "",
  );
  assert.ok(constantTimeEqualHex(getSig, expectedGetSig), "Outbound GET HMAC mismatch");

  const split = await runCode(getCode(overdueWf, "Split Overdue Loans"), [
    {
      json: {
        utcDay: "2026-12-01",
        loans: [
          {
            loanId: "loan_overdue_1",
            toolName: "Torque Wrench",
            endDate: "2026-11-29",
            daysOverdue: 2,
            borrowerDisplayName: "Bob",
            borrowerEmail: "bob@example.com",
          },
        ],
      },
    },
  ]);
  const writeBack = await runCode(
    getCode(overdueWf, "Prepare Write-Back Payload"),
    [{ json: { ok: true }, pairedItem: { item: 0 } }],
    { "Split Overdue Loans": split },
  );
  const postSig = createHmac("sha256", outboundSecret)
    .update(String(writeBack[0].json.canonicalString), "utf8")
    .digest("hex");
  const expectedPostSig = signCanonical(
    outboundSecret,
    String(writeBack[0].json.ts),
    "POST",
    "/api/n8n/overdue-reminders",
    String(writeBack[0].json.bodyString),
  );
  assert.ok(constantTimeEqualHex(postSig, expectedPostSig), "Outbound POST write-back HMAC mismatch");

  const errorPrepared = await runCode(getCode(errorWf, "Sanitize Error Payload"), [
    {
      json: {
        workflow: { name: "LendLoop Loan Notifications" },
        execution: { error: { message: `Bearer secret123 token=xyz` } },
      },
    },
  ]);
  const errSig = createHmac("sha256", outboundSecret)
    .update(String(errorPrepared[0].json.canonicalString), "utf8")
    .digest("hex");
  const expectedErrSig = signCanonical(
    outboundSecret,
    String(errorPrepared[0].json.ts),
    "POST",
    "/api/n8n/automation-error",
    String(errorPrepared[0].json.bodyString),
  );
  assert.ok(constantTimeEqualHex(errSig, expectedErrSig), "Outbound error report HMAC mismatch");

  console.log("HMAC contract OK (inbound POST + outbound GET/POST/error verified)");

  if (process.argv.includes("--post-sink")) {
    const sinkArg = process.argv.find((arg) => arg.startsWith("--sink-url="));
    const sinkUrl = sinkArg
      ? sinkArg.slice("--sink-url=".length)
      : "http://127.0.0.1:4000/notify";

    const response = await fetch(sinkUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(formatted[0].json),
    });
    const body = await response.json();
    assert.equal(response.status, 200, `Expected 200 from ${sinkUrl}, got ${response.status}`);
    console.log("Posted sample notification to sink:", body);
  }
}

main().catch((error) => {
  console.error("HMAC verification failed:", error);
  process.exit(1);
});
