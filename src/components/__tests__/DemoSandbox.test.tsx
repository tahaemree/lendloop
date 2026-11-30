// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DemoSandbox } from "../DemoSandbox";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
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
});

describe("DemoSandbox", () => {
  it("renders interactive workspace, switches between Member, Admin, and Public personas, and resets cleanly", async () => {
    await act(async () => {
      root.render(<DemoSandbox />);
    });

    expect(container.textContent).toContain("Interactive UI Demo Sandbox");
    expect(container.textContent).toContain("Welcome back, Maya Chen");
    expect(container.textContent).toContain("DeWalt 20V Cordless Hammer Drill");
    expect(container.textContent).not.toContain("Admin Panel");

    // Switch to Admin persona
    const adminBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("Samira Patel")
    ) as HTMLButtonElement;
    await act(async () => {
      adminBtn.click();
    });

    expect(container.textContent).toContain("Welcome back, Samira Patel");
    expect(container.textContent).toContain("Admin Panel");

    // Switch to Public signed-out persona
    const publicBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("Public (Signed-out)")
    ) as HTMLButtonElement;
    await act(async () => {
      publicBtn.click();
    });

    expect(container.textContent).toContain(
      "Borrow what you need. Lend what you don’t."
    );
    expect(container.textContent).not.toContain("Request to Borrow");

    // Clicking "Sign in to lend or borrow" returns to Maya's workspace
    const signInBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent === "Sign in to lend or borrow"
    ) as HTMLButtonElement;
    await act(async () => {
      signInBtn.click();
    });

    expect(container.textContent).toContain("Welcome back, Maya Chen");
  });
});
