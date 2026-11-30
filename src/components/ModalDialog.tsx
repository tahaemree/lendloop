"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

interface ModalDialogProps {
  titleId: string;
  title: string;
  headerContent?: ReactNode;
  closeLabel: string;
  disabled?: boolean;
  onClose: () => void;
  children: ReactNode;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ModalDialog({
  titleId,
  title,
  headerContent,
  closeLabel,
  disabled = false,
  onClose,
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const disabledRef = useRef(disabled);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    if (dialogRef.current) {
      const explicitTarget = dialogRef.current.querySelector<HTMLElement>(
        "[data-autofocus], [autofocus]"
      );
      if (explicitTarget) {
        explicitTarget.focus();
      } else if (!dialogRef.current.contains(document.activeElement)) {
        const firstFocusable =
          dialogRef.current.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
        (firstFocusable ?? dialogRef.current).focus();
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (!disabledRef.current) {
          onCloseRef.current();
        }
        return;
      }

      if (event.key === "Tab" && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter(
          (el) => el.offsetParent !== null || el === document.activeElement
        );

        if (focusable.length === 0) {
          event.preventDefault();
          dialogRef.current.focus();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;

        if (event.shiftKey) {
          if (active === first || !dialogRef.current.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !dialogRef.current.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused && typeof previouslyFocused.focus === "function") {
        previouslyFocused.focus();
      }
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#1C1917]/40 p-4 backdrop-blur-[1px]"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !disabled) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="w-full max-w-lg rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-6 focus:outline-none"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E7E5E4] pb-4">
          <div>
            <h2
              id={titleId}
              className="text-lg font-semibold text-[#1C1917]"
            >
              {title}
            </h2>
            {headerContent}
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={disabled}
            aria-label={closeLabel}
            className="rounded-md p-1.5 text-[#57534E] transition-colors hover:bg-[#F5F4F0] hover:text-[#1C1917]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {children}
      </div>
    </div>
  );
}
