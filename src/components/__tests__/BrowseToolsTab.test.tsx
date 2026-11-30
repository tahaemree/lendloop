// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../lib/convex";
import { BrowseToolsTab } from "../BrowseToolsTab";

const useQueryCalls: Array<Record<string, unknown>> = [];
let mockToolsResult: Array<{
  _id: Id<"tools">;
  name: string;
  category: "power_tools" | "garden" | "kitchen" | "camping" | "other";
  condition: "like_new" | "good" | "fair";
  description: string;
  isAvailableToday: boolean;
  activeApprovedRanges: Array<{ startDate: string; endDate: string }>;
  owner: {
    _id: Id<"users">;
    displayName: string;
    isTrustedLender: boolean;
  };
  isOwnTool: boolean;
  createdAt: number;
}> = [];

vi.mock("convex/react", () => ({
  useQuery: (_fn: unknown, args: Record<string, unknown>) => {
    useQueryCalls.push(args);
    return mockToolsResult;
  },
  useMutation: () => vi.fn(),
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
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;
  useQueryCalls.length = 0;
  mockToolsResult = [
    {
      _id: "tool_1" as Id<"tools">,
      name: "Makita Circular Saw",
      category: "power_tools",
      condition: "like_new",
      description: "7-1/4 inch cordless saw with two batteries.",
      isAvailableToday: true,
      activeApprovedRanges: [],
      owner: {
        _id: "user_1" as Id<"users">,
        displayName: "Elena Vance",
        isTrustedLender: true,
      },
      isOwnTool: false,
      createdAt: 1000,
    },
    {
      _id: "tool_2" as Id<"tools">,
      name: "Cast Iron Dutch Oven",
      category: "kitchen",
      condition: "good",
      description: "6-quart enameled pot.",
      isAvailableToday: false,
      activeApprovedRanges: [{ startDate: "2026-12-01", endDate: "2026-12-03" }],
      owner: {
        _id: "user_2" as Id<"users">,
        displayName: "Sam Patel",
        isTrustedLender: false,
      },
      isOwnTool: true,
      createdAt: 900,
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

describe("BrowseToolsTab", () => {
  it("renders badges, inline booked window, search clear button, and Manage listing shortcut", async () => {
    const onManageListings = vi.fn();
    await act(async () => {
      root.render(<BrowseToolsTab onManageListings={onManageListings} />);
    });

    expect(container.textContent).toContain("Makita Circular Saw");
    expect(container.textContent).toContain("Trusted Lender");
    expect(container.textContent).toContain("Power Tools");
    expect(container.textContent).toContain("Like New");
    expect(container.textContent).toContain("Available today");
    expect(container.textContent).toContain("Request to Borrow");

    expect(container.textContent).toContain("Cast Iron Dutch Oven");
    expect(container.textContent).toContain("Checked out today");
    expect(container.textContent).toContain("Booked 2026-12-01 → 2026-12-03");

    const manageBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent === "Manage listing"
    ) as HTMLButtonElement;
    expect(manageBtn).toBeTruthy();
    await act(async () => {
      manageBtn.click();
    });
    expect(onManageListings).toHaveBeenCalledTimes(1);

    // Click Garden category pill
    const gardenBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent === "Garden"
    ) as HTMLButtonElement;
    await act(async () => {
      gardenBtn.click();
    });
    expect(useQueryCalls.at(-1)).toEqual({
      category: "garden",
      onlyAvailable: undefined,
      search: undefined,
    });

    // Toggle "Available now" checkbox
    const availableCheckbox = container.querySelector(
      'input[type="checkbox"]'
    ) as HTMLInputElement;
    await act(async () => {
      availableCheckbox.click();
    });
    expect(useQueryCalls.at(-1)).toEqual({
      category: "garden",
      onlyAvailable: true,
      search: undefined,
    });

    // Type search text -> Clear search button appears -> clicking it clears search
    mockToolsResult = [];
    const searchInput = container.querySelector(
      "#tool-search"
    ) as HTMLInputElement;
    await act(async () => {
      setInputValue(searchInput, "chainsaw");
    });

    expect(useQueryCalls.at(-1)).toEqual({
      category: "garden",
      onlyAvailable: true,
      search: "chainsaw",
    });

    const clearSearchBtn = container.querySelector(
      'button[aria-label="Clear search"]'
    ) as HTMLButtonElement;
    expect(clearSearchBtn).toBeTruthy();
    await act(async () => {
      clearSearchBtn.click();
    });
    expect(searchInput.value).toBe("");
    expect(container.textContent).toContain("No matching tools found");

    const clearBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent === "Clear filters"
    ) as HTMLButtonElement;
    expect(clearBtn).toBeTruthy();

    await act(async () => {
      clearBtn.click();
    });

    expect(useQueryCalls.at(-1)).toEqual({
      category: undefined,
      onlyAvailable: undefined,
      search: undefined,
    });
  });
});
