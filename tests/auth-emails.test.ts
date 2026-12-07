import { describe, it, expect } from "vitest";
import { readFile } from "node:fs/promises";
import {
  authEmailTemplate,
  emailDefinitions,
} from "../scripts/build-auth-emails";

describe("SellerPiece authentication emails", () => {
  it("ships five editable emails with compatible layouts, security copy and fallback links", async () => {
    for (const definition of emailDefinitions) {
      const html = await readFile(
        `supabase/templates/${definition.file}`,
        "utf8",
      );
      expect(html).toContain("SellerPiece");
      expect(html).not.toContain("SellerLayer");
      expect(html).not.toMatch(/SellerPlus|Ledgerboard|<script|<form/i);
      expect(html).toMatch(/name="viewport"/);
      expect(html).toContain('role="presentation"');
      expect(html).toContain("{{ .Email }}");
      expect(html.replace(/\s+/g, " ")).toContain("Never share your password");
      expect(html.replace(/\s+/g, " ")).toContain(
        "copy this address into your browser",
      );
      if (definition.file === "password_changed.html")
        expect(html).not.toContain("{{ .TokenHash }}");
      else
        expect(
          html.match(/{{\s*\.(TokenHash|ConfirmationURL)\s*}}/g)?.length,
        ).toBeGreaterThanOrEqual(3);
    }
  });
  it("allows only public HTTPS logo URLs and escapes HTML attributes", () => {
    for (const logo of [
      "http://example.com/logo.png",
      "https://user:secret@example.com/logo.png",
      "javascript:alert(1)",
    ])
      expect(() => authEmailTemplate(emailDefinitions[0], logo)).toThrow();
    const html = authEmailTemplate(
      emailDefinitions[0],
      'https://example.com/logo.png?x="&v=1',
    );
    expect(html).toContain('alt="SellerPiece"');
    expect(html).toContain("&quot;&amp;v=1");
  });
});
