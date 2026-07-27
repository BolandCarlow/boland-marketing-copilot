type ErrorLike = {
  message?: unknown;
  code?: unknown;
  details?: unknown;
  hint?: unknown;
};

const text = (value: unknown) => typeof value === "string" ? value.trim() : "";

/**
 * Supabase errors can cross the server-action boundary as plain objects rather
 * than Error instances. Keep their diagnostic fields so a failed sync is
 * actionable without logging credentials or Graph request URLs.
 */
export function metaSyncErrorMessage(error: unknown) {
  if (typeof error === "string" && error.trim()) return error.trim().slice(0, 500);
  if (error instanceof Error && error.message.trim()) return error.message.trim().slice(0, 500);
  if (error && typeof error === "object") {
    const value = error as ErrorLike;
    const message = text(value.message);
    const details = text(value.details);
    const hint = text(value.hint);
    const code = text(value.code);
    const fields = [message, details && details !== message ? details : "", hint && hint !== message ? hint : "", code ? `(${code})` : ""].filter(Boolean);
    if (fields.length) return fields.join(" ").slice(0, 500);
  }
  return "Meta Ads sync failed without a diagnostic message.";
}
