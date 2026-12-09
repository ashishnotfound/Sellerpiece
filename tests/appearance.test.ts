import { expect, it } from "vitest";
import {
  accessibleAccent,
  defaultAppearance,
  parseAppearance,
  preferenceKey,
} from "../src/ui/appearance";

it("falls back to the approved defaults for invalid stored versions and colors", () => {
  expect(parseAppearance({ ...defaultAppearance, version: 2 })).toEqual(
    defaultAppearance,
  );
  expect(parseAppearance({ ...defaultAppearance, theme: "unknown" })).toEqual(
    defaultAppearance,
  );
  expect(
    parseAppearance({ ...defaultAppearance, customAccent: "#000000" }),
  ).toEqual(defaultAppearance);
  expect(accessibleAccent("#477bb0")).toBe(true);
  expect(
    parseAppearance({
      ...defaultAppearance,
      theme: "Midnight",
      customAccent: "#477bb0",
    }),
  ).toMatchObject({ theme: "Midnight", customAccent: "#477bb0" });
});
it("isolates preference namespaces by both workspace and actor", () => {
  const key = (actorId: string, tenantId: string) =>
    preferenceKey({ actorId, tenantId }, "appearance");
  expect(new Set([key("a", "b"), key("b", "a"), key("a", "c")]).size).toBe(3);
});
