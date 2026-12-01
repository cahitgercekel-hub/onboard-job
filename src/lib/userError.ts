// Turns technical errors (Supabase, edge functions, network) into messages a user can act on:
// what happened + what to do next. Raw messages like "Edge Function returned a non-2xx status
// code" or "Signups not allowed for this instance" never reach the screen.

type MaybeError = {
  message?: unknown;
  code?: unknown;
  status?: unknown;
  context?: unknown;
  name?: unknown;
} | null | undefined;

const OFFLINE = "Couldn't reach the server. Check your internet connection and try again.";
const SESSION = "Your session has expired. Please sign in again.";
const RATE_LIMIT = "Too many AI requests right now. Please wait a minute and try again.";
const QUOTA = "AI features are paused for now because this beta's AI quota is used up. The tracker still works; please try AI again later.";
const SIGNUPS_CLOSED = "ONboard is in a closed beta, so new accounts can't be created yet. You can try the demo instead, or email info@cahitgercekel.com for access.";

function text(v: unknown): string {
  return typeof v === "string" ? v : "";
}

/** Messages written for developers (SDK, database, HTTP) rather than for people. */
const TECHNICAL = /non-2xx|edge function|status code|fetch|jwt|postgres|violates|relation|column|syntax|undefined|null|json|typeerror|pgrst|duplicate key|permission denied|row-level|credits|workspace|lovable_api_key|configured|internal/i;

/** Reads the JSON body of a failed edge-function call (supabase-js FunctionsHttpError.context). */
async function functionBody(ctx: unknown): Promise<{ status?: number; error?: string }> {
  if (!ctx || typeof (ctx as Response).clone !== "function") return {};
  const res = ctx as Response;
  try {
    const body = await res.clone().json();
    return { status: res.status, error: text(body?.error) };
  } catch {
    return { status: res.status };
  }
}

/**
 * @param fallback what to show when the cause is unknown, phrased as "what happened. what to do",
 *                 e.g. "Couldn't save the job. Please try again."
 */
export async function userMessage(err: unknown, fallback: string): Promise<string> {
  const e = err as MaybeError;
  const message = text(e?.message);

  if (/failed to fetch|networkerror|load failed|network request failed/i.test(message)) return OFFLINE;
  if (/signups? not allowed|signup.*disabled/i.test(message)) return SIGNUPS_CLOSED;
  if (/jwt expired|invalid jwt|refresh token|not authenticated/i.test(message)) return SESSION;

  const { status, error } = await functionBody(e?.context);
  const code = status ?? (typeof e?.status === "number" ? e.status : undefined);
  if (code === 401) return SESSION;
  if (code === 402) return QUOTA;
  if (code === 429) return RATE_LIMIT;
  // Our own edge functions already return plain, actionable sentences.
  if (error && !TECHNICAL.test(error)) return error;

  const pgCode = text(e?.code);
  if (pgCode === "42501") return "You don't have permission to change this item. Try reloading the page.";
  if (pgCode === "23505") return "This already exists, so nothing was added.";

  // Plain sentences thrown by our own code (or returned by our edge functions) pass through.
  if (message && message.length <= 240 && !TECHNICAL.test(message)) return message;
  return fallback;
}

/** Synchronous variant for places that cannot await; skips the edge-function body. */
export function userMessageSync(err: unknown, fallback: string): string {
  const message = text((err as MaybeError)?.message);
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(message)) return OFFLINE;
  if (/signups? not allowed|signup.*disabled/i.test(message)) return SIGNUPS_CLOSED;
  if (/jwt expired|invalid jwt|refresh token|not authenticated/i.test(message)) return SESSION;
  if (/invalid login credentials/i.test(message)) return "Email or password is incorrect. Check them and try again, or reset your password.";
  if (message && message.length <= 240 && !TECHNICAL.test(message)) return message;
  return fallback;
}
