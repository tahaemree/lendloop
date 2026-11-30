import {
  Bell,
  AlertCircle,
  CheckCircle2,
  Clock,
  Hammer,
  Package,
  ShieldCheck,
  Sprout,
  Tent,
  Utensils,
  XCircle,
} from "lucide-react";
import {
  type AutomationDeliveryStatus,
  type AutomationEventSummary,
  type LoanStatus,
  type ToolCategory,
  type ToolCondition,
  formatRelativeTime,
  getCategoryLabel,
  getConditionLabel,
  getLoanStatusLabel,
} from "../lib/constants";

function CategoryIcon({ category }: { category: ToolCategory }) {
  switch (category) {
    case "power_tools":
      return <Hammer className="h-3 w-3 shrink-0" aria-hidden="true" />;
    case "garden":
      return <Sprout className="h-3 w-3 shrink-0" aria-hidden="true" />;
    case "kitchen":
      return <Utensils className="h-3 w-3 shrink-0" aria-hidden="true" />;
    case "camping":
      return <Tent className="h-3 w-3 shrink-0" aria-hidden="true" />;
    case "other":
      return <Package className="h-3 w-3 shrink-0" aria-hidden="true" />;
  }
}

export function CategoryBadge({ category }: { category: ToolCategory }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-[#E7E5E4] bg-[#F5F4F0] px-2 py-0.5 text-xs font-medium text-[#44403C]">
      <CategoryIcon category={category} />
      <span>{getCategoryLabel(category)}</span>
    </span>
  );
}

export function ConditionBadge({ condition }: { condition: ToolCondition }) {
  const styles =
    condition === "like_new"
      ? "border-[#BBF7D0] bg-[#ECFDF5] text-[#15803D]"
      : condition === "good"
        ? "border-[#E7E5E4] bg-[#FAF9F6] text-[#1C1917]"
        : "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]";

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${styles}`}
    >
      {getConditionLabel(condition)}
    </span>
  );
}

export function AvailabilityBadge({
  isAvailableToday,
}: {
  isAvailableToday: boolean;
}) {
  if (isAvailableToday) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-[#BBF7D0] bg-[#ECFDF5] px-2 py-0.5 text-xs font-medium text-[#15803D]">
        <span
          className="h-1.5 w-1.5 rounded-full bg-[#15803D]"
          aria-hidden="true"
        />
        Available today
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-xs font-medium text-[#B45309]">
      <span
        className="h-1.5 w-1.5 rounded-full bg-[#B45309]"
        aria-hidden="true"
      />
      Checked out today
    </span>
  );
}

export function TrustedLenderBadge() {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md border border-[#C7D2FE] bg-[#EEF2FF] px-2 py-0.5 text-xs font-medium text-[#3730A3]"
      title="Verified neighborhood lender with reliable handoffs"
    >
      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
      Trusted Lender
    </span>
  );
}

export function LoanStatusBadge({
  status,
  isOverdue = false,
}: {
  status: LoanStatus;
  isOverdue?: boolean;
}) {
  if (isOverdue && status === "approved") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-xs font-medium text-[#B91C1C]">
        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
        Overdue
      </span>
    );
  }

  switch (status) {
    case "approved":
    case "returned":
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-[#BBF7D0] bg-[#ECFDF5] px-2 py-0.5 text-xs font-medium text-[#15803D]">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          {getLoanStatusLabel(status)}
        </span>
      );
    case "pending":
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-xs font-medium text-[#B45309]">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          {getLoanStatusLabel(status)}
        </span>
      );
    case "declined":
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-xs font-medium text-[#B91C1C]">
          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
          {getLoanStatusLabel(status)}
        </span>
      );
    case "cancelled":
      return (
        <span className="inline-flex items-center rounded-md border border-[#E7E5E4] bg-[#F5F4F0] px-2 py-0.5 text-xs font-medium text-[#57534E]">
          {getLoanStatusLabel(status)}
        </span>
      );
  }
}

export function DeliveryStatusBadge({
  status,
}: {
  status: AutomationDeliveryStatus;
}) {
  const style =
    status === "sent"
      ? "border-[#BBF7D0] bg-[#ECFDF5] text-[#15803D]"
      : status === "failed"
        ? "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
        : status === "pending"
          ? "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]"
          : "border-[#E7E5E4] bg-[#F5F4F0] text-[#57534E]";

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-xs font-medium ${style}`}
    >
      {status}
    </span>
  );
}

export function AutomationBadge({
  lastReminderSentAt,
  reminderCount = 0,
  recentAutomationEvents,
}: {
  lastReminderSentAt?: number | null;
  reminderCount?: number;
  recentAutomationEvents?: AutomationEventSummary[];
}) {
  const latestEvent =
    recentAutomationEvents && recentAutomationEvents.length > 0
      ? recentAutomationEvents[0]
      : undefined;

  if (!lastReminderSentAt && !reminderCount && !latestEvent) {
    return null;
  }

  const isFailure = latestEvent?.deliveryStatus === "failed";

  let text = "";
  let title: string | undefined;
  let failureDetail: string | undefined;

  if (isFailure) {
    text = `Notification failed · ${formatRelativeTime(latestEvent.createdAt)}`;
    failureDetail = latestEvent.errorDetail;
    title =
      latestEvent.errorDetail ??
      "Automated notification delivery failed. An admin can inspect the Automation Events Log.";
  } else if (lastReminderSentAt) {
    text = `Reminder sent ${formatRelativeTime(lastReminderSentAt)}`;
    if (reminderCount > 1) {
      text += ` (${reminderCount} total)`;
    }
  } else if (reminderCount > 0) {
    text = `${reminderCount} reminder${reminderCount === 1 ? "" : "s"} sent`;
  } else if (latestEvent) {
    const label = latestEvent.eventType.replaceAll("_", " ");
    text = `${label} · ${formatRelativeTime(latestEvent.createdAt)}`;
    title = latestEvent.summary;
  }

  return (
    <span
      title={title}
      aria-label={failureDetail ? `${text}: ${failureDetail}` : text}
      className={`inline-flex flex-wrap items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${
        isFailure
          ? "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
          : "border-[#E7E5E4] bg-[#FAF9F6] text-[#57534E]"
      }`}
    >
      <Bell className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{text}</span>
      {failureDetail && (
        <span className="font-mono text-[11px] font-normal text-[#991B1B]">
          ({failureDetail})
        </span>
      )}
    </span>
  );
}
