// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../lib/convex";
import { MyRequestsTab } from "../MyRequestsTab";

const mockCancel = vi.fn();
let mockMyLoans: Array<{
  _id: Id<"loans">;
  toolId: Id<"tools">;
  toolNameSnapshot: string;
  ownerId: Id<"users">;
  ownerDisplayName: string;
  ownerIsTrustedLender: boolean;
  borrowerId: Id<"users">;
  startDate: string;
  endDate: string;
  status: "pending" | "approved" | "declined" | "cancelled" | "returned";
  note?: string;
  reminderCount: number;
  isOverdue: boolean;
  createdAt: number;
  updatedAt: number;
  recentAutomationEvents: [];
}> = [];

vi.mock("convex/react", () => ({
  useQuery: () => mockMyLoans,
  useMutation: () => mockCancel,
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;
  mockCancel.mockReset().mockResolvedValue("loan_pending");
  mockMyLoans = [
    {
      _id: "loan_pending" as Id<"loans">,
      toolId: "t1" as Id<"tools">,
      toolNameSnapshot: "Fiskars Loppers",
      ownerId: "u_o1" as Id<"users">,
      ownerDisplayName: "Samira Patel",
      ownerIsTrustedLender: true,
      borrowerId: "u_me" as Id<"users">,
      startDate: "2026-12-05",
      endDate: "2026-12-07",
      status: "pending",
      reminderCount: 0,
      isOverdue: false,
      createdAt: 2000,
      updatedAt: 2000,
      recentAutomationEvents: [],
    },
    {
      _id: "loan_overdue" as Id<"loans">,
      toolId: "t2" as Id<"tools">,
      toolNameSnapshot: "Lodge Dutch Oven",
      ownerId: "u_o2" as Id<"users">,
      ownerDisplayName: "Omar Hassan",
      ownerIsTrustedLender: false,
      borrowerId: "u_me" as Id<"users">,
      startDate: "2026-11-18",
      endDate: "2026-11-20",
      status: "approved",
      reminderCount: 2,
      isOverdue: true,
      createdAt: 1000,
      updatedAt: 1000,
      recentAutomationEvents: [],
    },
  ];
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

describe("MyRequestsTab", () => {
  it("shows overdue items first, cancels pending requests with StatusBanner, and wires empty-state Browse All Tools CTA", async () => {
    const onBrowseTools = vi.fn();

    await act(async () => {
      root.render(<MyRequestsTab onBrowseTools={onBrowseTools} />);
    });

    const items = Array.from(container.querySelectorAll("li"));
    expect(items).toHaveLength(2);
    expect(items[0]?.textContent).toContain("Lodge Dutch Oven");
    expect(items[0]?.textContent).toContain("Overdue return");
    expect(items[1]?.textContent).toContain("Fiskars Loppers");

    const cancelBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent === "Cancel request"
    ) as HTMLButtonElement;
    await act(async () => {
      cancelBtn.click();
    });

    expect(mockCancel).toHaveBeenCalledWith({ loanId: "loan_pending" });
    expect(container.textContent).toContain(
      'Cancelled your borrow request for "Fiskars Loppers".'
    );

    // Empty state triggers onBrowseTools
    mockMyLoans = [];
    await act(async () => {
      root.render(<MyRequestsTab onBrowseTools={onBrowseTools} />);
    });

    const browseBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent === "Browse All Tools"
    ) as HTMLButtonElement;
    expect(browseBtn).toBeTruthy();
    await act(async () => {
      browseBtn.click();
    });
    expect(onBrowseTools).toHaveBeenCalledTimes(1);
  });
});
