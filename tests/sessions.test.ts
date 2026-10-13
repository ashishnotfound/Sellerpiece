import { describe, it, expect } from "vitest";
import type { Response } from "express";
import { writeSession, parseSession } from "../server/sessions";
describe("server cookie sessions", () => {
  it("sets encrypted HttpOnly, SameSite and Secure cookies without exposing tokens", () => {
    process.env.TOKEN_ENCRYPTION_KEY = "ab".repeat(32);
    process.env.APP_URL = "https://ledger.example";
    let captured: {
      name: string;
      value: string;
      options: Record<string, unknown>;
    } | null = null;
    const response = {
      cookie: (
        name: string,
        value: string,
        options: Record<string, unknown>,
      ) => {
        captured = { name, value, options };
      },
    } as unknown as Response;
    const tokens = {
      access_token: "jwt",
      refresh_token: "refresh",
      expires_at: 1234567890,
    };
    writeSession(response, tokens);
    const result = captured as unknown as {
      name: string;
      value: string;
      options: Record<string, unknown>;
    };
    expect(result.options).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      path: "/api",
    });
    expect(result.value).not.toContain("jwt");
    expect(
      parseSession(
        `${result.name}=${result.value}`,
        process.env.TOKEN_ENCRYPTION_KEY,
      ),
    ).toEqual(tokens);
    delete process.env.TOKEN_ENCRYPTION_KEY;
    delete process.env.APP_URL;
  });
  it("rejects malformed or forged encrypted cookie values", () => {
    expect(
      parseSession("ledgerboard_session=forged", "ab".repeat(32)),
    ).toBeNull();
    expect(parseSession(undefined, "ab".repeat(32))).toBeNull();
  });
});
