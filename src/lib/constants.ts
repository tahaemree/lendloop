import {
  daysBetweenUTC as convexDaysBetweenUTC,
  getTodayUTC,
  isValidIsoDate,
  rangesOverlap,
} from "../../convex/lib/dates";

export type ToolCategory =
  | "power_tools"
  | "garden"
  | "kitchen"
  | "camping"
  | "other";

export type ToolCondition = "like_new" | "good" | "fair";

export type LoanStatus =
  | "pending"
  | "approved"
  | "declined"
  | "cancelled"
  | "returned";

export type AutomationEventType =
  | "request_created"
  | "request_approved"
  | "request_declined"
  | "loan_returned"
  | "overdue_reminder_sent"
  | "automation_failed";

export type AutomationSource = "convex" | "n8n";

export type AutomationDeliveryStatus =
  | "pending"
  | "sent"
  | "recorded"
  | "failed";

export interface ApprovedRange {
  startDate: string;
  endDate: string;
}

export interface AutomationEventSummary {
  _id?: string;
  eventType: AutomationEventType;
  source?: AutomationSource;
  deliveryStatus: AutomationDeliveryStatus;
  summary?: string;
  errorDetail?: string;
  createdAt: number;
}

export const TOOL_CATEGORIES: ReadonlyArray<{
  value: ToolCategory;
  label: string;
}> = [
  { value: "power_tools", label: "Power Tools" },
  { value: "garden", label: "Garden" },
  { value: "kitchen", label: "Kitchen" },
  { value: "camping", label: "Camping" },
  { value: "other", label: "Other" },
];

export const TOOL_CONDITIONS: ReadonlyArray<{
  value: ToolCondition;
  label: string;
}> = [
  { value: "like_new", label: "Like New" },
  { value: "good", label: "Good" },
  { value: "fair", label: "Fair" },
];

export function getCategoryLabel(category: ToolCategory): string {
  const match = TOOL_CATEGORIES.find((item) => item.value === category);
  return match ? match.label : "Other";
}

export function getConditionLabel(condition: ToolCondition): string {
  const match = TOOL_CONDITIONS.find((item) => item.value === condition);
  return match ? match.label : condition;
}

export function getLoanStatusLabel(status: LoanStatus): string {
  switch (status) {
    case "pending":
      return "Pending";
    case "approved":
      return "Approved";
    case "declined":
      return "Declined";
    case "cancelled":
      return "Cancelled";
    case "returned":
      return "Returned";
  }
}

export const todayIsoDate = getTodayUTC;
export { isValidIsoDate, rangesOverlap };

export function daysBetweenUTC(fromIso: string, toIso: string): number {
  if (!isValidIsoDate(fromIso) || !isValidIsoDate(toIso)) {
    return 0;
  }
  return convexDaysBetweenUTC(fromIso, toIso);
}

export function sortLoansByPriority<
  T extends { isOverdue: boolean; status: LoanStatus; createdAt: number },
>(loans: ReadonlyArray<T>): T[] {
  const priority = (loan: T) =>
    loan.isOverdue
      ? 0
      : loan.status === "pending"
        ? 1
        : loan.status === "approved"
          ? 2
          : 3;

  return [...loans].sort((a, b) => {
    const diff = priority(a) - priority(b);
    return diff !== 0 ? diff : b.createdAt - a.createdAt;
  });
}

export function formatRelativeTime(timestampMs: number): string {
  const diffMs = Date.now() - timestampMs;
  if (diffMs < 0) return "just now";
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "1 day ago";
  if (days < 30) return `${days} days ago`;
  return new Date(timestampMs).toISOString().slice(0, 10);
}

export function formatTimestamp(timestampMs: number): string {
  const date = new Date(timestampMs);
  const isoDate = date.toISOString().slice(0, 10);
  const time = date.toISOString().slice(11, 16);
  return `${isoDate} ${time} UTC`;
}

export function extractErrorMessage(error: unknown): string {
  if (typeof error === "object" && error !== null && "data" in error) {
    const data = (error as { data?: unknown }).data;
    if (
      typeof data === "object" &&
      data !== null &&
      "message" in data &&
      typeof (data as { message?: unknown }).message === "string"
    ) {
      return (data as { message: string }).message;
    }
    if (typeof data === "string" && data.trim().length > 0) {
      return data.trim();
    }
  }
  if (error instanceof Error) {
    // Strip Convex wrapper prefix if present for clean user-facing errors
    const cleaned = error.message
      .replace(/^\[CONVEX [^\]]+\]\s*/i, "")
      .replace(/^\[Request ID: [^\]]+\]\s*/i, "")
      .replace(/^Server Error\s*/i, "")
      .replace(/^Uncaught (?:ConvexError|Error):\s*/i, "")
      .trim();
    return cleaned || "Something went wrong. Please try again.";
  }
  if (typeof error === "string" && error.trim().length > 0) {
    return error.trim();
  }
  return "Something went wrong. Please try again.";
}
