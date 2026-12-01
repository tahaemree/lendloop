import { daysBetweenUTC, isValidIsoDate } from "./dates";

export const TOOL_VALIDATION_LIMITS = {
  minNameLength: 2,
  maxNameLength: 80,
  minDescriptionLength: 3,
  maxDescriptionLength: 500,
} as const;

export const LOAN_VALIDATION_LIMITS = {
  maxSpanDays: 30,
  maxNoteLength: 500,
} as const;

export function validateToolInput(
  nameInput: string,
  descriptionInput: string,
): { ok: true; name: string; description: string } | { ok: false; message: string } {
  const name = nameInput.trim();
  const description = descriptionInput.trim();

  if (
    name.length < TOOL_VALIDATION_LIMITS.minNameLength ||
    name.length > TOOL_VALIDATION_LIMITS.maxNameLength
  ) {
    return {
      ok: false,
      message: `Tool name must be between ${TOOL_VALIDATION_LIMITS.minNameLength} and ${TOOL_VALIDATION_LIMITS.maxNameLength} characters.`,
    };
  }
  if (description.length < TOOL_VALIDATION_LIMITS.minDescriptionLength) {
    return {
      ok: false,
      message: `Tool description must be at least ${TOOL_VALIDATION_LIMITS.minDescriptionLength} characters.`,
    };
  }
  if (description.length > TOOL_VALIDATION_LIMITS.maxDescriptionLength) {
    return {
      ok: false,
      message: `Tool description cannot exceed ${TOOL_VALIDATION_LIMITS.maxDescriptionLength} characters.`,
    };
  }

  return { ok: true, name, description };
}

export function validateBorrowDatesInput(
  startDate: string,
  endDate: string,
  todayUTC: string,
): { ok: true } | { ok: false; message: string } {
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
    return {
      ok: false,
      message: "Dates must be valid YYYY-MM-DD calendar dates.",
    };
  }
  if (startDate < todayUTC) {
    return {
      ok: false,
      message: "Start date cannot be in the past.",
    };
  }
  if (startDate > endDate) {
    return {
      ok: false,
      message: "End date must be on or after start date.",
    };
  }
  if (daysBetweenUTC(startDate, endDate) > LOAN_VALIDATION_LIMITS.maxSpanDays) {
    return {
      ok: false,
      message: `Borrow window cannot exceed ${LOAN_VALIDATION_LIMITS.maxSpanDays} days.`,
    };
  }
  return { ok: true };
}

export function validateLoanNoteInput(
  noteInput?: string,
): { ok: true; note?: string } | { ok: false; message: string } {
  if (noteInput === undefined) {
    return { ok: true };
  }
  const trimmed = noteInput.trim();
  if (trimmed.length > LOAN_VALIDATION_LIMITS.maxNoteLength) {
    return {
      ok: false,
      message: `Note cannot exceed ${LOAN_VALIDATION_LIMITS.maxNoteLength} characters.`,
    };
  }
  return trimmed.length > 0 ? { ok: true, note: trimmed } : { ok: true };
}
