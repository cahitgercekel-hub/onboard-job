import { describe, it, expect } from "vitest";
import { userMessage, userMessageSync } from "@/lib/userError";

const FALLBACK = "Couldn't save your change. Please try again.";
const fnError = (status: number, body: unknown) => ({
  message: "Edge Function returned a non-2xx status code",
  context: new Response(JSON.stringify(body), { status }),
});

describe("userMessage", () => {
  it("hides SDK wording and shows the function's own plain message", async () => {
    const msg = await userMessage(fnError(400, { error: "Upload a baseline CV in Settings first." }), FALLBACK);
    expect(msg).toBe("Upload a baseline CV in Settings first.");
  });

  it("maps rate limits, quota and expired sessions to actionable text", async () => {
    expect(await userMessage(fnError(429, { error: "Rate limit exceeded." }), FALLBACK)).toMatch(/wait a minute/);
    expect(await userMessage(fnError(402, { error: "AI credits exhausted. Add credits in Settings → Workspace → Usage." }), FALLBACK))
      .toMatch(/quota is used up.*tracker still works/);
    expect(await userMessage({ message: "JWT expired" }, FALLBACK)).toMatch(/sign in again/);
  });

  it("explains network failures", async () => {
    expect(await userMessage(new TypeError("Failed to fetch"), FALLBACK)).toMatch(/internet connection/);
  });

  it("never shows database internals", async () => {
    const pg = { message: 'new row violates row-level security policy for table "jobs"', code: "42501" };
    expect(await userMessage(pg, FALLBACK)).toMatch(/permission/);
    expect(await userMessage({ message: 'column "foo" does not exist', code: "42703" }, FALLBACK)).toBe(FALLBACK);
  });

  it("passes our own plain sentences through", async () => {
    expect(await userMessage(new Error("Add a job description first."), FALLBACK)).toBe("Add a job description first.");
  });
});

describe("userMessageSync (sign-in)", () => {
  it("explains the closed beta instead of the raw auth error", () => {
    expect(userMessageSync({ message: "Signups not allowed for this instance" }, "x")).toMatch(/closed beta.*demo/);
  });
  it("gives a clear wrong-password message", () => {
    expect(userMessageSync({ message: "Invalid login credentials" }, "x")).toMatch(/incorrect/);
  });
});
