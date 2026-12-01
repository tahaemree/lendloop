/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  daysBetweenUTC,
  getTodayUTC,
  isValidIsoDate,
  rangesOverlap,
} from "../lib/dates";
import {
  constantTimeEqualHex,
  signCanonicalPayload,
  verifySignedRequest,
} from "../lib/hmac";
import { sanitizeLogText } from "../lib/sanitize";
import {
  LOAN_VALIDATION_LIMITS,
  TOOL_VALIDATION_LIMITS,
  validateBorrowDatesInput,
  validateLoanNoteInput,
  validateToolInput,
} from "../lib/validation";
import schema from "../schema";

const modules = import.meta.glob([
  "../**/*.ts",
  "../**/*.js",
  "!../**/*.test.ts",
  "!../**/__tests__/**",
]);

function addDaysUTC(isoDate: string, offsetDays: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`) + offsetDays * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

async function signHttpHeaders(
  secret: string,
  method: string,
  pathname: string,
  rawBody: string,
  timestampSec = Math.floor(Date.now() / 1000),
): Promise<Record<string, string>> {
  const ts = String(timestampSec);
  const sig = await signCanonicalPayload(secret, ts, method, pathname, rawBody);
  return {
    "X-LendLoop-Timestamp": ts,
    "X-LendLoop-Signature": sig,
  };
}

describe("Pure helpers: dates, HMAC, sanitize", () => {
  it("validates ISO dates, overlap logic, and UTC day diffs", () => {
    expect(isValidIsoDate("2026-03-15")).toBe(true);
    expect(isValidIsoDate("2024-02-29")).toBe(true);
    expect(isValidIsoDate("2026-02-29")).toBe(false);
    expect(isValidIsoDate("2026-02-30")).toBe(false);
    expect(isValidIsoDate("2026-13-01")).toBe(false);
    expect(isValidIsoDate("2026-3-1")).toBe(false);

    expect(
      rangesOverlap("2026-05-01", "2026-05-03", "2026-05-03", "2026-05-05"),
    ).toBe(true);
    expect(
      rangesOverlap("2026-05-01", "2026-05-02", "2026-05-03", "2026-05-05"),
    ).toBe(false);
    expect(
      rangesOverlap("2026-05-01", "2026-05-10", "2026-05-03", "2026-05-05"),
    ).toBe(true);

    expect(daysBetweenUTC("2026-05-01", "2026-05-05")).toBe(4);
    expect(daysBetweenUTC("2026-05-05", "2026-05-05")).toBe(0);
    expect(daysBetweenUTC("2026-05-05", "2026-05-01")).toBe(-4);
  });

  it("signs canonical payloads and enforces 300s replay window", async () => {
    const secret = "super-secret-hmac-key";
    const nowSec = 1_770_000_000;
    const body = JSON.stringify({ hello: "world" });

    const sig = await signCanonicalPayload(
      secret,
      nowSec,
      "post",
      "/api/n8n/overdue-reminders",
      body,
    );
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
    expect(constantTimeEqualHex(sig, sig)).toBe(true);
    expect(constantTimeEqualHex(sig, "0".repeat(64))).toBe(false);
    expect(constantTimeEqualHex(sig, "short")).toBe(false);

    const valid = await verifySignedRequest({
      secret,
      method: "POST",
      pathname: "/api/n8n/overdue-reminders",
      rawBody: body,
      timestampHeader: String(nowSec),
      signatureHeader: sig,
      nowSec,
    });
    expect(valid).toEqual({ ok: true });

    const boundaryValid = await verifySignedRequest({
      secret,
      method: "POST",
      pathname: "/api/n8n/overdue-reminders",
      rawBody: body,
      timestampHeader: String(nowSec - 300),
      signatureHeader: await signCanonicalPayload(
        secret,
        nowSec - 300,
        "POST",
        "/api/n8n/overdue-reminders",
        body,
      ),
      nowSec,
    });
    expect(boundaryValid).toEqual({ ok: true });

    const expired = await verifySignedRequest({
      secret,
      method: "POST",
      pathname: "/api/n8n/overdue-reminders",
      rawBody: body,
      timestampHeader: String(nowSec - 301),
      signatureHeader: await signCanonicalPayload(
        secret,
        nowSec - 301,
        "POST",
        "/api/n8n/overdue-reminders",
        body,
      ),
      nowSec,
    });
    expect(expired).toEqual({ ok: false, reason: "timestamp_out_of_window" });

    const futureReplay = await verifySignedRequest({
      secret,
      method: "POST",
      pathname: "/api/n8n/overdue-reminders",
      rawBody: body,
      timestampHeader: String(nowSec + 301),
      signatureHeader: await signCanonicalPayload(
        secret,
        nowSec + 301,
        "POST",
        "/api/n8n/overdue-reminders",
        body,
      ),
      nowSec,
    });
    expect(futureReplay).toEqual({
      ok: false,
      reason: "timestamp_out_of_window",
    });

    const tamperedBody = await verifySignedRequest({
      secret,
      method: "POST",
      pathname: "/api/n8n/overdue-reminders",
      rawBody: JSON.stringify({ hello: "tampered" }),
      timestampHeader: String(nowSec),
      signatureHeader: sig,
      nowSec,
    });
    expect(tamperedBody).toEqual({ ok: false, reason: "invalid_signature" });
  });

  it("sanitizes secrets, HMAC headers, 64-char hex digests, and caps error text to 200 chars", () => {
    const hex64 = "a1b2c3d4".repeat(8);
    const dirty = `Failed with Bearer abc.def+ghi/jkl=12~3 X-LendLoop-Signature: ${hex64} X-LendLoop-Timestamp=1770000000 api_key: secret_val_99 token=secret123 ${hex64} ${"x".repeat(300)}`;
    const clean = sanitizeLogText(dirty);
    expect(clean.length).toBeLessThanOrEqual(200);
    expect(clean).not.toContain("abc.def+ghi/jkl=12~3");
    expect(clean).not.toContain("secret123");
    expect(clean).not.toContain("secret_val_99");
    expect(clean).not.toContain("1770000000");
    expect(clean).not.toContain(hex64);
    expect(clean).toContain("Bearer [REDACTED]");
    expect(clean).toContain("X-LendLoop-Signature: [REDACTED]");
    expect(clean).toContain("X-LendLoop-Timestamp=[REDACTED]");
    expect(clean).toContain("api_key: [REDACTED]");
    expect(clean).toContain("token=[REDACTED]");
    expect(clean).toContain("[HEX64_REDACTED]");
  });
});

describe("LendLoop Convex backend", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.ADMIN_CLERK_USER_IDS;
    delete process.env.ADMIN_EMAILS;
    delete process.env.N8N_LOAN_WEBHOOK_URL;
    delete process.env.CONVEX_TO_N8N_HMAC_SECRET;
    process.env.N8N_TO_CONVEX_HMAC_SECRET = "test-n8n-to-convex-secret";
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    process.env = { ...originalEnv };
  });

  async function setupUsers(t: ReturnType<typeof convexTest>) {
    process.env.ADMIN_CLERK_USER_IDS = "clerk_admin_1";

    const alice = t.withIdentity({
      subject: "clerk_alice",
      name: "Alice Lender",
      email: "alice@example.com",
      emailVerified: true,
    });
    const bob = t.withIdentity({
      subject: "clerk_bob",
      givenName: "Bob",
      email: "bob@example.com",
      emailVerified: true,
    });
    const carol = t.withIdentity({
      subject: "clerk_carol",
      email: "carol@example.com",
      emailVerified: true,
    });
    const admin = t.withIdentity({
      subject: "clerk_admin_1",
      name: "Admin Mod",
      email: "admin@example.com",
      emailVerified: true,
    });

    const aliceId = await alice.mutation(api.users.syncCurrentUser, {});
    const bobId = await bob.mutation(api.users.syncCurrentUser, {});
    const carolId = await carol.mutation(api.users.syncCurrentUser, {});
    const adminId = await admin.mutation(api.users.syncCurrentUser, {});

    return {
      alice,
      bob,
      carol,
      admin,
      aliceId,
      bobId,
      carolId,
      adminId,
    };
  }

  it("1. Public privacy: listPublicAvailable excludes borrowed/deleted tools and exposes strictly { _id, name, category }", async () => {
    const t = convexTest(schema, modules);
    const { alice, bob, aliceId, bobId } = await setupUsers(t);
    const today = getTodayUTC();

    const availableToolId = await alice.mutation(api.tools.create, {
      name: "Cordless Drill",
      category: "power_tools",
      condition: "like_new",
      description: "18V brushless drill with two batteries",
    });

    const borrowedTodayToolId = await alice.mutation(api.tools.create, {
      name: "Pressure Washer",
      category: "garden",
      condition: "good",
      description: "2000 PSI electric washer",
    });

    const futureBookedToolId = await alice.mutation(api.tools.create, {
      name: "Camping Stove",
      category: "camping",
      condition: "fair",
      description: "Two burner propane stove",
    });

    const deletedToolId = await alice.mutation(api.tools.create, {
      name: "Broken Mixer",
      category: "kitchen",
      condition: "fair",
      description: "Should not appear publicly",
    });
    await alice.mutation(api.tools.remove, { toolId: deletedToolId });

    // Borrowed today (approved)
    const todayLoanId = await bob.mutation(api.loans.requestBorrow, {
      toolId: borrowedTodayToolId,
      startDate: today,
      endDate: addDaysUTC(today, 2),
    });
    await alice.mutation(api.loans.approveRequest, { loanId: todayLoanId });

    // Future approved booking (still available today!)
    const futureLoanId = await bob.mutation(api.loans.requestBorrow, {
      toolId: futureBookedToolId,
      startDate: addDaysUTC(today, 3),
      endDate: addDaysUTC(today, 5),
    });
    await alice.mutation(api.loans.approveRequest, { loanId: futureLoanId });

    // Seed an overdue unreturned loan directly in DB on a 5th tool
    const overdueToolId = await alice.mutation(api.tools.create, {
      name: "Tile Saw",
      category: "power_tools",
      condition: "good",
      description: "Wet tile saw",
    });
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("loans", {
        toolId: overdueToolId,
        toolNameSnapshot: "Tile Saw",
        ownerId: aliceId,
        borrowerId: bobId,
        startDate: addDaysUTC(today, -4),
        endDate: addDaysUTC(today, -1),
        status: "approved",
        reminderCount: 0,
        approvedAt: now - 4 * 86_400_000,
        createdAt: now - 4 * 86_400_000,
        updatedAt: now - 4 * 86_400_000,
      });
    });

    // Unauthenticated call
    const publicTools = await t.query(api.tools.listPublicAvailable, {});
    const ids = publicTools.map((tool) => tool._id);

    expect(ids).toContain(availableToolId);
    expect(ids).toContain(futureBookedToolId);
    expect(ids).not.toContain(borrowedTodayToolId);
    expect(ids).not.toContain(deletedToolId);
    expect(ids).not.toContain(overdueToolId);

    for (const item of publicTools) {
      expect(Object.keys(item).sort()).toEqual(["_id", "category", "name"]);
    }

    // Authenticated browse also never leaks owner email or clerkId
    const browse = await bob.query(api.tools.listBrowse, {});
    expect(browse.length).toBeGreaterThan(0);
    for (const item of browse) {
      expect(Object.keys(item.owner).sort()).toEqual([
        "_id",
        "displayName",
        "isTrustedLender",
      ]);
      expect("email" in item.owner).toBe(false);
      expect("clerkId" in item.owner).toBe(false);
    }

    await t.finishAllScheduledFunctions(() => {});
  });

  it("2. Auth & RBAC: enforces unauthenticated checks, owner scoping, admin promotion rules, and admin actions", async () => {
    const t = convexTest(schema, modules);

    expect(await t.query(api.users.me, {})).toBeNull();
    await expect(t.query(api.tools.listBrowse, {})).rejects.toThrow();
    await expect(t.query(api.tools.listMine, {})).rejects.toThrow();
    await expect(
      t.mutation(api.tools.create, {
        name: "Drill",
        category: "power_tools",
        condition: "good",
        description: "Test",
      }),
    ).rejects.toThrow();
    await expect(t.query(api.admin.listUsers, {})).rejects.toThrow();

    // Neighbor fallback + unverified admin email check
    process.env.ADMIN_EMAILS = "spoofed@example.com";
    const unverifiedSpoof = t.withIdentity({
      subject: "clerk_spoof",
      email: "spoofed@example.com",
      emailVerified: false,
    });
    await unverifiedSpoof.mutation(api.users.syncCurrentUser, {});
    const spoofMe = await unverifiedSpoof.query(api.users.me, {});
    expect(spoofMe?.role).toBe("user");

    const neighborNoProfile = t.withIdentity({ subject: "clerk_anon_fields" });
    await neighborNoProfile.mutation(api.users.syncCurrentUser, {});
    const neighborMe = await neighborNoProfile.query(api.users.me, {});
    expect(neighborMe?.displayName).toBe("Neighbor");
    expect(neighborMe?.role).toBe("user");

    const { alice, bob, admin, aliceId } = await setupUsers(t);

    const toolId = await alice.mutation(api.tools.create, {
      name: "Orbital Sander",
      category: "power_tools",
      condition: "good",
      description: "5-inch random orbital sander",
    });

    // User cannot edit or remove someone else's tool
    await expect(
      bob.mutation(api.tools.update, {
        toolId,
        name: "Hacked",
        category: "other",
        condition: "fair",
        description: "Nope",
      }),
    ).rejects.toThrow();
    await expect(bob.mutation(api.tools.remove, { toolId })).rejects.toThrow();

    // User cannot borrow own tool
    const today = getTodayUTC();
    await expect(
      alice.mutation(api.loans.requestBorrow, {
        toolId,
        startDate: today,
        endDate: addDaysUTC(today, 1),
      }),
    ).rejects.toThrow();

    // Bob requests borrow; non-owner cannot approve/decline; non-borrower cannot cancel
    const loanId = await bob.mutation(api.loans.requestBorrow, {
      toolId,
      startDate: today,
      endDate: addDaysUTC(today, 2),
    });
    await expect(
      bob.mutation(api.loans.approveRequest, { loanId }),
    ).rejects.toThrow();
    await expect(
      bob.mutation(api.loans.declineRequest, { loanId }),
    ).rejects.toThrow();
    await expect(
      alice.mutation(api.loans.cancelRequest, { loanId }),
    ).rejects.toThrow();

    // Regular users cannot call admin functions
    await expect(alice.query(api.admin.listUsers, {})).rejects.toThrow();
    await expect(
      alice.mutation(api.admin.setTrustedLender, {
        userId: aliceId,
        isTrustedLender: true,
      }),
    ).rejects.toThrow();
    await expect(alice.query(api.admin.listAllLoans, {})).rejects.toThrow();
    await expect(
      alice.query(api.admin.listAutomationEvents, {}),
    ).rejects.toThrow();

    // Admin marks Alice as Trusted Lender and inspects users without exposing clerkId/email
    await admin.mutation(api.admin.setTrustedLender, {
      userId: aliceId,
      isTrustedLender: true,
    });
    const adminUsers = await admin.query(api.admin.listUsers, {});
    for (const u of adminUsers) {
      expect("clerkId" in u).toBe(false);
      expect("email" in u).toBe(false);
    }
    const browseByBob = await bob.query(api.tools.listBrowse, {});
    const sander = browseByBob.find((item) => item._id === toolId);
    expect(sander?.owner.isTrustedLender).toBe(true);

    // Approve loan -> cannot remove tool while approved; only owner/admin can markReturned
    await alice.mutation(api.loans.approveRequest, { loanId });
    await expect(
      alice.mutation(api.tools.remove, { toolId }),
    ).rejects.toThrow();
    await expect(
      bob.mutation(api.loans.markReturned, { loanId }),
    ).rejects.toThrow();

    // Admin can mark returned and remove any tool
    await admin.mutation(api.loans.markReturned, { loanId });
    const allLoans = await admin.query(api.admin.listAllLoans, {});
    expect(allLoans.find((l) => l._id === loanId)?.status).toBe("returned");

    await admin.mutation(api.tools.remove, { toolId });
    const publicAfterDelete = await t.query(api.tools.listPublicAvailable, {});
    expect(publicAfterDelete.some((p) => p._id === toolId)).toBe(false);

    // internal promoteAdminByClerkId upgrades user
    await t.mutation(internal.users.promoteAdminByClerkId, {
      clerkId: "clerk_bob",
    });
    const bobMe = await bob.query(api.users.me, {});
    expect(bobMe?.role).toBe("admin");

    await t.finishAllScheduledFunctions(() => {});
  });

  it("3. Date validation, overlap prevention, approve race protection, and overdue blocking", async () => {
    const t = convexTest(schema, modules);
    const { alice, bob, carol, aliceId, bobId } = await setupUsers(t);
    const today = getTodayUTC();

    const toolId = await alice.mutation(api.tools.create, {
      name: "Torque Wrench",
      category: "power_tools",
      condition: "like_new",
      description: "1/2 inch drive torque wrench",
    });

    // Invalid date checks
    await expect(
      bob.mutation(api.loans.requestBorrow, {
        toolId,
        startDate: addDaysUTC(today, -1),
        endDate: today,
      }),
    ).rejects.toThrow();
    await expect(
      bob.mutation(api.loans.requestBorrow, {
        toolId,
        startDate: addDaysUTC(today, 3),
        endDate: addDaysUTC(today, 1),
      }),
    ).rejects.toThrow();
    await expect(
      bob.mutation(api.loans.requestBorrow, {
        toolId,
        startDate: today,
        endDate: addDaysUTC(today, 31),
      }),
    ).rejects.toThrow();
    await expect(
      bob.mutation(api.loans.requestBorrow, {
        toolId,
        startDate: "2026-02-30",
        endDate: "2026-02-30",
      }),
    ).rejects.toThrow();

    // Two different borrowers submit overlapping pending requests
    const bobLoanId = await bob.mutation(api.loans.requestBorrow, {
      toolId,
      startDate: addDaysUTC(today, 2),
      endDate: addDaysUTC(today, 5),
    });

    // Same borrower cannot submit overlapping pending request
    await expect(
      bob.mutation(api.loans.requestBorrow, {
        toolId,
        startDate: addDaysUTC(today, 4),
        endDate: addDaysUTC(today, 6),
      }),
    ).rejects.toThrow();

    const carolLoanId = await carol.mutation(api.loans.requestBorrow, {
      toolId,
      startDate: addDaysUTC(today, 4),
      endDate: addDaysUTC(today, 7),
    });

    // Approve Bob -> Carol's overlapping approval must fail
    await alice.mutation(api.loans.approveRequest, { loanId: bobLoanId });
    await expect(
      alice.mutation(api.loans.approveRequest, { loanId: carolLoanId }),
    ).rejects.toThrow();

    // New overlapping request must also fail
    await expect(
      carol.mutation(api.loans.requestBorrow, {
        toolId,
        startDate: addDaysUTC(today, 5),
        endDate: addDaysUTC(today, 8),
      }),
    ).rejects.toThrow();

    // Decline Carol's old request cleanly, then mark Bob's returned
    await alice.mutation(api.loans.declineRequest, { loanId: carolLoanId });
    await alice.mutation(api.loans.markReturned, { loanId: bobLoanId });

    // Overdue unreturned loan blocks availability & new approvals even for future dates
    const tool2Id = await alice.mutation(api.tools.create, {
      name: "Ladder",
      category: "other",
      condition: "good",
      description: "6ft fiberglass step ladder",
    });

    const carolFutureReq = await carol.mutation(api.loans.requestBorrow, {
      toolId: tool2Id,
      startDate: addDaysUTC(today, 1),
      endDate: addDaysUTC(today, 2),
    });

    let overdueLoanId!: Id<"loans">;
    await t.run(async (ctx) => {
      const now = Date.now();
      overdueLoanId = await ctx.db.insert("loans", {
        toolId: tool2Id,
        toolNameSnapshot: "Ladder",
        ownerId: aliceId,
        borrowerId: bobId,
        startDate: addDaysUTC(today, -5),
        endDate: addDaysUTC(today, -1),
        status: "approved",
        reminderCount: 0,
        approvedAt: now - 5 * 86_400_000,
        createdAt: now - 5 * 86_400_000,
        updatedAt: now - 5 * 86_400_000,
      });
    });

    const browseWithOverdue = await carol.query(api.tools.listBrowse, {});
    const ladder = browseWithOverdue.find((item) => item._id === tool2Id);
    expect(ladder?.isAvailableToday).toBe(false);

    // Approving Carol's request while overdue loan is out must fail
    await expect(
      alice.mutation(api.loans.approveRequest, { loanId: carolFutureReq }),
    ).rejects.toThrow();

    // Returning overdue loan restores availability and allows approval
    await alice.mutation(api.loans.markReturned, { loanId: overdueLoanId });
    await alice.mutation(api.loans.approveRequest, { loanId: carolFutureReq });

    await t.finishAllScheduledFunctions(() => {});
  });

  it("4. Outbound webhook signing + unconfigured graceful handling", async () => {
    const t = convexTest(schema, modules);
    const { alice, bob, admin } = await setupUsers(t);
    const today = getTodayUTC();

    const toolId = await alice.mutation(api.tools.create, {
      name: "Tent 4P",
      category: "camping",
      condition: "like_new",
      description: "4-person waterproof tent",
    });

    // Without webhook env configured, scheduled action records failed cleanly without throwing
    const loan1 = await bob.mutation(api.loans.requestBorrow, {
      toolId,
      startDate: today,
      endDate: addDaysUTC(today, 1),
    });
    await t.finishAllScheduledFunctions(() => {});

    const bobReqsUnconfigured = await bob.query(api.loans.listMyRequests, {});
    const req1 = bobReqsUnconfigured.find((r) => r._id === loan1);
    expect(req1?.recentAutomationEvents[0]?.deliveryStatus).toBe("failed");
    expect("errorDetail" in req1!.recentAutomationEvents[0]).toBe(false);

    const aliceIncomingUnconfigured = await alice.query(
      api.loans.listIncomingRequests,
      {},
    );
    const incomingReq1 = aliceIncomingUnconfigured.find((r) => r._id === loan1);
    expect(incomingReq1?.recentAutomationEvents[0]?.deliveryStatus).toBe(
      "failed",
    );
    expect("errorDetail" in incomingReq1!.recentAutomationEvents[0]).toBe(false);

    const adminUnconfiguredEvents = await admin.query(
      api.admin.listAutomationEvents,
      { limit: 10 },
    );
    const adminFailedEvent = adminUnconfiguredEvents.find(
      (e) => e.idempotencyKey === `request_created:${loan1}`,
    );
    expect(adminFailedEvent?.errorDetail).toContain("skipped_unconfigured");

    // With webhook env configured, signs canonical payload and updates deliveryStatus to "sent"
    const webhookSecret = "convex-to-n8n-secret";
    process.env.N8N_LOAN_WEBHOOK_URL = "https://n8n.example.com/webhook/lendloop";
    process.env.CONVEX_TO_N8N_HMAC_SECRET = webhookSecret;

    let capturedRequest: {
      url: string;
      headers: Headers;
      rawBody: string;
    } | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        capturedRequest = {
          url: String(input),
          headers: new Headers(init?.headers),
          rawBody: String(init?.body ?? ""),
        };
        return new Response(JSON.stringify({ received: true }), { status: 200 });
      }),
    );

    await alice.mutation(api.loans.approveRequest, { loanId: loan1 });
    await t.finishAllScheduledFunctions(() => {});

    expect(capturedRequest).not.toBeNull();
    const verified = await verifySignedRequest({
      secret: webhookSecret,
      method: "POST",
      pathname: "/webhook/lendloop",
      rawBody: capturedRequest!.rawBody,
      timestampHeader: capturedRequest!.headers.get("X-LendLoop-Timestamp"),
      signatureHeader: capturedRequest!.headers.get("X-LendLoop-Signature"),
    });
    expect(verified).toEqual({ ok: true });

    const parsedWebhookBody = JSON.parse(capturedRequest!.rawBody);
    expect(parsedWebhookBody).toMatchObject({
      eventType: "request_approved",
      loanId: loan1,
      toolName: "Tent 4P",
      recipientRole: "borrower",
      recipientDisplayName: "Bob",
      recipientEmail: "bob@example.com",
      actorDisplayName: "Alice Lender",
    });

    const events = await admin.query(api.admin.listAutomationEvents, {
      limit: 10,
    });
    const approvedEvent = events.find(
      (e) => e.idempotencyKey === `request_approved:${loan1}`,
    );
    expect(approvedEvent?.deliveryStatus).toBe("sent");
  });

  it("4b. Outbound webhook retries transient failures up to 3 attempts with fresh signatures and fails fast on 4xx", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T12:00:00Z"));

    const t = convexTest(schema, modules);
    const { alice, bob, carol, admin } = await setupUsers(t);
    const today = getTodayUTC();

    const webhookSecret = "convex-to-n8n-retry-secret";
    process.env.N8N_LOAN_WEBHOOK_URL = "https://n8n.example.com/webhook/lendloop";
    process.env.CONVEX_TO_N8N_HMAC_SECRET = webhookSecret;

    const toolId = await alice.mutation(api.tools.create, {
      name: "Impact Driver",
      category: "power_tools",
      condition: "good",
      description: "Compact impact driver",
    });

    // Scenario A: network error -> 429 -> 200 (3 attempts total, recomputed timestamps/signatures)
    const attemptsA: Array<{
      timestamp: string | null;
      signature: string | null;
      rawBody: string;
    }> = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        const rawBody = String(init?.body ?? "");
        attemptsA.push({
          timestamp: headers.get("X-LendLoop-Timestamp"),
          signature: headers.get("X-LendLoop-Signature"),
          rawBody,
        });
        if (attemptsA.length === 1) {
          throw new Error("ECONNRESET transient network error");
        }
        if (attemptsA.length === 2) {
          return new Response("Too Many Requests", { status: 429 });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }),
    );

    const loanA = await bob.mutation(api.loans.requestBorrow, {
      toolId,
      startDate: today,
      endDate: addDaysUTC(today, 1),
    });
    await t.finishAllScheduledFunctions(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(attemptsA).toHaveLength(3);
    // Timestamps strictly advance across 1000ms + 2000ms retry delays and signatures differ
    expect(Number(attemptsA[1].timestamp)).toBeGreaterThan(
      Number(attemptsA[0].timestamp),
    );
    expect(Number(attemptsA[2].timestamp)).toBeGreaterThan(
      Number(attemptsA[1].timestamp),
    );
    expect(attemptsA[0].signature).not.toBe(attemptsA[1].signature);
    expect(attemptsA[1].signature).not.toBe(attemptsA[2].signature);

    for (const attempt of attemptsA) {
      const check = await verifySignedRequest({
        secret: webhookSecret,
        method: "POST",
        pathname: "/webhook/lendloop",
        rawBody: attempt.rawBody,
        timestampHeader: attempt.timestamp,
        signatureHeader: attempt.signature,
        nowSec: Number(attempt.timestamp),
      });
      expect(check).toEqual({ ok: true });
    }

    const eventsAfterA = await admin.query(api.admin.listAutomationEvents, {
      limit: 10,
    });
    expect(
      eventsAfterA.find((e) => e.idempotencyKey === `request_created:${loanA}`)
        ?.deliveryStatus,
    ).toBe("sent");

    // Scenario B: persistent 503 fails after 3 attempts
    let attemptsB = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        attemptsB += 1;
        return new Response("Service Unavailable", { status: 503 });
      }),
    );

    await alice.mutation(api.loans.approveRequest, { loanId: loanA });
    await t.finishAllScheduledFunctions(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(attemptsB).toBe(3);
    const eventsAfterB = await admin.query(api.admin.listAutomationEvents, {
      limit: 10,
    });
    const failed503 = eventsAfterB.find(
      (e) => e.idempotencyKey === `request_approved:${loanA}`,
    );
    expect(failed503?.deliveryStatus).toBe("failed");
    expect(failed503?.errorDetail).toContain("HTTP 503");
    expect(failed503?.errorDetail).toContain("3 attempts");

    // Scenario C: non-retryable 400 fails fast in 1 attempt
    let attemptsC = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        attemptsC += 1;
        return new Response("Bad Request", { status: 400 });
      }),
    );

    const loanC = await carol.mutation(api.loans.requestBorrow, {
      toolId,
      startDate: addDaysUTC(today, 3),
      endDate: addDaysUTC(today, 4),
    });
    await t.finishAllScheduledFunctions(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(attemptsC).toBe(1);
    const eventsAfterC = await admin.query(api.admin.listAutomationEvents, {
      limit: 10,
    });
    const failed400 = eventsAfterC.find(
      (e) => e.idempotencyKey === `request_created:${loanC}`,
    );
    expect(failed400?.deliveryStatus).toBe("failed");
    expect(failed400?.errorDetail).toContain("HTTP 400");
  });

  it("5. HTTP actions: HMAC rejection (401), overdue digest, idempotent reminders, and automation errors", async () => {
    const t = convexTest(schema, modules);
    const { alice, bob, admin, aliceId, bobId } = await setupUsers(t);
    const today = getTodayUTC();
    const secret = process.env.N8N_TO_CONVEX_HMAC_SECRET!;

    const toolId = await alice.mutation(api.tools.create, {
      name: "Hedge Trimmer",
      category: "garden",
      condition: "good",
      description: "Corded 22-inch hedge trimmer",
    });

    let overdueLoanId!: Id<"loans">;
    let activeTodayLoanId!: Id<"loans">;
    await t.run(async (ctx) => {
      const now = Date.now();
      overdueLoanId = await ctx.db.insert("loans", {
        toolId,
        toolNameSnapshot: "Hedge Trimmer",
        ownerId: aliceId,
        borrowerId: bobId,
        startDate: addDaysUTC(today, -6),
        endDate: addDaysUTC(today, -2),
        status: "approved",
        reminderCount: 0,
        approvedAt: now - 6 * 86_400_000,
        createdAt: now - 6 * 86_400_000,
        updatedAt: now - 6 * 86_400_000,
      });

      activeTodayLoanId = await ctx.db.insert("loans", {
        toolId,
        toolNameSnapshot: "Hedge Trimmer",
        ownerId: aliceId,
        borrowerId: bobId,
        startDate: today,
        endDate: addDaysUTC(today, 1),
        status: "approved",
        reminderCount: 0,
        approvedAt: now,
        createdAt: now,
        updatedAt: now,
      });
    });

    // Unsigned & invalid & expired HMAC -> 401
    const unauthRes = await t.fetch("/api/n8n/overdue-loans", {
      method: "GET",
    });
    expect(unauthRes.status).toBe(401);

    const badSigRes = await t.fetch("/api/n8n/overdue-loans", {
      method: "GET",
      headers: {
        "X-LendLoop-Timestamp": String(Math.floor(Date.now() / 1000)),
        "X-LendLoop-Signature": "f".repeat(64),
      },
    });
    expect(badSigRes.status).toBe(401);

    const expiredHeaders = await signHttpHeaders(
      secret,
      "GET",
      "/api/n8n/overdue-loans",
      "",
      Math.floor(Date.now() / 1000) - 305,
    );
    const expiredRes = await t.fetch("/api/n8n/overdue-loans", {
      method: "GET",
      headers: expiredHeaders,
    });
    expect(expiredRes.status).toBe(401);

    // Valid GET /api/n8n/overdue-loans
    const validGetHeaders = await signHttpHeaders(
      secret,
      "GET",
      "/api/n8n/overdue-loans",
      "",
    );
    const digestRes = await t.fetch("/api/n8n/overdue-loans", {
      method: "GET",
      headers: validGetHeaders,
    });
    expect(digestRes.status).toBe(200);
    const digest = await digestRes.json();
    expect(digest.utcDay).toBe(today);
    expect(digest.loans).toHaveLength(1);
    expect(digest.loans[0]).toEqual({
      loanId: overdueLoanId,
      toolName: "Hedge Trimmer",
      endDate: addDaysUTC(today, -2),
      daysOverdue: 2,
      borrowerDisplayName: "Bob",
      borrowerEmail: "bob@example.com",
    });
    expect(digest.loans[0].loanId).not.toBe(activeTodayLoanId);

    // POST /api/n8n/overdue-reminders (first write)
    const reminderPayload = JSON.stringify({
      loanId: overdueLoanId,
      idempotencyKey: `overdue:${overdueLoanId}:${today}`,
      summary: "Sent overdue reminder email #1",
    });
    const reminderHeaders = await signHttpHeaders(
      secret,
      "POST",
      "/api/n8n/overdue-reminders",
      reminderPayload,
    );
    const reminderRes1 = await t.fetch("/api/n8n/overdue-reminders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...reminderHeaders,
      },
      body: reminderPayload,
    });
    expect(reminderRes1.status).toBe(200);
    expect(await reminderRes1.json()).toEqual({ ok: true, deduplicated: false });

    // Duplicate POST with same idempotencyKey -> deduplicated: true, reminderCount stays 1
    const reminderHeaders2 = await signHttpHeaders(
      secret,
      "POST",
      "/api/n8n/overdue-reminders",
      reminderPayload,
    );
    const reminderRes2 = await t.fetch("/api/n8n/overdue-reminders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...reminderHeaders2,
      },
      body: reminderPayload,
    });
    expect(reminderRes2.status).toBe(200);
    expect(await reminderRes2.json()).toEqual({ ok: true, deduplicated: true });

    // Subsequent digest excludes already-reminded loan for today
    const validGetHeaders2 = await signHttpHeaders(
      secret,
      "GET",
      "/api/n8n/overdue-loans",
      "",
    );
    const digestAfterRes = await t.fetch("/api/n8n/overdue-loans", {
      method: "GET",
      headers: validGetHeaders2,
    });
    const digestAfter = await digestAfterRes.json();
    expect(digestAfter.loans).toHaveLength(0);

    // Borrower & owner views reflect isOverdue, reminderCount === 1, lastReminderSentAt, recentAutomationEvents
    const bobReqs = await bob.query(api.loans.listMyRequests, {});
    const bobOverdue = bobReqs.find((l) => l._id === overdueLoanId);
    expect(bobOverdue?.isOverdue).toBe(true);
    expect(bobOverdue?.reminderCount).toBe(1);
    expect(typeof bobOverdue?.lastReminderSentAt).toBe("number");
    expect(bobOverdue?.recentAutomationEvents[0]?.eventType).toBe(
      "overdue_reminder_sent",
    );

    const aliceIncoming = await alice.query(api.loans.listIncomingRequests, {});
    const aliceOverdue = aliceIncoming.find((l) => l._id === overdueLoanId);
    expect(aliceOverdue?.isOverdue).toBe(true);
    expect(aliceOverdue?.reminderCount).toBe(1);

    // POST /api/n8n/automation-error logs sanitized failure
    const errPayload = JSON.stringify({
      loanId: overdueLoanId,
      idempotencyKey: `err:${overdueLoanId}:1`,
      summary: "SMTP dispatch failed",
      errorDetail: `Authorization Bearer secret_jwt_token_12345 ${"z".repeat(250)}`,
    });
    const errHeaders = await signHttpHeaders(
      secret,
      "POST",
      "/api/n8n/automation-error",
      errPayload,
    );
    const errRes = await t.fetch("/api/n8n/automation-error", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...errHeaders,
      },
      body: errPayload,
    });
    expect(errRes.status).toBe(200);
    expect(await errRes.json()).toEqual({ ok: true, deduplicated: false });

    const adminEvents = await admin.query(api.admin.listAutomationEvents, {
      limit: 20,
    });
    const loggedErr = adminEvents.find(
      (e) => e.idempotencyKey === `err:${overdueLoanId}:1`,
    );
    expect(loggedErr?.eventType).toBe("automation_failed");
    expect(loggedErr?.deliveryStatus).toBe("failed");
    expect(loggedErr?.errorDetail).not.toContain("secret_jwt_token_12345");
    expect((loggedErr?.errorDetail ?? "").length).toBeLessThanOrEqual(200);
  });

  it("6. Pass-2 hardening: stale approval guard, cancelRequest, tools.update, cascading remove, ADMIN_EMAILS & loan_returned routing, and HTTP 413/401 pre-auth", async () => {
    const t = convexTest(schema, modules);
    process.env.ADMIN_EMAILS = "verified-admin@example.com";
    const { alice, bob, carol, admin, aliceId, bobId } = await setupUsers(t);
    const today = getTodayUTC();

    // 6a. ADMIN_EMAILS verified email auto-promotion
    const promotedViaEmail = t.withIdentity({
      subject: "clerk_verified_email_admin",
      name: "Email Admin",
      email: "Verified-Admin@example.com",
      emailVerified: true,
    });
    await promotedViaEmail.mutation(api.users.syncCurrentUser, {});
    expect((await promotedViaEmail.query(api.users.me, {}))?.role).toBe("admin");

    // 6b. tools.update happy path + whitespace-only / < 3 char name/description rejection
    await expect(
      alice.mutation(api.tools.create, {
        name: "Table Saw",
        category: "power_tools",
        condition: "good",
        description: "ok",
      }),
    ).rejects.toThrow("Tool description must be at least 3 characters.");

    const toolId = await alice.mutation(api.tools.create, {
      name: "Table Saw",
      category: "power_tools",
      condition: "good",
      description: "10-inch jobsite table saw",
    });
    await expect(
      alice.mutation(api.tools.update, {
        toolId,
        name: "   ",
        category: "power_tools",
        condition: "good",
        description: "Valid description",
      }),
    ).rejects.toThrow();
    await expect(
      alice.mutation(api.tools.update, {
        toolId,
        name: "Table Saw",
        category: "power_tools",
        condition: "good",
        description: "  \n\t ",
      }),
    ).rejects.toThrow("Tool description must be at least 3 characters.");
    await expect(
      alice.mutation(api.tools.update, {
        toolId,
        name: "Table Saw",
        category: "power_tools",
        condition: "good",
        description: "ab",
      }),
    ).rejects.toThrow("Tool description must be at least 3 characters.");
    await alice.mutation(api.tools.update, {
      toolId,
      name: "Compact Table Saw",
      category: "power_tools",
      condition: "like_new",
      description: "Updated 10-inch table saw with rip fence",
    });
    const myTools = await alice.query(api.tools.listMine, {});
    expect(myTools.find((item) => item._id === toolId)?.name).toBe(
      "Compact Table Saw",
    );

    // 6c. approveRequest rejects expired pending request (endDate < todayUTC)
    let expiredPendingId!: Id<"loans">;
    await t.run(async (ctx) => {
      const now = Date.now();
      expiredPendingId = await ctx.db.insert("loans", {
        toolId,
        toolNameSnapshot: "Compact Table Saw",
        ownerId: aliceId,
        borrowerId: bobId,
        startDate: addDaysUTC(today, -3),
        endDate: addDaysUTC(today, -1),
        status: "pending",
        reminderCount: 0,
        createdAt: now - 3 * 86_400_000,
        updatedAt: now - 3 * 86_400_000,
      });
    });
    await expect(
      alice.mutation(api.loans.approveRequest, { loanId: expiredPendingId }),
    ).rejects.toThrow();

    // 6d. cancelRequest happy path + non-pending guard (cannot cancel approved)
    const cancelLoanId = await bob.mutation(api.loans.requestBorrow, {
      toolId,
      startDate: today,
      endDate: addDaysUTC(today, 1),
    });
    await bob.mutation(api.loans.cancelRequest, { loanId: cancelLoanId });
    const bobRequestsAfterCancel = await bob.query(api.loans.listMyRequests, {});
    expect(
      bobRequestsAfterCancel.find((r) => r._id === cancelLoanId)?.status,
    ).toBe("cancelled");

    const approvedLoanId = await bob.mutation(api.loans.requestBorrow, {
      toolId,
      startDate: today,
      endDate: addDaysUTC(today, 1),
    });
    await alice.mutation(api.loans.approveRequest, { loanId: approvedLoanId });
    await expect(
      bob.mutation(api.loans.cancelRequest, { loanId: approvedLoanId }),
    ).rejects.toThrow();

    // 6e. loan_returned webhook routing: owner marks returned -> borrower; admin marks returned -> owner
    const webhookSecret = "convex-to-n8n-return-routing";
    process.env.N8N_LOAN_WEBHOOK_URL = "https://n8n.example.com/webhook/lendloop";
    process.env.CONVEX_TO_N8N_HMAC_SECRET = webhookSecret;

    const sentWebhooks: Array<{ eventType: string; recipientRole: string; actorDisplayName: string }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          eventType: string;
          recipientRole: string;
          actorDisplayName: string;
        };
        sentWebhooks.push({
          eventType: body.eventType,
          recipientRole: body.recipientRole,
          actorDisplayName: body.actorDisplayName,
        });
        return new Response("{}", { status: 200 });
      }),
    );

    await alice.mutation(api.loans.markReturned, { loanId: approvedLoanId });
    await t.finishAllScheduledFunctions(() => {});
    const ownerReturnWebhook = sentWebhooks.find(
      (w) => w.eventType === "loan_returned",
    );
    expect(ownerReturnWebhook).toEqual({
      eventType: "loan_returned",
      recipientRole: "borrower",
      actorDisplayName: "Alice Lender",
    });

    sentWebhooks.length = 0;
    const secondLoanId = await carol.mutation(api.loans.requestBorrow, {
      toolId,
      startDate: today,
      endDate: addDaysUTC(today, 1),
    });
    await alice.mutation(api.loans.approveRequest, { loanId: secondLoanId });
    await admin.mutation(api.loans.markReturned, { loanId: secondLoanId });
    await t.finishAllScheduledFunctions(() => {});
    const adminReturnWebhook = sentWebhooks.find(
      (w) => w.eventType === "loan_returned",
    );
    expect(adminReturnWebhook).toEqual({
      eventType: "loan_returned",
      recipientRole: "owner",
      actorDisplayName: "Admin Mod",
    });

    // 6f. tools.remove cascades decline of pending requests & schedules request_declined events
    const cascadeToolId = await alice.mutation(api.tools.create, {
      name: "Wheelbarrow",
      category: "garden",
      condition: "good",
      description: "Steel 6 cu ft wheelbarrow",
    });
    const pendingToDeclineId = await bob.mutation(api.loans.requestBorrow, {
      toolId: cascadeToolId,
      startDate: today,
      endDate: addDaysUTC(today, 2),
    });
    sentWebhooks.length = 0;
    await alice.mutation(api.tools.remove, { toolId: cascadeToolId });
    await t.finishAllScheduledFunctions(() => {});

    const bobReqsAfterRemove = await bob.query(api.loans.listMyRequests, {});
    const declinedByRemove = bobReqsAfterRemove.find(
      (r) => r._id === pendingToDeclineId,
    );
    expect(declinedByRemove?.status).toBe("declined");
    expect(
      declinedByRemove?.recentAutomationEvents.some(
        (e) => e.eventType === "request_declined",
      ),
    ).toBe(true);
    expect(
      sentWebhooks.some((w) => w.eventType === "request_declined"),
    ).toBe(true);

    // 6g. HTTP 413 payload-too-large & missing/stale-header fast-fail 401
    const n8nSecret = process.env.N8N_TO_CONVEX_HMAC_SECRET!;
    const missingHeaderRes = await t.fetch("/api/n8n/automation-error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ summary: "Missing auth headers" }),
    });
    expect(missingHeaderRes.status).toBe(401);

    const staleTs = Math.floor(Date.now() / 1000) - 305;
    const staleHeaders = await signHttpHeaders(
      n8nSecret,
      "POST",
      "/api/n8n/automation-error",
      "{}",
      staleTs,
    );
    const staleHeaderRes = await t.fetch("/api/n8n/automation-error", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...staleHeaders },
      body: "{}",
    });
    expect(staleHeaderRes.status).toBe(401);

    const oversizedBody = JSON.stringify({ summary: "a".repeat(70_000) });
    const oversizedHeaders = await signHttpHeaders(
      n8nSecret,
      "POST",
      "/api/n8n/automation-error",
      oversizedBody,
    );
    const tooLargeBodyRes = await t.fetch("/api/n8n/automation-error", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...oversizedHeaders },
      body: oversizedBody,
    });
    expect(tooLargeBodyRes.status).toBe(413);

    const smallBody = JSON.stringify({ summary: "spoofed content-length" });
    const smallHeaders = await signHttpHeaders(
      n8nSecret,
      "POST",
      "/api/n8n/automation-error",
      smallBody,
    );
    const tooLargeContentLengthRes = await t.fetch(
      "/api/n8n/automation-error",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": "70000",
          ...smallHeaders,
        },
        body: smallBody,
      },
    );
    expect(tooLargeContentLengthRes.status).toBe(413);
  });

  it("7. seedDemoNeighborhood is idempotent, populates listPublicAvailable safely, and surfaces overdue loan on today's UTC cycle", async () => {
    const t = convexTest(schema, modules);
    const today = getTodayUTC();
    const secret = process.env.N8N_TO_CONVEX_HMAC_SECRET!;

    const firstSeed = await t.mutation(internal.seed.seedDemoNeighborhood, {});
    expect(firstSeed).toEqual({
      seeded: true,
      usersCreated: 3,
      toolsCreated: 5,
      loansCreated: 3,
    });

    // Re-running is an idempotent no-op and does not duplicate records
    const secondSeed = await t.mutation(internal.seed.seedDemoNeighborhood, {});
    expect(secondSeed).toEqual({
      seeded: false,
      reason: "already_seeded",
    });

    const counts = await t.run(async (ctx) => {
      const [users, tools, loans, events] = await Promise.all([
        ctx.db.query("users").collect(),
        ctx.db.query("tools").collect(),
        ctx.db.query("loans").collect(),
        ctx.db.query("automationEvents").collect(),
      ]);
      return {
        users: users.length,
        tools: tools.length,
        loans: loans.length,
        events: events.length,
        trustedCount: users.filter((u) => u.isTrustedLender).length,
      };
    });
    expect(counts).toEqual({
      users: 3,
      tools: 5,
      loans: 3,
      events: 4,
      trustedCount: 1,
    });

    // Public projection exposes strictly { _id, name, category } for the 4 available tools and hides the overdue drill
    const publicTools = await t.query(api.tools.listPublicAvailable, {});
    expect(publicTools).toHaveLength(4);
    expect(
      publicTools.some((tool) => tool.name === "DeWalt 20V Brushless Drill"),
    ).toBe(false);
    for (const item of publicTools) {
      expect(Object.keys(item).sort()).toEqual(["_id", "category", "name"]);
    }

    // Overdue loan surfaces on today's UTC cycle via GET /api/n8n/overdue-loans
    const getHeaders = await signHttpHeaders(
      secret,
      "GET",
      "/api/n8n/overdue-loans",
      "",
    );
    const digestRes = await t.fetch("/api/n8n/overdue-loans", {
      method: "GET",
      headers: getHeaders,
    });
    expect(digestRes.status).toBe(200);
    const digest = await digestRes.json();
    expect(digest.utcDay).toBe(today);
    expect(digest.loans).toHaveLength(1);
    expect(digest.loans[0]).toMatchObject({
      toolName: "DeWalt 20V Brushless Drill",
      daysOverdue: 2,
      borrowerDisplayName: "Leo K.",
      borrowerEmail: "leo.demo@lendloop.local",
    });

    // Recording today's reminder increments reminderCount from 1 -> 2 and excludes it from subsequent today's digest
    const loanId = digest.loans[0].loanId as Id<"loans">;
    const reminderBody = JSON.stringify({
      loanId,
      idempotencyKey: `overdue:${loanId}:${today}`,
      summary: "Sent today's overdue reminder to Leo K.",
    });
    const postHeaders = await signHttpHeaders(
      secret,
      "POST",
      "/api/n8n/overdue-reminders",
      reminderBody,
    );
    const reminderRes = await t.fetch("/api/n8n/overdue-reminders", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...postHeaders },
      body: reminderBody,
    });
    expect(reminderRes.status).toBe(200);
    expect(await reminderRes.json()).toEqual({ ok: true, deduplicated: false });

    const updatedLoan = await t.run(async (ctx) => ctx.db.get(loanId));
    expect(updatedLoan?.reminderCount).toBe(2);
  });

  it("8. Deterministic replay deduplication without idempotencyKey, hasOverdueLoan on listBrowse, webhook occurredAt, and demoteAdminByClerkId", async () => {
    const t = convexTest(schema, modules);
    const { alice, bob, admin, aliceId, bobId } = await setupUsers(t);
    const today = getTodayUTC();
    const secret = process.env.N8N_TO_CONVEX_HMAC_SECRET!;

    // (a) POST /api/n8n/automation-error replay without idempotencyKey is deduplicated
    const noKeyPayload = JSON.stringify({
      summary: "n8n workflow timeout",
      errorDetail: "Upstream mailer timed out",
    });
    const signedNoKeyHeaders = await signHttpHeaders(
      secret,
      "POST",
      "/api/n8n/automation-error",
      noKeyPayload,
    );

    const firstReplayRes = await t.fetch("/api/n8n/automation-error", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...signedNoKeyHeaders },
      body: noKeyPayload,
    });
    expect(firstReplayRes.status).toBe(200);
    expect(await firstReplayRes.json()).toEqual({
      ok: true,
      deduplicated: false,
    });

    const secondReplayRes = await t.fetch("/api/n8n/automation-error", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...signedNoKeyHeaders },
      body: noKeyPayload,
    });
    expect(secondReplayRes.status).toBe(200);
    expect(await secondReplayRes.json()).toEqual({
      ok: true,
      deduplicated: true,
    });

    const errorEvents = await t.run(async (ctx) =>
      ctx.db
        .query("automationEvents")
        .withIndex("by_created")
        .collect(),
    );
    const matchingTimeouts = errorEvents.filter(
      (e) => e.summary === "n8n workflow timeout",
    );
    expect(matchingTimeouts).toHaveLength(1);

    // (b) listBrowse sets hasOverdueLoan: true on past-due approved loans while listPublicAvailable stays minimal
    const overdueToolId = await alice.mutation(api.tools.create, {
      name: "Rotary Hammer",
      category: "power_tools",
      condition: "good",
      description: "SDS-Plus rotary hammer drill",
    });
    const cleanToolId = await alice.mutation(api.tools.create, {
      name: "Camp Chair",
      category: "camping",
      condition: "like_new",
      description: "Folding camp chair with cup holder",
    });

    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("loans", {
        toolId: overdueToolId,
        toolNameSnapshot: "Rotary Hammer",
        ownerId: aliceId,
        borrowerId: bobId,
        startDate: addDaysUTC(today, -4),
        endDate: addDaysUTC(today, -1),
        status: "approved",
        reminderCount: 0,
        approvedAt: now - 4 * 86_400_000,
        createdAt: now - 4 * 86_400_000,
        updatedAt: now - 4 * 86_400_000,
      });
    });

    const browseItems = await bob.query(api.tools.listBrowse, {});
    const overdueItem = browseItems.find((item) => item._id === overdueToolId);
    const cleanItem = browseItems.find((item) => item._id === cleanToolId);
    expect(overdueItem?.isAvailableToday).toBe(false);
    expect(overdueItem?.hasOverdueLoan).toBe(true);
    expect(cleanItem?.isAvailableToday).toBe(true);
    expect(cleanItem?.hasOverdueLoan).toBe(false);

    const publicItems = await t.query(api.tools.listPublicAvailable, {});
    expect(publicItems.some((item) => item._id === overdueToolId)).toBe(false);
    const publicClean = publicItems.find((item) => item._id === cleanToolId);
    expect(publicClean).toBeDefined();
    expect(Object.keys(publicClean!).sort()).toEqual([
      "_id",
      "category",
      "name",
    ]);

    // (c) webhook payload includes monotonic occurredAt
    const webhookSecret = "convex-to-n8n-occurred-at-secret";
    process.env.N8N_LOAN_WEBHOOK_URL = "https://n8n.example.com/webhook/lendloop";
    process.env.CONVEX_TO_N8N_HMAC_SECRET = webhookSecret;
    let observedOccurredAt: number | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as {
          occurredAt?: number;
        };
        observedOccurredAt = parsed.occurredAt;
        return new Response("{}", { status: 200 });
      }),
    );

    await bob.mutation(api.loans.requestBorrow, {
      toolId: cleanToolId,
      startDate: today,
      endDate: addDaysUTC(today, 1),
    });
    await t.finishAllScheduledFunctions(() => {});
    expect(typeof observedOccurredAt).toBe("number");
    expect(observedOccurredAt!).toBeGreaterThan(0);

    // (d) demoteAdminByClerkId sets role back to "user" and revokes admin access
    await t.mutation(internal.users.promoteAdminByClerkId, {
      clerkId: "clerk_bob",
    });
    expect((await bob.query(api.users.me, {}))?.role).toBe("admin");

    await t.mutation(internal.users.demoteAdminByClerkId, {
      clerkId: "clerk_bob",
    });
    expect((await bob.query(api.users.me, {}))?.role).toBe("user");
    await expect(bob.query(api.admin.listUsers, {})).rejects.toThrow();

    // Also verify existing admin remains unaffected
    expect((await admin.query(api.users.me, {}))?.role).toBe("admin");
  });

  it("9. Security headers (no-store/nosniff/415), recordOverdueReminder 400/404/409, soft-deleted approveRequest, listBrowse filters, and by_loan_created retention >200 global events", async () => {
    const t = convexTest(schema, modules);
    const { alice, bob, carol, aliceId, bobId } = await setupUsers(t);
    const today = getTodayUTC();
    const secret = process.env.N8N_TO_CONVEX_HMAC_SECRET!;

    // 9a. Security headers on GET /api/n8n/overdue-loans
    const getHeaders = await signHttpHeaders(
      secret,
      "GET",
      "/api/n8n/overdue-loans",
      "",
    );
    const digestRes = await t.fetch("/api/n8n/overdue-loans", {
      method: "GET",
      headers: getHeaders,
    });
    expect(digestRes.status).toBe(200);
    expect(digestRes.headers.get("Cache-Control")).toBe("no-store");
    expect(digestRes.headers.get("X-Content-Type-Options")).toBe("nosniff");

    // 9b. HTTP 415 Unsupported Media Type on Content-Type: text/plain
    const plainBody = JSON.stringify({
      loanId: "missing",
      idempotencyKey: "k1",
    });
    const plainHeaders = await signHttpHeaders(
      secret,
      "POST",
      "/api/n8n/overdue-reminders",
      plainBody,
    );
    const res415 = await t.fetch("/api/n8n/overdue-reminders", {
      method: "POST",
      headers: {
        "Content-Type": "text/plain",
        ...plainHeaders,
      },
      body: plainBody,
    });
    expect(res415.status).toBe(415);
    expect(await res415.json()).toEqual({
      ok: false,
      error: "Expected application/json content type",
    });

    const errRes415 = await t.fetch("/api/n8n/automation-error", {
      method: "POST",
      headers: {
        "Content-Type": "text/plain",
        ...(await signHttpHeaders(
          secret,
          "POST",
          "/api/n8n/automation-error",
          "{}",
        )),
      },
      body: "{}",
    });
    expect(errRes415.status).toBe(415);

    // 9c. recordOverdueReminder 400 / 404 / 409 status mapping
    const badMissingFields = JSON.stringify({ summary: "missing fields" });
    const res400Missing = await t.fetch("/api/n8n/overdue-reminders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(await signHttpHeaders(
          secret,
          "POST",
          "/api/n8n/overdue-reminders",
          badMissingFields,
        )),
      },
      body: badMissingFields,
    });
    expect(res400Missing.status).toBe(400);

    const badEmptyKey = JSON.stringify({
      loanId: "invalid-id",
      idempotencyKey: "   ",
    });
    const res400Empty = await t.fetch("/api/n8n/overdue-reminders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(await signHttpHeaders(
          secret,
          "POST",
          "/api/n8n/overdue-reminders",
          badEmptyKey,
        )),
      },
      body: badEmptyKey,
    });
    expect(res400Empty.status).toBe(400);

    // Create a real loan, delete it directly so we have a valid-format nonexistent loan ID -> 404
    const toolId = await alice.mutation(api.tools.create, {
      name: "Bench Grinder",
      category: "power_tools",
      condition: "good",
      description: "6-inch dual wheel bench grinder",
    });
    const pendingLoanId = await bob.mutation(api.loans.requestBorrow, {
      toolId,
      startDate: today,
      endDate: addDaysUTC(today, 1),
    });

    // Pending (non-approved) loan -> 409
    const nonApprovedBody = JSON.stringify({
      loanId: pendingLoanId,
      idempotencyKey: `overdue:${pendingLoanId}:${today}`,
    });
    const res409 = await t.fetch("/api/n8n/overdue-reminders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(await signHttpHeaders(
          secret,
          "POST",
          "/api/n8n/overdue-reminders",
          nonApprovedBody,
        )),
      },
      body: nonApprovedBody,
    });
    expect(res409.status).toBe(409);

    let deletedLoanId!: Id<"loans">;
    await t.run(async (ctx) => {
      deletedLoanId = await ctx.db.insert("loans", {
        toolId,
        toolNameSnapshot: "Bench Grinder",
        ownerId: aliceId,
        borrowerId: bobId,
        startDate: today,
        endDate: today,
        status: "approved",
        reminderCount: 0,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      await ctx.db.delete(deletedLoanId);
    });
    const notFoundBody = JSON.stringify({
      loanId: deletedLoanId,
      idempotencyKey: `overdue:${deletedLoanId}:${today}`,
    });
    const res404 = await t.fetch("/api/n8n/overdue-reminders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(await signHttpHeaders(
          secret,
          "POST",
          "/api/n8n/overdue-reminders",
          notFoundBody,
        )),
      },
      body: notFoundBody,
    });
    expect(res404.status).toBe(404);

    // 9d. approveRequest fails cleanly if tool was soft-deleted after request creation
    await t.run(async (ctx) => {
      await ctx.db.patch(toolId, { deletedAt: Date.now() });
    });
    await expect(
      alice.mutation(api.loans.approveRequest, { loanId: pendingLoanId }),
    ).rejects.toThrow("Tool is no longer available.");

    // 9e. listBrowse combined filter queries (category, onlyAvailable, search)
    const drillId = await alice.mutation(api.tools.create, {
      name: "Miter Saw",
      category: "power_tools",
      condition: "like_new",
      description: "12-inch sliding compound miter saw",
    });
    const bookedDrillId = await alice.mutation(api.tools.create, {
      name: "Jigsaw",
      category: "power_tools",
      condition: "good",
      description: "Corded variable-speed jigsaw for curve cuts",
    });
    const gardenId = await alice.mutation(api.tools.create, {
      name: "Garden Spade",
      category: "garden",
      condition: "fair",
      description: "Forged steel digging spade",
    });

    const bookedLoanId = await bob.mutation(api.loans.requestBorrow, {
      toolId: bookedDrillId,
      startDate: today,
      endDate: addDaysUTC(today, 2),
    });
    await alice.mutation(api.loans.approveRequest, { loanId: bookedLoanId });

    const filteredBrowse = await carol.query(api.tools.listBrowse, {
      category: "power_tools",
      onlyAvailable: true,
      search: "miter",
    });
    expect(filteredBrowse.map((item) => item._id)).toEqual([drillId]);
    expect(
      filteredBrowse.some((item) => item._id === bookedDrillId),
    ).toBe(false);
    expect(filteredBrowse.some((item) => item._id === gardenId)).toBe(false);

    // 9f. fetchRecentAutomationEventsMap retains events on older loan even after >200 unrelated global events
    await t.run(async (ctx) => {
      const baseTs = Date.now() + 1000;
      for (let i = 0; i < 210; i++) {
        await ctx.db.insert("automationEvents", {
          eventType: "automation_failed",
          idempotencyKey: `noise:${i}`,
          source: "n8n",
          deliveryStatus: "failed",
          summary: `Unrelated global event #${i}`,
          createdAt: baseTs + i,
        });
      }
    });

    const bobRequests = await bob.query(api.loans.listMyRequests, {});
    const targetBobLoan = bobRequests.find((l) => l._id === bookedLoanId);
    expect(targetBobLoan?.recentAutomationEvents.length).toBeGreaterThanOrEqual(
      2,
    );
    expect(
      targetBobLoan?.recentAutomationEvents.some(
        (e) => e.eventType === "request_approved",
      ),
    ).toBe(true);

    const aliceIncoming = await alice.query(api.loans.listIncomingRequests, {});
    const targetAliceLoan = aliceIncoming.find((l) => l._id === bookedLoanId);
    expect(
      targetAliceLoan?.recentAutomationEvents.some(
        (e) => e.eventType === "request_created",
      ),
    ).toBe(true);

    await t.finishAllScheduledFunctions(() => {});
  });

  it("10. listMyRequests & listIncomingRequests retain older active approved loans even when >100 newer historical loans exist", async () => {
    const t = convexTest(schema, modules);
    const { alice, bob, aliceId, bobId } = await setupUsers(t);
    const today = getTodayUTC();

    const toolId = await alice.mutation(api.tools.create, {
      name: "Pressure Washer",
      category: "garden",
      condition: "good",
      description: "2000 PSI electric washer with surface attachment",
    });

    // Insert the active approved loan FIRST with an older createdAt timestamp
    const olderTs = Date.now() - 20_000_000;
    let olderApprovedLoanId!: Id<"loans">;
    await t.run(async (ctx) => {
      olderApprovedLoanId = await ctx.db.insert("loans", {
        toolId,
        toolNameSnapshot: "Pressure Washer",
        ownerId: aliceId,
        borrowerId: bobId,
        startDate: today,
        endDate: addDaysUTC(today, 2),
        status: "approved",
        approvedAt: olderTs,
        reminderCount: 0,
        createdAt: olderTs,
        updatedAt: olderTs,
      });

      // Insert 105 NEWER returned/cancelled historical loans AFTER the older approved loan
      const newerBase = Date.now() - 10_000;
      for (let i = 0; i < 105; i++) {
        await ctx.db.insert("loans", {
          toolId,
          toolNameSnapshot: "Pressure Washer",
          ownerId: aliceId,
          borrowerId: bobId,
          startDate: "2025-01-01",
          endDate: "2025-01-02",
          status: i % 2 === 0 ? "returned" : "cancelled",
          reminderCount: 0,
          createdAt: newerBase + i,
          updatedAt: newerBase + i,
        });
      }
    });

    const bobLoans = await bob.query(api.loans.listMyRequests, {});
    const aliceLoans = await alice.query(api.loans.listIncomingRequests, {});
    expect(
      bobLoans.some(
        (l) => l._id === olderApprovedLoanId && l.status === "approved",
      ),
    ).toBe(true);
    expect(
      aliceLoans.some(
        (l) => l._id === olderApprovedLoanId && l.status === "approved",
      ),
    ).toBe(true);

    await t.finishAllScheduledFunctions(() => {});
  });

  it("11. Pure validation helpers + by_category_deleted_at prevents soft-deleted tools from crowding out or leaking into listBrowse({ category })", async () => {
    // Pure validation unit assertions
    expect(TOOL_VALIDATION_LIMITS).toEqual({
      minNameLength: 2,
      maxNameLength: 80,
      minDescriptionLength: 3,
      maxDescriptionLength: 500,
    });
    expect(LOAN_VALIDATION_LIMITS).toEqual({
      maxSpanDays: 30,
      maxNoteLength: 500,
    });
    expect(validateToolInput("  Drill ", "  Cordless 18V  ")).toEqual({
      ok: true,
      name: "Drill",
      description: "Cordless 18V",
    });
    expect(validateToolInput("A", "Valid desc")).toEqual({
      ok: false,
      message: "Tool name must be between 2 and 80 characters.",
    });
    expect(validateToolInput("Drill", "ab")).toEqual({
      ok: false,
      message: "Tool description must be at least 3 characters.",
    });
    expect(validateToolInput("Drill", "x".repeat(501))).toEqual({
      ok: false,
      message: "Tool description cannot exceed 500 characters.",
    });
    expect(
      validateBorrowDatesInput("2026-05-01", "2026-05-05", "2026-05-01"),
    ).toEqual({ ok: true });
    expect(
      validateBorrowDatesInput("2026-04-30", "2026-05-05", "2026-05-01"),
    ).toEqual({
      ok: false,
      message: "Start date cannot be in the past.",
    });
    expect(
      validateBorrowDatesInput("2026-05-01", "2026-06-05", "2026-05-01"),
    ).toEqual({
      ok: false,
      message: "Borrow window cannot exceed 30 days.",
    });
    expect(validateLoanNoteInput("   ")).toEqual({ ok: true });
    expect(validateLoanNoteInput("  Needed for fence  ")).toEqual({
      ok: true,
      note: "Needed for fence",
    });
    expect(validateLoanNoteInput("n".repeat(501))).toEqual({
      ok: false,
      message: "Note cannot exceed 500 characters.",
    });

    // by_category_deleted_at index isolation: 510 newer soft-deleted tools in "garden"
    // must NOT crowd out an older active "garden" tool or leak into listBrowse({ category: "garden" })
    const t = convexTest(schema, modules);
    const { alice, bob, aliceId } = await setupUsers(t);

    const activeGardenId = await alice.mutation(api.tools.create, {
      name: "Active Pruning Shears",
      category: "garden",
      condition: "like_new",
      description: "Bypass hand pruners for rose bushes",
    });

    const deletedIds: Id<"tools">[] = [];
    await t.run(async (ctx) => {
      const newerBase = Date.now() + 10_000;
      for (let i = 0; i < 510; i++) {
        const deletedId = await ctx.db.insert("tools", {
          ownerId: aliceId,
          name: `Archived Rake #${i}`,
          category: "garden",
          condition: "fair",
          description: "Soft-deleted tool that should never appear",
          deletedAt: newerBase + i,
          createdAt: newerBase + i,
          updatedAt: newerBase + i,
        });
        deletedIds.push(deletedId);
      }
    });

    const gardenBrowse = await bob.query(api.tools.listBrowse, {
      category: "garden",
    });
    expect(gardenBrowse.map((item) => item._id)).toEqual([activeGardenId]);
    expect(
      gardenBrowse.some((item) => deletedIds.includes(item._id)),
    ).toBe(false);
  });
});
