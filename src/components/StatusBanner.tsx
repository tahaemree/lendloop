import { Check } from "lucide-react";

interface StatusBannerProps {
  message: string;
  onDismiss: () => void;
}

export function StatusBanner({ message, onDismiss }: StatusBannerProps) {
  return (
    <div
      role="status"
      className="flex items-center justify-between gap-3 rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] px-4 py-3 text-sm text-[#15803D]"
    >
      <div className="flex items-center gap-2">
        <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="text-xs font-semibold underline hover:no-underline"
      >
        Dismiss
      </button>
    </div>
  );
}
