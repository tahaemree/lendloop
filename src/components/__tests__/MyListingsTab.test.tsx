// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../lib/convex";
import { MyListingsTab } from "../MyListingsTab";

const mockRemove = vi.fn();

const mockListings = [
  {
    _id: "tool_active_loan" as Id<"tools">,
    ownerId: "u1" as Id<"users">,
    name: "Apollo Camp Lantern",
    category: "camping" as const,
    condition: "fair" as const,
    description: "250-lumen rechargeable lantern.",
    createdAt: 2000,
    updatedAt: 2000,
    pendingCount: 2,
    approvedCount: 1,
    isAvailableToday: false,
  },
  {
    _id: "tool_idle" as Id<"tools">,
    ownerId: "u1" as Id<"users">,
    name: "DeWalt Hammer Drill",
    category: "power_tools" as const,
    condition: "like_new" as const,
    description: "Includes two batteries.",
    createdAt: 1000,
    updatedAt: 1000,
    pendingCount: 0,
    approvedCount: 0,
    isAvailableToday: true,
  },
];

vi.mock("convex/react", () => ({
  useQuery: () => mockListings,
  useMutation: () => mockRemove,
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;
  mockRemove.mockReset().mockResolvedValue("tool_idle");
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

describe("MyListingsTab", () => {
  it("disables Delete for tools with active loans, autofocuses Cancel on delete confirmation, and wires pending shortcut", async () => {
    const onViewIncoming = vi.fn();

    await act(async () => {
      root.render(<MyListingsTab onViewIncoming={onViewIncoming} />);
    });

    const lanternCard = Array.from(container.querySelectorAll("li")).find((li) =>
      li.textContent?.includes("Apollo Camp Lantern")
    ) as HTMLLIElement;
    const lanternDeleteBtn = Array.from(
      lanternCard.querySelectorAll("button")
    ).find((btn) => btn.textContent?.includes("Delete")) as HTMLButtonElement;

    expect(lanternDeleteBtn.disabled).toBe(true);
    expect(lanternCard.textContent).toContain(
      "Active approved loan must finish before deleting"
    );

    // Click "2 pending" shortcut button
    const pendingBtn = Array.from(lanternCard.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("2 pending")
    ) as HTMLButtonElement;
    expect(pendingBtn).toBeTruthy();
    await act(async () => {
      pendingBtn.click();
    });
    expect(onViewIncoming).toHaveBeenCalledTimes(1);

    // Click Delete on idle tool -> Cancel confirmation button receives focus
    const drillCard = Array.from(container.querySelectorAll("li")).find((li) =>
      li.textContent?.includes("DeWalt Hammer Drill")
    ) as HTMLLIElement;
    const drillDeleteBtn = Array.from(
      drillCard.querySelectorAll("button")
    ).find((btn) => btn.textContent?.includes("Delete")) as HTMLButtonElement;
    expect(drillDeleteBtn.disabled).toBe(false);

    await act(async () => {
      drillDeleteBtn.click();
    });

    const cancelBtn = Array.from(drillCard.querySelectorAll("button")).find(
      (btn) => btn.textContent === "Cancel"
    ) as HTMLButtonElement;
    expect(cancelBtn).toBeTruthy();
    expect(document.activeElement).toBe(cancelBtn);

    // Cancelling inline Delete restores focus cleanly back to the Delete trigger button
    await act(async () => {
      cancelBtn.click();
    });
    const restoredDeleteBtn = Array.from(
      drillCard.querySelectorAll("button")
    ).find((btn) => btn.textContent?.includes("Delete")) as HTMLButtonElement;
    expect(restoredDeleteBtn).toBeTruthy();
    expect(document.activeElement).toBe(restoredDeleteBtn);
  });
});
