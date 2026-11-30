import { AlertCircle } from "lucide-react";

interface ErrorBannerProps {
  message: string;
  compact?: boolean;
}

export function ErrorBanner({ message, compact = false }: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className={`flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] ${
        compact ? "p-3 text-xs" : "p-3.5 text-sm"
      }`}
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}
