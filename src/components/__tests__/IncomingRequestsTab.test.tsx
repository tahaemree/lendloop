// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { getFunctionName, type FunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../lib/convex";
import { IncomingRequestsTab } from "../IncomingRequestsTab";

const mockApprove = vi.fn();
const mockDecline = vi.fn();
const mockMarkReturned = vi.fn();

const mockIncomingLoans = [
  {
    _id: "loan_returned" as Id<"loans">,
    toolId: "t1" as Id<"tools">,
    toolNameSnapshot: "Werner Ladder",
    ownerId: "u_owner" as Id<"users">,
    borrowerId: "u_b1" as Id<"users">,
    borrowerDisplayName: "Alex Rivera",
    startDate: "2026-11-01",
    endDate: "2026-11-03",
    status: "returned" as const,
    reminderCount: 0,
    isOverdue: false,
    createdAt: 3000,
    updatedAt: 3000,
    recentAutomationEvents: [],
  },
  {
    _id: "loan_pending" as Id<"loans">,
    toolId: "t2" as Id<"tools">,
    toolNameSnapshot: "DeWalt Drill",
    ownerId: "u_owner" as Id<"users">,
    borrowerId: "u_b2" as Id<"users">,
    borrowerDisplayName: "Devon Brooks",
    startDate: "2026-12-04",
    endDate: "2026-12-06",
    status: "pending" as const,
    note: "Building shelves",
    reminderCount: 0,
    isOverdue: false,
    createdAt: 1000,
    updatedAt: 1000,
    recentAutomationEvents: [],
  },
  {
    _id: "loan_overdue" as Id<"loans">,
    toolId: "t3" as Id<"tools">,
    toolNameSnapshot: "Apollo Lantern",
    ownerId: "u_owner" as Id<"users">,
    borrowerId: "u_b3" as Id<"users">,
    borrowerDisplayName: "Samira Patel",
    startDate: "2026-11-20",
    endDate: "2026-11-22",
    status: "approved" as const,
    reminderCount: 1,
    isOverdue: true,
    createdAt: 500,
    updatedAt: 500,
    recentAutomationEvents: [],
  },
];

vi.mock("convex/react", () => ({
  useQuery: () => mockIncomingLoans,
  useMutation: (fn: FunctionReference<"mutation">) => {
    const name = getFunctionName(fn);
    if (name === "loans:approveRequest") return mockApprove;
    if (name === "loans:declineRequest") return mockDecline;
    return mockMarkReturned;
  },
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;
  mockApprove.mockReset().mockResolvedValue("loan_pending");
  mockDecline.mockReset().mockResolvedValue("loan_pending");
  mockMarkReturned.mockReset().mockResolvedValue("loan_overdue");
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

describe("IncomingRequestsTab", () => {
  it("prioritizes overdue loans, supports Active/All filtering, and runs approve/return actions with StatusBanner", async () => {
    await act(async () => {
      root.render(<IncomingRequestsTab />);
    });

    // Active filter hides returned loan by default and puts Overdue before Pending
    const activeItems = Array.from(container.querySelectorAll("li"));
    expect(activeItems).toHaveLength(2);
    expect(activeItems[0]?.textContent).toContain("Apollo Lantern");
    expect(activeItems[0]?.textContent).toContain("Overdue");
    expect(activeItems[1]?.textContent).toContain("DeWalt Drill");
    expect(container.textContent).not.toContain("Werner Ladder");

    // Approve pending request
    const approveBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("Approve")
    ) as HTMLButtonElement;
    await act(async () => {
      approveBtn.click();
    });
    expect(mockApprove).toHaveBeenCalledWith({ loanId: "loan_pending" });
    expect(container.textContent).toContain(
      'Approved Devon Brooks\'s request for "DeWalt Drill".'
    );

    // Mark overdue loan returned
    const returnBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("Mark Returned")
    ) as HTMLButtonElement;
    await act(async () => {
      returnBtn.click();
    });
    expect(mockMarkReturned).toHaveBeenCalledWith({ loanId: "loan_overdue" });
    expect(container.textContent).toContain(
      'Marked "Apollo Lantern" as returned.'
    );

    // Switch to All filter reveals returned loan
    const allBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent === "All"
    ) as HTMLButtonElement;
    await act(async () => {
      allBtn.click();
    });
    expect(container.querySelectorAll("li")).toHaveLength(3);
    expect(container.textContent).toContain("Werner Ladder");
  });
});
