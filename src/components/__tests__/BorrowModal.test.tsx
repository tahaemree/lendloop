// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../lib/convex";
import { BorrowModal, type BorrowModalTool } from "../BorrowModal";

const mockRequestBorrow = vi.fn();

vi.mock("convex/react", () => ({
  useMutation: () => mockRequestBorrow,
}));

let container: HTMLDivElement;
let root: Root;

function setInputValue(input: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value"
  );
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
  mockRequestBorrow.mockReset();
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  vi.useRealTimers();
});

const sampleTool: BorrowModalTool = {
  _id: "tool_1" as Id<"tools">,
  name: "Bosch Orbital Sander",
  category: "power_tools",
  condition: "like_new",
  description: "Includes 80/120/220 grit pads and dust bag.",
  activeApprovedRanges: [{ startDate: "2026-12-05", endDate: "2026-12-07" }],
  owner: {
    _id: "user_1" as Id<"users">,
    displayName: "Maya Lin",
    isTrustedLender: true,
  },
};

describe("BorrowModal", () => {
  it("renders tool description, booked ranges, and enforces overlap and 30-day limits", async () => {
    await act(async () => {
      root.render(
        <BorrowModal
          tool={sampleTool}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
        />
      );
    });

    expect(container.textContent).toContain(
      "Includes 80/120/220 grit pads and dust bag."
    );
    expect(container.textContent).toContain("2026-12-05 → 2026-12-07");
    expect(container.textContent).toContain("Same-day loan · max 30-day span");
    expect(container.textContent).toContain(
      "Pickup & return dates follow UTC calendar days."
    );

    const startInput = container.querySelector(
      "#borrow-start-date"
    ) as HTMLInputElement;
    const endInput = container.querySelector(
      "#borrow-end-date"
    ) as HTMLInputElement;
    const submitBtn = container.querySelector(
      'button[type="submit"]'
    ) as HTMLButtonElement;

    // Multi-day span copy check
    await act(async () => {
      setInputValue(startInput, "2026-12-01");
      setInputValue(endInput, "2026-12-04");
    });
    expect(container.textContent).toContain(
      "4 days (3-day span · 30-day max)"
    );

    // Trigger overlap warning
    await act(async () => {
      setInputValue(startInput, "2026-12-04");
      setInputValue(endInput, "2026-12-06");
    });

    expect(container.textContent).toContain("Overlaps an approved booking");
    expect(submitBtn.disabled).toBe(true);

    // Trigger > 30-day limit warning
    await act(async () => {
      setInputValue(startInput, "2026-12-10");
      setInputValue(endInput, "2027-01-15");
    });

    expect(container.textContent).toContain(
      "Borrow window cannot exceed 30 days."
    );
    expect(submitBtn.disabled).toBe(true);

    // Trigger live past-date warning
    await act(async () => {
      setInputValue(startInput, "2026-11-30");
      setInputValue(endInput, "2026-12-02");
    });

    expect(container.textContent).toContain(
      "Start date cannot be in the past."
    );
    expect(submitBtn.disabled).toBe(true);
    expect(mockRequestBorrow).not.toHaveBeenCalled();
  });

  it("advances initial dates past overlapping approved ranges and shows overdue notice when hasOverdueLoan is true", async () => {
    const bookedTodayTool: BorrowModalTool = {
      ...sampleTool,
      hasOverdueLoan: true,
      activeApprovedRanges: [
        { startDate: "2026-12-01", endDate: "2026-12-03" },
      ],
    };

    await act(async () => {
      root.render(
        <BorrowModal
          tool={bookedTodayTool}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
        />
      );
    });

    const startInput = container.querySelector(
      "#borrow-start-date"
    ) as HTMLInputElement;
    const endInput = container.querySelector(
      "#borrow-end-date"
    ) as HTMLInputElement;
    const submitBtn = container.querySelector(
      'button[type="submit"]'
    ) as HTMLButtonElement;

    expect(startInput.value).toBe("2026-12-04");
    expect(endInput.value).toBe("2026-12-04");
    expect(container.textContent).not.toContain("Overlaps an approved booking");
    expect(submitBtn.disabled).toBe(false);
    expect(container.textContent).toContain(
      "A prior loan for this tool is currently overdue."
    );
  });
});
