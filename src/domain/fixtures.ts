import type { FinancialEvent, Product, Workspace } from "./types";
export const FIXTURE_TODAY = "2026-10-13";
export function createFixture(): Workspace {
  const products: Product[] = [
    {
      id: "p1",
      sku: "BOT-SAGE-750",
      asin: "B0DEMO1001",
      name: "Insulated Water Bottle · Sage, 750 ml",
      category: "Kitchen & Dining",
      color: "#a6b5a0",
      marketplace: "IN",
      currency: "INR",
      price: 129900,
      cost: 38500,
      stock: 342,
      inbound: 100,
      leadDays: 21,
      safetyDays: 14,
      tags: ["Bestseller", "Kitchen"],
      group: "Water bottles",
    },
    {
      id: "p2",
      sku: "ORG-GLASS-SET",
      asin: "B0DEMO1002",
      name: "Glass Storage Jars · Set of 3",
      category: "Home & Kitchen",
      color: "#d2c0a5",
      marketplace: "IN",
      currency: "INR",
      price: 189900,
      cost: 71000,
      stock: 48,
      inbound: 0,
      leadDays: 30,
      safetyDays: 14,
      tags: ["Kitchen"],
      group: "Storage",
    },
    {
      id: "p3",
      sku: "MAT-YOGA-TEAL",
      asin: "B0DEMO1003",
      name: "Premium Yoga Mat · Deep Teal",
      category: "Sports & Fitness",
      color: "#76a6aa",
      marketplace: "IN",
      currency: "INR",
      price: 149900,
      cost: 49000,
      stock: 218,
      inbound: 60,
      leadDays: 18,
      safetyDays: 10,
      tags: ["Fitness"],
      group: "Yoga",
    },
    {
      id: "p4",
      sku: "LAMP-DESK-01",
      asin: "B0DEMO1004",
      name: "Minimal LED Desk Lamp · Warm White",
      category: "Lighting",
      color: "#e2b668",
      marketplace: "IN",
      currency: "INR",
      price: 249900,
      cost: 94000,
      stock: 26,
      inbound: 20,
      leadDays: 25,
      safetyDays: 14,
      tags: ["Home"],
      group: "Lighting",
    },
    {
      id: "p5",
      sku: "BAG-CANVAS-NAT",
      asin: "B0DEMO1005",
      name: "Everyday Canvas Tote · Natural",
      category: "Bags & Accessories",
      color: "#c2ad93",
      marketplace: "IN",
      currency: "INR",
      price: 79900,
      cost: 24000,
      stock: 465,
      inbound: 0,
      leadDays: 15,
      safetyDays: 7,
      tags: ["Lifestyle"],
      group: "Bags",
    },
    {
      id: "p6",
      sku: "BOOK-DOT-A5",
      asin: "B0DEMO1006",
      name: "Dotted Hardcover Notebook · A5",
      category: "Office Products",
      color: "#8b9bad",
      marketplace: "IN",
      currency: "INR",
      price: 59900,
      cost: 18000,
      stock: 198,
      inbound: 0,
      leadDays: 12,
      safetyDays: 7,
      tags: ["Office"],
      group: "Stationery",
    },
    {
      id: "p7",
      sku: "BOT-SAGE-US",
      asin: "B0DEMO1007",
      name: "Insulated Water Bottle · Sage, 25 oz",
      category: "Kitchen & Dining",
      color: "#a6b5a0",
      marketplace: "US",
      currency: "USD",
      price: 2499,
      cost: 650,
      stock: 95,
      inbound: 40,
      leadDays: 30,
      safetyDays: 14,
      tags: ["Kitchen"],
      group: "Water bottles",
    },
    {
      id: "p8",
      sku: "BAG-CANVAS-US",
      asin: "B0DEMO1008",
      name: "Everyday Canvas Tote · Natural",
      category: "Bags & Accessories",
      color: "#c2ad93",
      marketplace: "US",
      currency: "USD",
      price: 1899,
      cost: 480,
      stock: 124,
      inbound: 0,
      leadDays: 25,
      safetyDays: 14,
      tags: ["Lifestyle"],
      group: "Bags",
    },
  ];
  const workspace: Workspace = {
    version: 1,
    mode: "fixture",
    tenantId: "fixture-seller",
    products,
    orders: [],
    events: [],
    expenses: [
      {
        id: "e1",
        name: "Warehouse rent",
        amount: 1500000,
        currency: "INR",
        marketplace: "IN",
        date: "2026-07-01",
        recurrence: "Monthly",
        category: "Rent",
      },
      {
        id: "e2",
        name: "Product photography",
        amount: 650000,
        currency: "INR",
        marketplace: "IN",
        date: "2026-10-05",
        recurrence: "Once",
        category: "Marketing",
      },
    ],
    campaigns: [],
    purchaseOrders: [],
    preferences: {
      businessName: "Demo business",
      lowStockDays: 30,
      timezone: "Asia/Calcutta",
    },
    dismissedAlerts: [],
    updatedAt: null,
  };
  for (let d = 0; d < 105; d++) {
    const date = new Date(Date.UTC(2026, 6, 1 + d)).toISOString().slice(0, 10);
    for (let p = 0; p < products.length; p++) {
      const product = products[p];
      const count = 1 + ((d * 7 + p * 3) % 5);
      for (let n = 0; n < count; n++) {
        const id = `${product.marketplace === "IN" ? "408" : "112"}-${String(d + 1000000)}-${String(p * 100 + n + 1000000)}`;
        const units = 1 + ((d + n + p) % 3);
        const refunded = (d + p + n) % 29 === 0;
        const pending = d === 104 && n === 0;
        workspace.orders.push({
          id,
          productId: product.id,
          date,
          marketplace: product.marketplace,
          currency: product.currency,
          units,
          sales: product.price * units,
          status: pending ? "Pending" : refunded ? "Refunded" : "Shipped",
          fulfillment: p % 3 === 0 ? "Easy Ship" : "FBA",
          payment: p % 3 === 0 ? "COD" : "Prepaid",
        });
        const add = (
          kind: FinancialEvent["kind"],
          amount: number,
          status: FinancialEvent["status"] = pending ? "estimated" : "actual",
        ) =>
          workspace.events.push({
            id: `${id}:${kind}`,
            tenantId: workspace.tenantId,
            marketplace: product.marketplace,
            currency: product.currency,
            date,
            kind,
            amount,
            productId: product.id,
            orderId: id,
            status,
            componentKey: `${id}:${kind}`,
            source: "fixture",
          });
        add("sale", product.price * units);
        add("fees", Math.round(product.price * units * 0.17));
        add("cogs", product.cost * units);
        add(
          "shipping",
          product.currency === "INR" ? 4500 * units : 120 * units,
        );
        if ((d + n) % 7 === 0)
          add("discount", Math.round(product.price * units * 0.05));
        if (refunded) {
          add("refund", product.price * units);
          if ((d + n) % 2 === 0)
            workspace.events.push({
              ...workspace.events[workspace.events.length - 1],
              id: `${id}:cogs-return`,
              kind: "cogs",
              amount: -product.cost * units,
              componentKey: `${id}:return-cogs`,
            });
        }
      }
    }
  }
  workspace.campaigns = products.slice(0, 5).map((p, i) => ({
    id: `c${i}`,
    name: `${p.group} | ${i % 2 ? "Brand discovery" : "Exact keywords"}`,
    marketplace: p.marketplace,
    currency: p.currency,
    status: "Active",
    type: "Sponsored Products",
    productId: p.id,
    daily: Array.from({ length: 105 }, (_, d) => ({
      date: new Date(Date.UTC(2026, 6, d + 1)).toISOString().slice(0, 10),
      spend: Math.round(p.price * (0.5 + ((d + i) % 5) / 10)),
      sales: Math.round(p.price * (3 + ((d + i) % 7))),
      clicks: 24 + ((d * 3 + i) % 46),
      impressions: 2100 + ((d * 127 + i * 160) % 3900),
      orders: 3 + ((d + i) % 7),
    })),
  }));
  for (const campaign of workspace.campaigns)
    for (const day of campaign.daily)
      workspace.events.push({
        id: `${campaign.id}:${day.date}`,
        tenantId: workspace.tenantId,
        marketplace: campaign.marketplace,
        currency: campaign.currency,
        date: day.date,
        kind: "advertising",
        amount: day.spend,
        productId: campaign.productId,
        status: "actual",
        componentKey: `ads:${campaign.id}:${day.date}`,
        source: "fixture",
      });
  workspace.costPeriods = products.map((p) => ({
    productId: p.id,
    date: "2026-07-01",
    cost: p.cost,
    currency: p.currency,
  }));
  return workspace;
}
