import { AlertCircle, X } from "lucide-react";

interface ErrorBannerProps {
  message: string;
  compact?: boolean;
  onDismiss?: () => void;
}

export function ErrorBanner({
  message,
  compact = false,
  onDismiss,
}: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className={`flex items-start justify-between gap-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] ${
        compact ? "p-3 text-xs" : "p-3.5 text-sm"
      }`}
    >
      <div className="flex items-start gap-2">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </div>

      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss error"
          className="shrink-0 rounded p-0.5 text-[#B91C1C] transition-colors hover:bg-[#FEE2E2]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
