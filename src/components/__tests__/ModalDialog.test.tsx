// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ModalDialog } from "../ModalDialog";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;
  document.body.style.overflow = "auto";
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  document.body.style.overflow = "";
});

describe("ModalDialog", () => {
  it("focuses [data-autofocus], preserves focus across disabled toggles, guards Escape, and restores overflow/focus on close", async () => {
    const onClose = vi.fn();

    function Harness() {
      const [open, setOpen] = useState(false);
      const [disabled, setDisabled] = useState(false);

      return (
        <div>
          <button
            type="button"
            data-testid="opener"
            onClick={() => setOpen(true)}
          >
            Open modal
          </button>

          {open && (
            <ModalDialog
              titleId="test-dialog-title"
              title="Test dialog"
              closeLabel="Close test dialog"
              disabled={disabled}
              onClose={() => {
                onClose();
                setOpen(false);
              }}
            >
              <div>
                <input type="text" data-autofocus aria-label="First field" />
                <button
                  type="button"
                  data-testid="toggle-disabled"
                  onClick={() => setDisabled((prev) => !prev)}
                >
                  Toggle disabled
                </button>
              </div>
            </ModalDialog>
          )}
        </div>
      );
    }

    await act(async () => {
      root.render(<Harness />);
    });

    const opener = container.querySelector(
      '[data-testid="opener"]'
    ) as HTMLButtonElement;
    opener.focus();
    expect(document.activeElement).toBe(opener);

    // Open modal
    await act(async () => {
      opener.click();
    });

    const autofocusInput = container.querySelector(
      "[data-autofocus]"
    ) as HTMLInputElement;
    expect(autofocusInput).not.toBeNull();
    expect(document.activeElement).toBe(autofocusInput);
    expect(document.body.style.overflow).toBe("hidden");

    // Toggle disabled false -> true -> false while modal stays open; focus must stay inside modal
    const toggleBtn = container.querySelector(
      '[data-testid="toggle-disabled"]'
    ) as HTMLButtonElement;
    toggleBtn.focus();
    expect(document.activeElement).toBe(toggleBtn);

    await act(async () => {
      toggleBtn.click(); // disabled -> true
    });
    expect(document.activeElement).toBe(toggleBtn);
    expect(document.body.style.overflow).toBe("hidden");

    // Pressing Escape while disabled=true must NOT call onClose
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => {
      toggleBtn.click(); // disabled -> false
    });
    expect(document.activeElement).toBe(toggleBtn);
    expect(document.body.style.overflow).toBe("hidden");

    // Pressing Escape while disabled=false calls onClose, unmounts, and restores overflow + opener focus
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.style.overflow).toBe("auto");
    expect(document.activeElement).toBe(opener);
  });
});
