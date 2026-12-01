// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { getFunctionName, type FunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminPanelTab } from "../AdminPanelTab";

const mockUsers = [
  {
    _id: "u1",
    displayName: "Maya Chen",
    role: "user",
    isTrustedLender: true,
    createdAt: 1000,
    updatedAt: 1000,
  },
];

const mockTools = [
  {
    _id: "t1",
    name: "DeWalt Hammer Drill",
    category: "power_tools",
    condition: "like_new",
    description: "Cordless drill",
    isAvailableToday: true,
    activeApprovedRanges: [],
    owner: { _id: "u1", displayName: "Maya Chen", isTrustedLender: true },
    isOwnTool: false,
    createdAt: 1000,
  },
];

const mockLoans = [
  {
    _id: "l1",
    toolId: "t1",
    toolNameSnapshot: "DeWalt Hammer Drill",
    ownerId: "u1",
    ownerDisplayName: "Maya Chen",
    borrowerId: "u2",
    borrowerDisplayName: "Devon Brooks",
    startDate: "2026-12-01",
    endDate: "2026-12-03",
    status: "approved",
    reminderCount: 1,
    isOverdue: false,
    createdAt: 1000,
    updatedAt: 1000,
  },
];

const mockEvents = [
  {
    _id: "e1",
    eventType: "request_approved",
    source: "convex",
    deliveryStatus: "sent",
    summary: "Sent approval webhook",
    createdAt: 2000,
  },
  {
    _id: "e2",
    eventType: "automation_failed",
    source: "n8n",
    deliveryStatus: "failed",
    summary: "Webhook delivery failed for Lantern",
    errorDetail: "HTTP 502 Bad Gateway",
    createdAt: 1000,
  },
];

const mockSetTrusted = vi.fn();
const mockRemoveTool = vi.fn();
const mockMarkReturned = vi.fn();

vi.mock("convex/react", () => ({
  useQuery: (fn: FunctionReference<"query">) => {
    const name = getFunctionName(fn);
    if (name === "admin:listUsers") return mockUsers;
    if (name === "tools:listBrowse") return mockTools;
    if (name === "admin:listAllLoans") return mockLoans;
    if (name === "admin:listAutomationEvents") return mockEvents;
    return undefined;
  },
  useMutation: (fn: FunctionReference<"mutation">) => {
    const name = getFunctionName(fn);
    if (name === "admin:setTrustedLender") return mockSetTrusted;
    if (name === "loans:markReturned") return mockMarkReturned;
    return mockRemoveTool;
  },
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;
  mockSetTrusted.mockReset();
  mockRemoveTool.mockReset();
  mockMarkReturned.mockReset();
  mockSetTrusted.mockResolvedValue("u1");
  mockRemoveTool.mockResolvedValue("t1");
  mockMarkReturned.mockResolvedValue("l1");
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
});

describe("AdminPanelTab", () => {
  it("renders admin tables and toggles the Failures only filter on automation events", async () => {
    await act(async () => {
      root.render(<AdminPanelTab />);
    });

    expect(container.textContent).toContain("Members & Trusted Lenders (1)");
    expect(container.textContent).toContain("Tool Listing Moderation (1)");
    expect(container.textContent).toContain("All Loans (1)");
    expect(container.textContent).toContain(
      "Automation Events Log (n8n Webhooks & Reminders) (2 · 1 failed)"
    );
    expect(container.textContent).toContain("Sent approval webhook");
    expect(container.textContent).toContain("Webhook delivery failed for Lantern");
    expect(container.textContent).toContain("HTTP 502 Bad Gateway");

    const failuresBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent === "Failures only"
    ) as HTMLButtonElement;
    expect(failuresBtn).toBeTruthy();

    await act(async () => {
      failuresBtn.click();
    });

    expect(failuresBtn.getAttribute("aria-pressed")).toBe("true");
    expect(container.textContent).not.toContain("Sent approval webhook");
    expect(container.textContent).toContain("Webhook delivery failed for Lantern");

    await act(async () => {
      failuresBtn.click();
    });

    expect(failuresBtn.getAttribute("aria-pressed")).toBe("false");
    expect(container.textContent).toContain("Members & Trusted Lenders (1)");
    expect(container.textContent).toContain("Tool Listing Moderation (1)");
    expect(container.textContent).toContain("All Loans (1)");
    expect(container.textContent).toContain(
      "Automation Events Log (n8n Webhooks & Reminders) (2 · 1 failed)"
    );
    expect(container.textContent).toContain("Sent approval webhook");

    // Toggle Trusted Lender and verify StatusBanner confirmation
    const revokeBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("Revoke Trusted")
    ) as HTMLButtonElement;
    await act(async () => {
      revokeBtn.click();
    });

    expect(mockSetTrusted).toHaveBeenCalledWith({
      userId: "u1",
      isTrustedLender: false,
    });
    expect(container.textContent).toContain(
      "Revoked Trusted Lender badge from Maya Chen."
    );

    // Mark approved loan returned from All Loans table
    const markReturnedBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("Mark Returned")
    ) as HTMLButtonElement;
    expect(markReturnedBtn).toBeTruthy();
    await act(async () => {
      markReturnedBtn.click();
    });

    expect(mockMarkReturned).toHaveBeenCalledWith({ loanId: "l1" });
    expect(container.textContent).toContain(
      'Marked "DeWalt Hammer Drill" as returned.'
    );
  });
});
