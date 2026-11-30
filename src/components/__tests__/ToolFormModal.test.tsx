// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { getFunctionName, type FunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../lib/convex";
import { ToolFormModal } from "../ToolFormModal";

const mockCreate = vi.fn();
const mockUpdate = vi.fn();

vi.mock("convex/react", () => ({
  useMutation: (fn: FunctionReference<"mutation">) =>
    getFunctionName(fn) === "tools:create" ? mockCreate : mockUpdate,
}));

let container: HTMLDivElement;
let root: Root;

function setInputValue(
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string
) {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
  descriptor?.set?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;
  mockCreate.mockReset();
  mockUpdate.mockReset();
  mockCreate.mockResolvedValue("tool_new");
  mockUpdate.mockResolvedValue("tool_1");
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

describe("ToolFormModal", () => {
  it("validates short descriptions, tracks 500-char counter, and calls create with trimmed values", async () => {
    const onSaved = vi.fn();

    await act(async () => {
      root.render(<ToolFormModal onClose={vi.fn()} onSaved={onSaved} />);
    });

    const nameInput = container.querySelector("#tool-name") as HTMLInputElement;
    const categorySelect = container.querySelector(
      "#tool-category"
    ) as HTMLSelectElement;
    const conditionSelect = container.querySelector(
      "#tool-condition"
    ) as HTMLSelectElement;
    const descInput = container.querySelector(
      "#tool-description"
    ) as HTMLTextAreaElement;
    const form = container.querySelector("form") as HTMLFormElement;

    expect(nameInput.maxLength).toBe(80);
    expect(container.textContent).toContain("0/80");
    expect(descInput.maxLength).toBe(500);
    expect(container.textContent).toContain("0/500");

    // Reject < 3 chars description
    await act(async () => {
      setInputValue(nameInput, "  Hammer Drill  ");
      setInputValue(descInput, "ok");
    });
    expect(container.textContent).toContain("16/80");
    expect(container.textContent).toContain("2/500");

    await act(async () => {
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true })
      );
    });

    expect(container.textContent).toContain(
      "Please add a brief description (at least 3 characters)."
    );
    expect(mockCreate).not.toHaveBeenCalled();

    // Submit valid trimmed fields
    await act(async () => {
      setInputValue(categorySelect, "garden");
      setInputValue(conditionSelect, "like_new");
      setInputValue(descInput, "  Includes two 20V batteries.  ");
    });
    expect(container.textContent).toContain("31/500");

    await act(async () => {
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true })
      );
    });

    expect(mockCreate).toHaveBeenCalledWith({
      name: "Hammer Drill",
      category: "garden",
      condition: "like_new",
      description: "Includes two 20V batteries.",
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("calls update with trimmed fields when editing an existing tool", async () => {
    const onSaved = vi.fn();

    await act(async () => {
      root.render(
        <ToolFormModal
          initialTool={{
            _id: "tool_1" as Id<"tools">,
            name: "Camping Lantern",
            category: "camping",
            condition: "good",
            description: "Rechargeable LED lantern",
          }}
          onClose={vi.fn()}
          onSaved={onSaved}
        />
      );
    });

    const nameInput = container.querySelector("#tool-name") as HTMLInputElement;
    const descInput = container.querySelector(
      "#tool-description"
    ) as HTMLTextAreaElement;
    const form = container.querySelector("form") as HTMLFormElement;

    await act(async () => {
      setInputValue(nameInput, "  Solar Camping Lantern ");
      setInputValue(descInput, "  USB-C + solar panel included ");
    });

    await act(async () => {
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true })
      );
    });

    expect(mockUpdate).toHaveBeenCalledWith({
      toolId: "tool_1",
      name: "Solar Camping Lantern",
      category: "camping",
      condition: "good",
      description: "USB-C + solar panel included",
    });
    expect(mockCreate).not.toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledTimes(1);
  });
});
