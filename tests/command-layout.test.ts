import { afterEach, expect, it, vi } from "vitest";
import {
  defaultLayout,
  readCommandLayout,
  readNamedLayouts,
} from "../src/ui/command-layout";

afterEach(() => vi.unstubAllGlobals());

it("keeps customized section order, size and visibility from saved layouts", () => {
  const entries = defaultLayout.entries
    .filter(
      ({ name }) =>
        name !== "Keyword intelligence" && name !== "Reyo Pack operations",
    )
    .reverse()
    .map((entry, index) =>
      index === 0 ? { ...entry, size: "Wide", shown: false } : entry,
    );
  const older = { version: 2, entries, metrics: ["netProfit", "units"] };
  vi.stubGlobal("localStorage", {
    getItem: (key: string) =>
      key === "named"
        ? JSON.stringify({
            version: 2,
            items: [{ name: "Saved", layout: older }],
          })
        : JSON.stringify(older),
  });
  const layout = readCommandLayout("test");
  expect(layout.entries.slice(0, entries.length)).toEqual(entries);
  expect(
    layout.entries
      .slice(entries.length)
      .map(({ name, shown }) => [name, shown]),
  ).toEqual([
    ["Keyword intelligence", false],
    ["Reyo Pack operations", false],
  ]);
  expect(readNamedLayouts("named")).toEqual([{ name: "Saved", layout }]);
});

it("restores collapsed sections and ranking preferences from a named layout", () => {
  const current = {
    ...defaultLayout,
    rankBy: "units",
    entries: defaultLayout.entries.map((entry) =>
      entry.name === "Inventory health" ? { ...entry, collapsed: true } : entry,
    ),
  };
  vi.stubGlobal("localStorage", {
    getItem: () =>
      JSON.stringify({
        version: 2,
        items: [{ name: "Compact", layout: current }],
      }),
  });
  expect(readNamedLayouts("test")).toEqual([
    { name: "Compact", layout: current },
  ]);
});
