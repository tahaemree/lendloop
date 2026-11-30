"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import { AlertCircle, X } from "lucide-react";
import { api, type Id } from "../lib/convex";
import {
  TOOL_CATEGORIES,
  TOOL_CONDITIONS,
  type ToolCategory,
  type ToolCondition,
  extractErrorMessage,
} from "../lib/constants";

export interface EditableTool {
  _id: Id<"tools">;
  name: string;
  category: ToolCategory;
  condition: ToolCondition;
  description: string;
}

interface ToolFormModalProps {
  initialTool?: EditableTool | null;
  onClose: () => void;
  onSaved: () => void;
}

export function ToolFormModal({
  initialTool,
  onClose,
  onSaved,
}: ToolFormModalProps) {
  const createTool = useMutation(api.tools.create);
  const updateTool = useMutation(api.tools.update);
  const isEditing = Boolean(initialTool);

  const [name, setName] = useState(initialTool?.name ?? "");
  const [category, setCategory] = useState<ToolCategory>(
    initialTool?.category ?? "power_tools"
  );
  const [condition, setCondition] = useState<ToolCondition>(
    initialTool?.condition ?? "good"
  );
  const [description, setDescription] = useState(
    initialTool?.description ?? ""
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, submitting]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedDescription = description.trim();

    if (trimmedName.length < 2) {
      setError("Tool name must be at least 2 characters.");
      return;
    }
    if (trimmedDescription.length < 3) {
      setError("Please add a brief description (at least 3 characters).");
      return;
    }

    setSubmitting(true);
    try {
      if (initialTool) {
        await updateTool({
          toolId: initialTool._id,
          name: trimmedName,
          category,
          condition,
          description: trimmedDescription,
        });
      } else {
        await createTool({
          name: trimmedName,
          category,
          condition,
          description: trimmedDescription,
        });
      }
      onSaved();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/40 p-4 backdrop-blur-[1px]"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tool-form-title"
        className="w-full max-w-lg rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-6"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E7E5E4] pb-4">
          <div>
            <h2
              id="tool-form-title"
              className="text-lg font-semibold text-[#1C1917]"
            >
              {isEditing ? "Edit tool listing" : "List a tool to lend"}
            </h2>
            <p className="mt-0.5 text-sm text-[#57534E]">
              Neighbors see your display name, condition, and availability.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close tool form dialog"
            className="rounded-md p-1.5 text-[#57534E] transition-colors hover:bg-[#F5F4F0] hover:text-[#1C1917]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="tool-name"
              className="block text-xs font-medium text-[#1C1917]"
            >
              Tool name
            </label>
            <input
              id="tool-name"
              type="text"
              required
              autoFocus
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g., DeWalt 20V Cordless Hammer Drill"
              className="mt-1 w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#78716C]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="tool-category"
                className="block text-xs font-medium text-[#1C1917]"
              >
                Category
              </label>
              <select
                id="tool-category"
                value={category}
                onChange={(event) =>
                  setCategory(event.target.value as ToolCategory)
                }
                className="mt-1 w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1C1917]"
              >
                {TOOL_CATEGORIES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="tool-condition"
                className="block text-xs font-medium text-[#1C1917]"
              >
                Condition
              </label>
              <select
                id="tool-condition"
                value={condition}
                onChange={(event) =>
                  setCondition(event.target.value as ToolCondition)
                }
                className="mt-1 w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1C1917]"
              >
                {TOOL_CONDITIONS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="tool-description"
              className="block text-xs font-medium text-[#1C1917]"
            >
              Description &amp; accessories
            </label>
            <textarea
              id="tool-description"
              rows={3}
              required
              maxLength={500}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Include batteries, blades, safety notes, or porch pickup hours."
              className="mt-1 w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#78716C]"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#B91C1C]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-[#E7E5E4] pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1C1917] transition-colors hover:bg-[#FAF9F6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting
                ? isEditing
                  ? "Saving..."
                  : "Publishing..."
                : isEditing
                  ? "Save changes"
                  : "Publish listing"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
