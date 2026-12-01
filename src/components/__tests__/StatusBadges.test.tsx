// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutomationBadge, LoanStatusBadge } from "../StatusBadges";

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
  vi.useRealTimers();
});

describe("StatusBadges", () => {
  it("overrides approved status with Overdue when isOverdue is true", async () => {
    await act(async () => {
      root.render(<LoanStatusBadge status="approved" isOverdue />);
    });
    expect(container.textContent).toBe("Overdue");

    await act(async () => {
      root.render(<LoanStatusBadge status="returned" isOverdue />);
    });
    expect(container.textContent).toBe("Returned");
  });

  it("renders AutomationBadge for failed delivery, reminders, and null when empty", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));

    await act(async () => {
      root.render(<AutomationBadge />);
    });
    expect(container.innerHTML).toBe("");

    await act(async () => {
      root.render(
        <AutomationBadge
          lastReminderSentAt={Date.now() - 2 * 24 * 3_600_000}
          reminderCount={2}
        />
      );
    });
    expect(container.textContent).toContain("Reminder sent 2 days ago (2 total)");

    await act(async () => {
      root.render(
        <AutomationBadge
          recentAutomationEvents={[
            {
              eventType: "request_approved",
              deliveryStatus: "failed",
              errorDetail: "HTTP 502 from n8n",
              createdAt: Date.now() - 10 * 60_000,
            },
          ]}
        />
      );
    });
    expect(container.textContent).toContain("Notification delayed · 10m ago");
    expect(container.textContent).not.toContain("HTTP 502 from n8n");
    const badgeEl = container.querySelector("span");
    expect(badgeEl?.getAttribute("title")).not.toContain("HTTP 502 from n8n");
    expect(badgeEl?.getAttribute("aria-label")).toContain(
      "Notification delayed · 10m ago"
    );
    expect(badgeEl?.getAttribute("aria-label")).not.toContain(
      "HTTP 502 from n8n"
    );
  });
});
