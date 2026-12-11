import { expect, it } from "vitest";
import {
  accessibleAccent,
  defaultAppearance,
  parseAppearance,
  preferenceKey,
} from "../src/ui/appearance";

it("starts with Folio × Atlas Light and Aurora when there is no saved appearance", () => {
  expect(parseAppearance(null)).toMatchObject({
    look: "Folio × Atlas",
    theme: "Light",
    chart: "Aurora",
    accent: "Blue",
  });
});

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

it("preserves original rendering for old preferences and validates independent hybrid chart options", () => {
  const { look, chart, intensity, dots, corner, texture, ...older } = {
    ...defaultAppearance,
    look: "Original",
    chart: "Follow layout",
    theme: "Obsidian",
  };
  expect(parseAppearance(older)).toMatchObject({
    look,
    chart,
    intensity,
    dots,
    corner,
    texture,
  });
  expect(
    parseAppearance({
      ...older,
      look: "Hybrid",
      chart: "Pulse",
      chartColor: "#477bb0",
      corner: 20,
    }),
  ).toMatchObject({
    look: "Hybrid",
    chart: "Pulse",
    chartColor: "#477bb0",
    corner: 20,
  });
  expect(
    parseAppearance({ ...older, theme: "Light", chart: "custom", corner: 200 }),
  ).toMatchObject({ theme: "Light", chart: "Follow layout", corner: 16 });
});
