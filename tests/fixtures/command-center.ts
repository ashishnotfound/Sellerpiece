import type {
  FrontendInventoryHealth,
  FrontendProductLeaders,
  FrontendRecommendations,
  FrontendSyncStatus,
} from "../../src/domain/frontend-contract";

export const centerProducts: FrontendProductLeaders = {
  activeProducts: 48,
  leaders: [
    ["Bamboo drawer organizer", "BAM-DRAW-04", 2874599, 817650, 248],
    ["Double-wall travel mug", "MUG-CARBON-12", 2238500, 669950, 192],
    ["Linen storage set", "LIN-STORE-06", 1599800, 485000, 117],
    ["Cork desk mat", "CORK-DESK-L", 1124500, 274900, 129],
    ["Ceramic oil dispenser", "CER-OIL-350", 875410, 138100, 101],
  ].map(([name, sku, netSales, netProfit, units], index) => ({
    product: {
      id: `synthetic-leader-${index}`,
      sku: String(sku),
      name: String(name),
      asin: `TEST12345${index}`,
      marketplace: "IN",
      currency: "INR",
      price: 149900,
    },
    netSales: Number(netSales),
    netProfit: Number(netProfit),
    units: Number(units),
    completeness: "complete",
  })),
};

export const centerInventory: FrontendInventoryHealth = {
  total: 64,
  healthy: 48,
  low: 9,
  out: 3,
  unknown: 4,
  lowThreshold: 5,
  risks: [
    {
      id: "synthetic-risk-1",
      name: "Linen storage set",
      sku: "LIN-STORE-06",
      marketplace: "IN",
      stock: 0,
    },
    {
      id: "synthetic-risk-2",
      name: "Cold brew carafe",
      sku: "BREW-CLR-750",
      marketplace: "IN",
      stock: 0,
    },
    {
      id: "synthetic-risk-3",
      name: "Desk cable sleeves",
      sku: "CABLE-FLT-05",
      marketplace: "IN",
      stock: 0,
    },
    {
      id: "synthetic-risk-4",
      name: "Ceramic oil dispenser",
      sku: "CER-OIL-350",
      marketplace: "IN",
      stock: 2,
    },
  ],
};

export const centerSync: FrontendSyncStatus = {
  asOfLastSuccess: "2026-01-09T16:10:00.000Z",
  jobs: [
    {
      id: "synthetic-job-ads",
      provider: "ads",
      status: "failed",
      createdAt: "2026-01-10T14:10:00.000Z",
      startedAt: "2026-01-10T14:11:00.000Z",
      finishedAt: "2026-01-10T14:15:00.000Z",
      execution: "legacy",
      recovery: null,
    },
    {
      id: "synthetic-job",
      provider: "sp",
      status: "succeeded",
      createdAt: "2026-01-09T15:55:00.000Z",
      startedAt: "2026-01-09T15:55:00.000Z",
      finishedAt: "2026-01-09T16:10:00.000Z",
      execution: "resumable",
      recovery: null,
    },
  ],
};

export const centerRecommendations: FrontendRecommendations = {
  enabled: true,
  jobs: [
    {
      id: "synthetic-run",
      state: "completed",
      total: 24,
      recommended: 9,
      held: 15,
      processed: 24,
      createdAt: "2026-01-10T11:00:00.000Z",
      updatedAt: "2026-01-10T11:04:00.000Z",
    },
  ],
};
