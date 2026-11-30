// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PublicToolList, type PublicToolItem } from "../PublicToolList";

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

describe("PublicToolList", () => {
  it("renders the civic headline, sign-in CTA, and only tool name and category with zero owner PII", async () => {
    const mockTools: PublicToolItem[] = [
      {
        _id: "tool_1",
        name: "DeWalt 20V Cordless Drill",
        category: "power_tools",
      },
      {
        _id: "tool_2",
        name: "Fiskars Telescoping Loppers",
        category: "garden",
      },
    ];

    await act(async () => {
      root.render(<PublicToolList tools={mockTools} />);
    });

    const heading = container.querySelector("h1");
    expect(heading?.textContent).toBe(
      "Borrow what you need. Lend what you don’t."
    );

    const buttons = Array.from(container.querySelectorAll("button"));
    expect(
      buttons.some((btn) => btn.textContent?.includes("Sign in to lend or borrow"))
    ).toBe(true);

    const listItems = Array.from(container.querySelectorAll("li"));
    expect(listItems).toHaveLength(2);
    expect(listItems[0]?.textContent).toContain("DeWalt 20V Cordless Drill");
    expect(listItems[0]?.textContent).toContain("Power Tools");
    expect(listItems[1]?.textContent).toContain("Fiskars Telescoping Loppers");
    expect(listItems[1]?.textContent).toContain("Garden");

    // Ensures no borrow actions, condition labels, or owner PII leak on the public board
    const fullText = container.textContent ?? "";
    expect(fullText).not.toMatch(/Request to Borrow/i);
    expect(fullText).not.toMatch(/Trusted Lender/i);
    expect(fullText).not.toMatch(/Like New/i);
    expect(fullText).not.toContain("@");
  });

  it("renders a clean empty state when no public tools are available", async () => {
    await act(async () => {
      root.render(<PublicToolList tools={[]} />);
    });

    expect(container.textContent).toContain(
      "No tools are listed as available right now."
    );
  });
});
