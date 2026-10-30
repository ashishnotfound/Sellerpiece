import { describe, it, expect } from "vitest";
import {
  credentialInput,
  sealConnection,
  openConnection,
  connectionFailure,
} from "../server/amazon-connection";
import { AmazonReadError } from "../server/amazon-private";
import { lwaToken } from "../server/amazon";
const owner = {
  userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  tenantId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
};
const input = {
  clientId: "amzn1.application-oa2-client.synthetic",
  clientSecret: "synthetic-secret-only",
  refreshToken: "synthetic-refresh-only",
  sellerId: "OWNERSELLER",
  marketplace: "IN" as const,
};
describe("private credential boundary", () => {
  it("classifies actual LWA errors without retaining provider descriptions and uses supplied credentials", async () => {
    for (const [error, code, status] of [
      ["invalid_client", "AMAZON_INVALID_CLIENT", 400],
      ["invalid_grant", "AMAZON_TOKEN_REVOKED", 400],
      ["server_error", "AMAZON_TEMPORARY_FAILURE", 503],
    ] as const) {
      const fetcher: typeof fetch = async (url, options) => {
        expect(String(url)).toBe("https://api.amazon.com/auth/o2/token");
        expect(options?.redirect).toBe("error");
        expect(
          new URLSearchParams(options?.body as URLSearchParams).get(
            "client_secret",
          ),
        ).toBe(input.clientSecret);
        return new Response(
          JSON.stringify({ error, error_description: input.clientSecret }),
          { status },
        );
      };
      await expect(
        lwaToken("sp", { refreshToken: input.refreshToken }, fetcher, input),
      ).rejects.toMatchObject({ code, status });
      try {
        await lwaToken(
          "sp",
          { refreshToken: input.refreshToken },
          fetcher,
          input,
        );
      } catch (e) {
        expect((e as Error).message).not.toContain(input.clientSecret);
      }
    }
  });
  it("strictly validates credentials without accepting authority or endpoints", () => {
    expect(credentialInput.safeParse(input).success).toBe(true);
    for (const value of [
      { ...input, tenantId: owner.tenantId },
      { ...input, refreshToken: "" },
      { ...input, sellerId: "../seller" },
      { ...input, marketplace: "DE" },
      { ...input, clientSecret: "x".repeat(9000) },
    ])
      expect(credentialInput.safeParse(value).success).toBe(false);
  });
  it("authenticates encryption and binds every decrypted envelope to owner, tenant and revision", () => {
    const revision = "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      key = "a".repeat(64);
    const sealed = sealConnection(input, owner, revision, key);
    expect(sealed).not.toContain(input.clientSecret);
    expect(sealed).not.toContain(input.refreshToken);
    expect(openConnection(sealed, owner, revision, key)).toEqual(input);
    expect(() =>
      openConnection(
        sealed,
        { ...owner, tenantId: owner.userId },
        revision,
        key,
      ),
    ).toThrow();
    expect(() => openConnection(sealed, owner, owner.userId, key)).toThrow();
    expect(() =>
      openConnection(sealed, owner, revision, "b".repeat(64)),
    ).toThrow();
    expect(() =>
      openConnection(sealed.slice(0, -3) + "abc", owner, revision, key),
    ).toThrow();
  });
  it("maps failures to fixed safe messages, never upstream bodies", () => {
    expect(connectionFailure(new AmazonReadError(403, 1000)).code).toBe(
      "AMAZON_PERMISSION_REQUIRED",
    );
    expect(connectionFailure(new AmazonReadError(429, 4000))).toMatchObject({
      status: 429,
      retryAfter: 4,
    });
    expect(
      JSON.stringify(connectionFailure(new Error(input.clientSecret))),
    ).not.toContain(input.clientSecret);
  });
});
