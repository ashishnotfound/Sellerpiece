import { describe, expect, it } from "vitest";
import { createFixture } from "../src/domain/fixtures";
import { analytics } from "../src/domain/finance";
import { effectiveLedger, toCsv } from "../src/domain/finance";
import { groupedAnalytics } from "../src/domain/periods";
import { xlsxReport, pdfReport } from "../src/domain/report-files";
import Excel from "exceljs";
import { renderToStaticMarkup } from "react-dom/server";
import { FinancialRows } from "../src/components/FinancialRows";
import { createElement } from "react";
import { buildReport } from "../src/domain/reports";
import { productPatch } from "../server/validation";
import { createOrderEstimateEvents } from "../server/sync";
import type { Order, Workspace } from "../src/domain/types";

const filter = {
  start: "2026-10-01",
  end: "2026-10-31",
  currency: "INR" as const,
  marketplace: "IN",
  search: "",
};

function liveOrderWorkspace(): Workspace {
  const w = createFixture();
  w.mode = "live";
  w.products = [{ ...w.products[0], cost: 0 }];
  w.orders = [{
    id: "amazon-order:line-1",
    productId: w.products[0].id,
    date: "2026-10-10",
    marketplace: "IN",
    currency: "INR",
    units: 1,
    sales: 10000,
    status: "Shipped",
    fulfillment: "FBM",
    payment: "Prepaid",
  }];
  w.events = [{
    id: "amazon-order:line-1:sale",
    tenantId: w.tenantId,
    marketplace: "IN",
    currency: "INR",
    date: "2026-10-10",
    kind: "sale",
    amount: 10000,
    productId: w.products[0].id,
    orderId: "amazon-order",
    status: "estimated",
    source: "order-estimate",
    componentKey: `amazon-order:${w.products[0].id}:sale`,
  }];
  w.costPeriods = [];
  w.expenses = [];
  return w;
}

describe("FIN-01 cost completeness", () => {
  it("marks missing historical COGS unknown and withholds complete profit in every report", () => {
    const w = liveOrderWorkspace();
    w.events.push({
      ...w.events[0],
      id: "amazon-order:line-1:cogs",
      kind: "cogs",
      amount: 0,
      source: "configured-cogs",
      componentKey: `amazon-order:${w.products[0].id}:cogs`,
    });
    const s = analytics(w, filter);
    expect(s.missingCostLines).toBe(1);
    expect(s.profitComplete).toBe(false);
    for (const kind of ["products", "daily", "profit"] as const) {
      const report = buildReport(w, filter, kind);
      expect(report.scope).toMatch(/missing cost/i);
      const profitColumn = report.headers.indexOf("Net profit");
      if (kind === "profit") {
        expect(report.rows.find((r) => r[0] === "Net profit")?.[1]).toBeNull();
      } else {
        const row = kind === "daily" ? report.rows.find((r) => r[0] === "2026-10-10") : report.rows[0];
        expect(row?.[profitColumn]).toBeNull();
      }
    }
  });

  it("accepts a reviewed zero for the exact SKU and effective date, not an old default zero", () => {
    const w = liveOrderWorkspace();
    w.costPeriods = [{ productId: w.products[0].id, date: "1970-01-01", cost: 0, currency: "INR" }];
    expect(analytics(w, filter).profitComplete).toBe(false);
    w.costPeriods = [{ productId: w.products[0].id, date: "2026-10-01", cost: 0, currency: "INR", reviewedZero: true }];
    expect(analytics(w, filter).profitComplete).toBe(true);
    expect(buildReport(w, filter, "profit").rows.find((r) => r[0] === "Net profit")?.[1]).toBe(100);
    expect(productPatch.safeParse({ cost: 0 }).success).toBe(false);
    expect(productPatch.safeParse({ cost: 0, zeroCostConfirmed: true }).success).toBe(true);
  });

  it("uses the applicable historical cost and keeps an earlier uncosted order incomplete", () => {
    const w = liveOrderWorkspace();
    w.costPeriods = [
      { productId: w.products[0].id, date: "2026-10-11", cost: 2500, currency: "INR" },
      { productId: w.products[0].id, date: "2026-10-20", cost: 3000, currency: "INR" },
    ];
    expect(analytics(w, filter).profitComplete).toBe(false);
    w.orders[0].date = "2026-10-15";
    w.events[0].date = "2026-10-15";
    expect(analytics(w, filter).profitComplete).toBe(true);
    expect(analytics(w, filter).cogs).toBe(2500);
  });

  it("costs a 24-unit pack separately from a single-unit SKU and respects refunds", () => {
    const w = liveOrderWorkspace();
    w.products.push({ ...w.products[0], id: "IN:pack-24", sku: "pack-24", cost: 0 });
    w.orders.push({ ...w.orders[0], id: "pack-order:line-1", productId: "IN:pack-24", units: 1, sales: 48000, status: "Refunded" });
    w.events.push({ ...w.events[0], id: "pack-order:line-1:sale", productId: "IN:pack-24", orderId: "pack-order", amount: 48000, componentKey: "pack-order:IN:pack-24:sale" });
    w.events.push({ ...w.events[0], id: "pack-order:refund", kind: "refund", productId: "IN:pack-24", orderId: "pack-order", amount: 48000,
      status: "actual", source: "amazon-finances", componentKey: "pack-order:IN:pack-24:refund" });
    w.costPeriods = [{ productId: w.products[0].id, date: "2026-10-01", cost: 2000, currency: "INR" }];
    expect(analytics(w, filter).missingCostLines).toBe(1);
    w.costPeriods.push({ productId: "IN:pack-24", date: "2026-10-01", cost: 24000, currency: "INR" });
    expect(analytics(w, filter).profitComplete).toBe(true);
    expect(analytics(w, filter).cogs).toBe(26000);
    expect(analytics(w, filter).refunds).toBe(48000);
  });

  it("builds stable order estimates without inventing missing COGS, including a reviewed zero", () => {
    const w = liveOrderWorkspace();
    const order: Order = w.orders[0];
    const absent = createOrderEstimateEvents(w.tenantId, order, 10000, null);
    expect(absent.map((e) => e.kind)).toEqual(["sale"]);
    expect(absent[0].id).toBe("amazon-order:line-1:sale");
    expect(createOrderEstimateEvents(w.tenantId, order, 10000, null)).toEqual(absent);
    expect(createOrderEstimateEvents(w.tenantId, order, 10000, { unit_cost: 0, effective_date: "2026-10-01", reviewed_zero: false }).map((e) => e.kind)).toEqual(["sale"]);
    expect(createOrderEstimateEvents(w.tenantId, order, 10000, { unit_cost: 0, effective_date: "2026-10-01", reviewed_zero: true }).map((e) => [e.kind, e.amount])).toEqual([["sale", 10000], ["cogs", 0]]);
    expect(createOrderEstimateEvents(w.tenantId, order, 10000, { unit_cost: 2500, effective_date: "2026-10-01", reviewed_zero: false }).map((e) => [e.kind, e.amount])).toEqual([["sale", 10000], ["cogs", 2500]]);
    expect(createOrderEstimateEvents(w.tenantId, order, 10000, { unit_cost: 2500, effective_date: "2026-10-11", reviewed_zero: false }).map((e) => e.kind)).toEqual(["sale"]);
    expect(effectiveLedger([...absent, ...absent], w.tenantId, "INR")).toEqual(absent);
  });

  it("withholds incomplete dashboard totals and chart buckets", () => {
    const w = liveOrderWorkspace();
    const html = renderToStaticMarkup(createElement(FinancialRows, { summary: analytics(w, filter), currency: "INR" }));
    expect(html).toContain("Incomplete — missing cost");
    const bucket = groupedAnalytics(w, filter, "Monthly")[0];
    expect(bucket.profit).toBeNull();
    w.costPeriods = [{ productId: w.products[0].id, date: "2026-10-01", cost: 2000, currency: "INR" }];
    expect(groupedAnalytics(w, filter, "Monthly")[0].profit).toBe(80);
  });

  it("keeps missing profit blank and warned in CSV, Excel and PDF exports", async () => {
    const report = buildReport(liveOrderWorkspace(), filter, "profit");
    expect(toCsv(report.headers, report.rows)).toContain("Net profit,,INR");
    const book = new Excel.Workbook();
    await book.xlsx.load(await xlsxReport(report) as unknown as Excel.Buffer);
    const row = report.rows.findIndex((r) => r[0] === "Net profit") + 2;
    expect(book.getWorksheet("Report")?.getCell(row, 2).value).toBeNull();
    expect(book.getWorksheet("Context")?.getCell("B7").value).toMatch(/Incomplete profit/);
    const pdf = new TextDecoder().decode(await pdfReport(report));
    expect(pdf).toContain("Incomplete profit");
  });
});
