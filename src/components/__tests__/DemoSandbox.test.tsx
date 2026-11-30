// @vitest-environment jsdom
import { act, useContext } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DemoStoreContext,
  DemoStoreProvider,
  type DemoStoreValue,
} from "../../lib/demo-store";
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

    // Select My Listings tab as Samira, then switch back to Maya — key={demo.persona} resets active tab to All Tools
    const myListingsTab = Array.from(
      container.querySelectorAll('[role="tab"]')
    ).find((tab) => tab.textContent === "My Listings") as HTMLButtonElement;
    await act(async () => {
      myListingsTab.click();
    });
    expect(myListingsTab.getAttribute("aria-selected")).toBe("true");

    const mayaBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("Maya Chen")
    ) as HTMLButtonElement;
    await act(async () => {
      mayaBtn.click();
    });
    const allToolsTab = Array.from(
      container.querySelectorAll('[role="tab"]')
    ).find((tab) => tab.textContent === "All Tools") as HTMLButtonElement;
    expect(allToolsTab.getAttribute("aria-selected")).toBe("true");

    // Verify tool removal declines pending loan cleanly and Reset Demo Data restores it
    const mayaListingsTab = Array.from(
      container.querySelectorAll('[role="tab"]')
    ).find((tab) => tab.textContent === "My Listings") as HTMLButtonElement;
    await act(async () => {
      mayaListingsTab.click();
    });
    const drillCard = Array.from(container.querySelectorAll("li")).find((li) =>
      li.textContent?.includes("DeWalt 20V Cordless Hammer Drill")
    ) as HTMLLIElement;
    const drillDeleteBtn = Array.from(
      drillCard.querySelectorAll("button")
    ).find((btn) => btn.textContent?.includes("Delete")) as HTMLButtonElement;
    await act(async () => {
      drillDeleteBtn.click();
    });
    const confirmDeleteBtn = Array.from(
      drillCard.querySelectorAll("button")
    ).find((btn) => btn.textContent === "Confirm delete") as HTMLButtonElement;
    await act(async () => {
      confirmDeleteBtn.click();
    });
    expect(container.textContent).toContain(
      'Removed "DeWalt 20V Cordless Hammer Drill" from neighborhood listings.'
    );

    // Check Incoming Requests (All) shows the pending request was marked Declined (not Cancelled)
    const incomingTab = Array.from(
      container.querySelectorAll('[role="tab"]')
    ).find((tab) =>
      tab.textContent?.includes("Incoming Requests")
    ) as HTMLButtonElement;
    await act(async () => {
      incomingTab.click();
    });
    const allFilterBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent === "All"
    ) as HTMLButtonElement;
    await act(async () => {
      allFilterBtn.click();
    });
    expect(container.textContent).toContain("DeWalt 20V Cordless Hammer Drill");
    expect(container.textContent).toContain("Declined");

    // Reset Demo Data restores the removed tool and shows "Demo reset" feedback
    const resetBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("Reset Demo Data")
    ) as HTMLButtonElement;
    await act(async () => {
      resetBtn.click();
    });
    expect(container.textContent).toContain("Demo reset");
    expect(container.textContent).toContain("All Tools");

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

  it("allows admins to mark another owner's approved loan returned and handles sequential mutations without stale state", async () => {
    let storeApi: DemoStoreValue | null = null;

    function StoreProbe() {
      storeApi = useContext(DemoStoreContext);
      return null;
    }

    await act(async () => {
      root.render(
        <DemoStoreProvider initialPersona="samira">
          <StoreProbe />
        </DemoStoreProvider>
      );
    });

    expect(storeApi).not.toBeNull();

    await act(async () => {
      await storeApi!.runMutation("loans:markReturned", {
        loanId: "demo_loan_overdue",
      });
      await storeApi!.runMutation("tools:create", {
        name: "Bosch Laser Level",
        category: "power_tools",
        condition: "like_new",
        description: "Self-leveling cross-line laser level.",
      });
    });

    const allLoans = storeApi!.runQuery("admin:listAllLoans", {}) as Array<{
      _id: string;
      status: string;
    }>;
    expect(
      allLoans.find((l) => l._id === "demo_loan_overdue")?.status
    ).toBe("returned");

    const myTools = storeApi!.runQuery("tools:listMine", {}) as Array<{
      name: string;
    }>;
    expect(myTools.some((t) => t.name === "Bosch Laser Level")).toBe(true);
  });
});
