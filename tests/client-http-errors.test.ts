import { afterEach, expect, it, vi } from "vitest";
import { request } from "../src/api";

afterEach(() => vi.unstubAllGlobals());

it("preserves HTTP status when a proxy sends a non-JSON error page", async () => {
  vi.stubGlobal("sessionStorage", { getItem: () => null });
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response("<html>Bad gateway</html>", {
          status: 502,
          headers: { "Content-Type": "text/html" },
        }),
    ),
  );
  await expect(request("/api/live/dashboard")).rejects.toMatchObject({
    message: "Request failed",
    status: 502,
  });
});

it("rejects a malformed successful response without exposing its body", async () => {
  vi.stubGlobal("sessionStorage", { getItem: () => null });
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response("<html>Unexpected</html>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        }),
    ),
  );
  await expect(request("/api/config")).rejects.toMatchObject({
    message: "Invalid server response",
    status: 200,
  });
});

it("keeps structured API error details for JSON responses", async () => {
  vi.stubGlobal("sessionStorage", { getItem: () => null });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json(
        {
          error: "Conflict",
          details: ["Reload the listing"],
          code: "STALE",
        },
        { status: 409 },
      ),
    ),
  );
  await expect(request("/api/listings/one")).rejects.toMatchObject({
    message: "Conflict: Reload the listing",
    status: 409,
    code: "STALE",
  });
});
