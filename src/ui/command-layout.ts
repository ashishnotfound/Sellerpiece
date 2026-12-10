import { z } from "zod";

export const widgetNames = [
  "Financial pulse",
  "Product performance",
  "Inventory health",
  "Recent adjustments",
  "Operational alerts",
  "Recent activity",
  "Optimization opportunities",
  "Sync & automation",
] as const;
export type WidgetName = (typeof widgetNames)[number];
export const sizes = ["Compact", "Standard", "Wide", "Full"] as const;
export const financialMetrics = {
  sales: "Ordered sales",
  netSales: "Net sales",
  netProfit: "Net profit",
  units: "Units sold",
  amazonFees: "Amazon fees",
  advertising: "Advertising spend",
} as const;
const metric = z.enum(
  Object.keys(financialMetrics) as (keyof typeof financialMetrics)[],
);

const entrySchema = z.object({
  name: z.enum(widgetNames),
  size: z.enum(sizes),
  shown: z.boolean(),
});
const layoutSchema = z.object({
  version: z.literal(2),
  entries: z
    .array(entrySchema)
    .length(widgetNames.length)
    .refine(
      (entries) =>
        new Set(entries.map(({ name }) => name)).size === widgetNames.length,
    ),
  metrics: z
    .array(metric)
    .min(1)
    .max(4)
    .refine((items) => new Set(items).size === items.length),
});
const legacySchema = z.object({
  version: z.literal(1),
  entries: z
    .array(
      z.object({
        name: z.enum([
          "Product performance",
          "Inventory observations",
          "Recent adjustments",
        ]),
        wide: z.boolean(),
        shown: z.boolean(),
      }),
    )
    .length(3)
    .refine((entries) => new Set(entries.map(({ name }) => name)).size === 3),
});
export type CommandLayout = z.infer<typeof layoutSchema>;
export type CommandMetric = z.infer<typeof metric>;
export type WidgetEntry = z.infer<typeof entrySchema>;

export const defaultLayout: CommandLayout = {
  version: 2,
  entries: widgetNames.map((name, index) => ({
    name,
    size: index === 0 ? "Full" : index < 5 ? "Standard" : "Compact",
    shown: true,
  })),
  metrics: ["sales", "netSales", "netProfit", "units"],
};

function decodeLayout(value: unknown): CommandLayout | null {
  const current = layoutSchema.safeParse(value);
  if (current.success) return current.data;
  const old = legacySchema.safeParse(value);
  if (!old.success) return null;
  const migrated: WidgetEntry[] = old.data.entries.map(
    ({ name, wide, shown }) => ({
      name: name === "Inventory observations" ? "Inventory health" : name,
      size: wide ? "Wide" : "Standard",
      shown,
    }),
  );
  const before = defaultLayout.entries.slice(0, 1);
  const after = defaultLayout.entries.filter(
    (entry) =>
      !migrated.some(({ name }) => name === entry.name) &&
      entry.name !== "Financial pulse",
  );
  return { ...defaultLayout, entries: [...before, ...migrated, ...after] };
}

function stored(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

export function readCommandLayout(key: string) {
  return decodeLayout(stored(key)) ?? defaultLayout;
}

const namedSchema = z.object({
  version: z.union([z.literal(1), z.literal(2)]),
  items: z
    .array(
      z.object({ name: z.string().trim().min(1).max(40), layout: z.unknown() }),
    )
    .max(8),
});

export function readNamedLayouts(key: string) {
  const result = namedSchema.safeParse(stored(key));
  if (!result.success) return [];
  const seen = new Set<string>();
  return result.data.items.flatMap((item) => {
    const layout = decodeLayout(item.layout);
    if (!layout || seen.has(item.name)) return [];
    seen.add(item.name);
    return [{ ...item, layout }];
  });
}
