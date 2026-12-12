import {
  auditBulkDetail,
  auditBulkJob,
} from "../fixtures/independent-audit-bulk";
import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { createFixture } from "../../src/domain/fixtures";
import {
  centerInventory,
  centerProducts,
  centerRecommendations,
  centerSync,
} from "../fixtures/command-center";
import type {
  FinancialMetrics,
  FrontendFinance,
} from "../../src/domain/frontend-contract";

const asOf = "2026-01-11T12:00:00.000Z";
const account = {
  full_name: "Synthetic Seller",
  email: "seller@example.test",
  userId: "synthetic-actor",
  approval: "approved",
  onboarding_completed: true,
  default_workspace: "synthetic-india",
  workspaces: [
    {
      tenant_id: "synthetic-india",
      role: "owner",
      tenants: { name: "India test store" },
    },
    {
      tenant_id: "synthetic-us",
      role: "viewer",
      tenants: { name: "US test store" },
    },
  ],
};
function totals(sales: number, missing = false): FinancialMetrics {
  return {
    sales,
    netSales: sales - 1200,
    discounts: 400,
    refunds: 800,
    amazonFees: 32000,
    reimbursement: 0,
    expenses: 14500,
    advertising: 21300,
    shipping: 8000,
    taxes: 0,
    cogs: missing ? 0 : 18700,
    payout: sales - 41200,
    netProfit: missing ? null : sales - 95700,
    completeness: missing ? "missing_cost" : "complete",
    missingCostLines: missing ? 1 : 0,
  };
}
function finance(url: URL, missing: boolean, visual = false): FrontendFinance {
  const start = url.searchParams.get("start")!;
  const end = url.searchParams.get("end")!;
  const currency = url.searchParams.get("currency") === "USD" ? "USD" : "INR";
  const daily = [];
  let index = 0;
  for (
    let date = Date.parse(start);
    date <= Date.parse(end);
    date += 86400000
  ) {
    index += 1;
    const sales = (index % 3 === 0 ? 20400 : 47100) + ((index * 1523) % 28000);
    const values = totals(sales, missing);
    if (visual) {
      values.amazonFees = Math.round(sales * (0.13 + (index % 5) * 0.008));
      values.expenses = index % 5 ? 0 : 14500;
      values.payout =
        values.netSales - values.amazonFees + values.reimbursement;
      if (values.netProfit !== null)
        values.netProfit =
          values.payout -
          values.expenses -
          values.advertising -
          values.shipping -
          values.taxes -
          values.cogs;
    }
    daily.push({
      date: new Date(date).toISOString().slice(0, 10),
      units: (index % 7) + 1,
      ...values,
    });
  }
  const combined = totals(
    daily.reduce((sum, row) => sum + row.sales, 0),
    missing,
  );
  if (visual) {
    for (const key of [
      "netSales",
      "discounts",
      "refunds",
      "amazonFees",
      "reimbursement",
      "expenses",
      "advertising",
      "shipping",
      "taxes",
      "cogs",
      "payout",
      "missingCostLines",
    ] as const)
      combined[key] = daily.reduce((sum, day) => sum + day[key], 0);
    if (!missing)
      combined.netProfit = daily.reduce(
        (sum, day) => sum + (day.netProfit ?? 0),
        0,
      );
  }
  return {
    start,
    end,
    currency,
    marketplace: "all",
    orderCount: daily.length,
    units: daily.reduce((sum, row) => sum + row.units, 0),
    sourceCoverage: "not_verified",
    totals: combined,
    daily,
    expenseBreakdown: [{ category: "Packaging", amount: combined.expenses }],
  };
}

const visualWorkspace = createFixture();

async function setup(
  page: Page,
  options: {
    missing?: boolean;
    deny?: boolean;
    slow?: boolean;
    visual?: boolean;
  } = {},
) {
  await page.clock.setFixedTime(new Date(asOf));
  await page.route("**/api/account/session", (route) =>
    route.fulfill({ json: account }),
  );
  const calls: {
    path: string;
    tenant?: string;
    actor?: string;
    bytes: number;
  }[] = [];
  let workspaceCalls = 0;
  await page.route("**/api/live/workspace*", (route) => {
    workspaceCalls++;
    return route.abort();
  });
  await page.route("**/api/live/frontend/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.split("/v1")[1];
    const { "x-tenant-id": tenant, "x-expected-actor": actor } = route
      .request()
      .headers();
    const reply = (data: unknown, nextCursor?: string | null) => {
      const body = JSON.stringify({
        data,
        meta: { asOf, source: "live", nextCursor },
      });
      calls.push({ path, tenant, actor, bytes: Buffer.byteLength(body) });
      return route.fulfill({ contentType: "application/json", body });
    };
    if (path === "/bootstrap" && options.deny) {
      calls.push({ path, tenant, actor, bytes: 0 });
      return route.fulfill({
        status: 403,
        json: {
          error: { code: "FORBIDDEN", message: "Workspace access denied." },
        },
      });
    }
    if (path === "/bootstrap")
      return reply({
        tenantId: tenant,
        mode: "live",
        role: tenant === account.default_workspace ? "owner" : "viewer",
      });
    if (path === "/finance") {
      const start = url.searchParams.get("start")!;
      const end = url.searchParams.get("end")!;
      if (options.slow && end === "2026-01-11" && start === "2025-12-13") {
        await new Promise((resolve) => setTimeout(resolve, 800));
      }
      if (options.missing && start === "2025-02-01") {
        calls.push({ path, tenant, actor, bytes: 0 });
        return route.fulfill({
          status: 413,
          json: {
            error: { code: "RANGE_TOO_LARGE", message: "Too many records" },
          },
        });
      }
      const data = finance(url, Boolean(options.missing), options.visual);
      return reply(
        url.searchParams.has("summary")
          ? { ...data, daily: [], expenseBreakdown: [] }
          : data,
      );
    }
    if (path === "/finance/product-leaders")
      return reply({
        ...centerProducts,
        rankings: {
          units: [...centerProducts.leaders]
            .sort((a, b) => b.units - a.units)
            .map((row) => row.product.id),
        },
      });
    if (path === "/inventory/health") return reply(centerInventory);
    if (path === "/status")
      return reply({
        asOfLastSuccess: "2026-01-09T16:10:00.000Z",
        jobs: options.visual
          ? centerSync.jobs
          : centerSync.jobs.filter((job) => job.provider === "sp"),
      });
    if (path === "/recommendations") return reply(centerRecommendations);
    if (path === "/records/settlements")
      return reply(
        [
          {
            id: "settlement-1",
            reference: "SYN-PAYOUT-001",
            currency: "INR",
            expectedDate: "2026-01-14",
            expectedAmount: 2783400,
            status: "Pending",
          },
          {
            id: "settlement-2",
            reference: "SYN-PAYOUT-002",
            currency: "INR",
            expectedDate: "2026-01-06",
            receivedDate: "2026-01-08",
            expectedAmount: 1182000,
            receivedAmount: 1102000,
            status: "Received",
          },
        ],
        null,
      );
    if (path === "/records/orders") {
      const cursor = url.searchParams.get("cursor");
      if (url.searchParams.get("q") === "SYN-DEC") {
        const us = url.searchParams.get("marketplace") === "US";
        const start = us ? "2026-12-02" : "2026-12-05";
        const end = us ? "2026-12-03" : "2026-12-06";
        if (
          url.searchParams.get("start") !== start ||
          url.searchParams.get("end") !== end ||
          url.searchParams.get("currency") !== (us ? "USD" : "INR")
        )
          return reply([], null);
        const id = cursor ? "SYN-DEC-B" : "SYN-DEC-A";
        return reply(
          [
            {
              id,
              amazonOrderId: id,
              productId: "TEST-PRODUCT",
              date: cursor ? end : start,
              marketplace: us ? "US" : "IN",
              currency: us ? "USD" : "INR",
              units: 1,
              sales: 253499,
              status: "Shipped",
            },
          ],
          cursor ? null : "test-dec-next",
        );
      }
      const sku =
        url.searchParams.get("marketplace") === "US"
          ? "US-FIRST"
          : cursor
            ? "PAGE-TWO"
            : "PAGE-ONE";
      if (cursor) expect(cursor).toBe("synthetic-opaque_-9");
      return reply(
        [
          {
            id: sku,
            amazonOrderId: sku,
            productId: "TEST-PRODUCT",
            date: "2026-01-11",
            marketplace: "IN",
            currency: "INR",
            units: 2,
            sales: 253499,
            status: "Shipped",
          },
        ],
        cursor ? null : "synthetic-opaque_-9",
      );
    }
    if (options.visual) {
      const matchingScope = (row: { currency: string; marketplace: string }) =>
        (!url.searchParams.has("currency") ||
          row.currency === url.searchParams.get("currency")) &&
        (!url.searchParams.has("marketplace") ||
          row.marketplace === url.searchParams.get("marketplace"));
      const date = url.searchParams.get("start") ?? asOf.slice(0, 10);
      const products = visualWorkspace.products.filter(matchingScope);
      if (path === "/records/products" || path === "/records/inventory")
        return reply(products, null);
      if (path === "/finance/products")
        return reply(
          products.slice(0, 4).map((product, index) => ({
            product,
            ...totals(253499 - 37500 * index),
            orderCount: 21 - index,
            units: 25 - index,
          })),
          null,
        );
      if (path === "/settlements/summary")
        return reply({
          expected: 2783400,
          received: 1182000,
          outstanding: 1601400,
          discrepancies: 0,
          unverifiedReceipts: 0,
          pending: 1,
          settled: 1,
          upcoming: [
            {
              reference: "SYN-PAYOUT-001",
              expectedDate: "2026-01-14",
              expectedAmount: 1601400,
            },
          ],
          timeline: [
            { date: "2026-01-08", expected: 1182000, received: 1182000 },
            { date: "2026-01-14", expected: 1601400, received: 0 },
          ],
        });
      if (path === "/records/expenses")
        return reply(
          visualWorkspace.expenses
            .filter(matchingScope)
            .map((entry) => ({ ...entry, date })),
          null,
        );
      if (path.startsWith("/records/")) {
        const kind = {
          fees: "fees",
          refunds: "refund",
          reimbursements: "reimbursement",
        }[path.split("/").at(-1) ?? ""];
        return reply(
          visualWorkspace.events
            .filter((entry) => entry.kind === kind && matchingScope(entry))
            .slice(0, 12)
            .map((entry) => ({ ...entry, date })),
          null,
        );
      }
    }
    await route.abort();
  });
  return { calls, workspaceCalls: () => workspaceCalls };
}

test("dashboard uses scoped finance, calendar, status and settlement data without workspace hydration", async ({
  page,
}) => {
  const capture = await setup(page, { slow: true });
  await page.goto("/app");
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await expect(page.getByText("SYN-PAYOUT-001")).toBeVisible();
  await expect(page.getByText("Loading ordered sales revenue…")).toBeVisible();
  await page.getByRole("button", { name: "Weekly", exact: true }).click();
  const revenue = page.getByRole("region", {
    name: "Ordered sales revenue",
    exact: true,
  });
  await expect(
    revenue.getByRole("button", { name: /ordered sales/i }),
  ).toHaveCount(7);
  await page.getByRole("button", { name: "Chart filters" }).click();
  await page
    .getByRole("combobox", { name: "Metric", exact: true })
    .selectOption("units");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(
    page
      .getByRole("region", { name: "Units sold", exact: true })
      .getByRole("button", { name: /units sold/i }),
  ).toHaveCount(7);
  await page
    .getByRole("button", { name: "5 January 2026", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "5 January 2026", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(page.getByText("December 2025", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Notifications" }).click();
  await expect(page.getByText(/Last successful Amazon sync:.*9/)).toBeVisible();
  expect(capture.workspaceCalls()).toBe(0);
  expect(
    capture.calls.every(
      (call) =>
        call.tenant === account.default_workspace &&
        call.actor === account.userId,
    ),
  ).toBe(true);
});

test("financial rendering preserves missing manufacturing costs, unknown profit and the aggregation bound", async ({
  page,
}) => {
  await setup(page, { missing: true });
  await page.goto("/app");
  await page.getByRole("button", { name: "Chart filters" }).click();
  await page
    .getByRole("combobox", { name: "Metric", exact: true })
    .selectOption("netProfit");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(
    page.getByText(/Net profit · Incomplete · manufacturing costs missing/),
  ).toBeVisible();
  const revenue = page.getByRole("region", { name: "Net profit", exact: true });
  await expect(
    revenue.getByRole("button", { name: /Net profit: Unavailable/ }),
  ).toHaveCount(10);
  await page.getByRole("button", { name: "Range", exact: true }).click();
  await page.getByLabel("Start", { exact: true }).fill("2025-02-01");
  await page.getByLabel("End", { exact: true }).fill("2025-02-28");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(revenue.getByRole("alert")).toContainText("10,000 records");
  await expect(
    revenue.getByRole("button", { name: /Net profit: Unavailable/ }),
  ).toHaveCount(0);
  await page
    .getByRole("searchbox", { name: "Search modules" })
    .fill("Profit & loss");
  await page.getByRole("link", { name: "Profit & loss", exact: true }).click();
  const report = page.getByRole("region", { name: "Profit and loss" });
  const statement = report.getByRole("region", {
    name: "Profit and loss statement",
  });
  await expect(statement.getByText("Unknown", { exact: true })).toBeVisible();
  await expect(statement.getByText("—", { exact: true })).toBeVisible();
  const summary = report
    .getByText("Net profit", { exact: true })
    .first()
    .locator("..");
  await expect(summary.getByText("—", { exact: true })).toBeVisible();
  await expect(summary.getByText(/manufacturing costs missing/)).toBeVisible();
});

test("cursor navigation resets on filter changes and workspace switching uses authenticated scope", async ({
  page,
}) => {
  const capture = await setup(page);
  await page.goto("/app#Sales%20history");
  await expect(page.getByText("PAGE-ONE", { exact: true })).toBeVisible();
  await expect(page.getByText("₹2,534.99", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByText("PAGE-TWO", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next page" })).toBeDisabled();
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(page.getByText("PAGE-ONE", { exact: true })).toBeVisible();
  const marketplace = page.getByRole("button", { name: /Marketplace:/ });
  await marketplace.press("ArrowDown");
  const marketOptions = page.getByRole("group", {
    name: "Marketplace",
    exact: true,
  });
  await expect(marketOptions).toBeVisible();
  await marketOptions
    .getByRole("button", { name: "All marketplaces" })
    .press("Escape");
  await expect(marketplace).toBeFocused();
  await marketplace.press("ArrowDown");
  const usa = marketOptions.getByRole("button", { name: "United States" });
  await marketOptions
    .getByRole("button", { name: "All marketplaces" })
    .press("End");
  await expect(usa).toBeFocused();
  await usa.press("Enter");
  await expect(marketplace).toBeFocused();
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByText("US-FIRST", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Previous page" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Account and workspaces" }).click();
  await page.getByRole("button", { name: /Switch workspace:/ }).click();
  await page.getByRole("button", { name: "US test store · viewer" }).click();
  await expect(page.getByText("PAGE-ONE", { exact: true })).toBeVisible();
  expect(capture.calls.at(-1)?.tenant).toBe("synthetic-us");
  const [, sortedRequest] = await Promise.all([
    page
      .getByRole("button", { name: /Order dates:/ })
      .click()
      .then(() => page.getByRole("button", { name: "Newest first" }).click()),
    page.waitForRequest((request) => {
      const url = new URL(request.url());
      return (
        url.pathname.endsWith("/records/orders") &&
        url.searchParams.get("sort") === "date-desc"
      );
    }),
  ]);
  expect(new URL(sortedRequest.url()).searchParams.get("cursor") || "").toBe(
    "",
  );
  await expect(page.getByText("PAGE-ONE", { exact: true })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export this page" }).click();
  expect((await download).suggestedFilename()).toBe(
    "sellerpiece-orders-page.csv",
  );
  expect(capture.workspaceCalls()).toBe(0);
});

test("a rejected workspace bootstrap starts no panel reads", async ({
  page,
}) => {
  const capture = await setup(page, { deny: true });
  await page.goto("/app");
  await expect(page.getByRole("alert")).toContainText(
    "Workspace access denied.",
  );
  expect(capture.calls.map(({ path }) => path)).toEqual(["/bootstrap"]);
  expect(capture.workspaceCalls()).toBe(0);
});

test("dashboard fits six widths and has no WCAG A/AA axe violations on desktop and mobile", async ({
  page,
}) => {
  const capture = await setup(page);
  await page.goto("/app");
  await expect(page.getByText("SYN-PAYOUT-001")).toBeVisible();
  await expect(page.getByText("Recorded spend", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /ordered sales/i }),
  ).toHaveCount(10);
  const accessibility = (width: number) => width === 390 || width === 1440;
  await mkdir("artifacts/ui-comparison", { recursive: true });
  for (const width of [1920, 1440, 1280, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `artifacts/ui-comparison/integration-${width}.png`,
      fullPage: true,
      animations: "disabled",
    });
    if (accessibility(width)) {
      const results = await new AxeBuilder({ page })
        .include(".sp-dashboard-shell")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect
        .soft(
          results.violations.map(({ id, nodes }) => ({
            id,
            impact: nodes[0].impact,
            target: nodes[0].target,
          })),
        )
        .toEqual([]);
    }
  }
  const bytes = capture.calls.reduce((sum, call) => sum + call.bytes, 0);
  console.log(
    `Synthetic dashboard startup: ${capture.calls.length} scoped requests, ${bytes} JSON bytes, ${capture.workspaceCalls()} workspace reads.`,
  );
  expect(capture.workspaceCalls()).toBe(0);
});

test("scoped history and existing tool deep links work inside the same shell", async ({
  page,
}) => {
  const capture = await setup(page);
  let legacyCalls = 0;
  await page.route("**/api/config", (route) =>
    route.fulfill({
      json: { mode: "live", supabaseUrl: null, publishableKey: null },
    }),
  );
  await page.route("**/api/live/workspace*", (route) => {
    legacyCalls++;
    return route.fulfill({ json: { ...createFixture(), mode: "live" } });
  });
  await page.goto("/app");
  await expect(page.getByText("SYN-PAYOUT-001", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Modules" }).click();
  await page.getByRole("link", { name: "Sales history", exact: true }).click();
  await expect(page.getByText("PAGE-ONE", { exact: true })).toBeVisible();
  expect(legacyCalls).toBe(0);
  await page.getByRole("link", { name: /Open orders workspace/ }).click();
  await expect(
    page.getByRole("region", { name: "Orders export" }),
  ).toBeVisible();
  expect(legacyCalls).toBe(0);
  await page.goto("/app#Orders");
  await expect(
    page.getByRole("heading", { name: "Orders", exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".sp-embedded-app .workspace-content"),
  ).toBeVisible();
  await page.screenshot({
    path: "artifacts/ui-comparison/integration-orders-1440.png",
    fullPage: true,
    animations: "disabled",
  });
  expect(legacyCalls).toBeGreaterThanOrEqual(1);
  await page.getByRole("link", { name: "Overview", exact: true }).click();
  await expect(page.getByText("SYN-PAYOUT-001", { exact: true })).toBeVisible();
  expect(capture.workspaceCalls()).toBe(0);
});

test("Catalog keeps page search and sorting separate from server pagination", async ({
  page,
}) => {
  const captured = await setup(page);
  await page.route("**/api/live/frontend/v1/records/products*", (route) =>
    route.fulfill({
      json: {
        meta: { asOf, source: "live", nextCursor: null },
        data: [
          {
            id: "b",
            name: "Beta sample",
            sku: "DEMO-2",
            asin: "TEST000002",
            marketplace: "IN",
            currency: "INR",
            price: 10100,
          },
          {
            id: "a",
            name: "Alpha sample",
            sku: "DEMO-1",
            asin: "TEST000001",
            marketplace: "IN",
            currency: "INR",
            price: 9999,
          },
        ],
      },
    }),
  );
  await page.goto("/app#Catalog");
  const table = page.getByRole("table");
  await expect(table.getByRole("row").nth(1)).toContainText("Beta sample");
  await page.getByRole("button", { name: "Sort this page by Price" }).click();
  await expect(table.getByRole("row").nth(1)).toContainText("Alpha sample");
  await page.getByText("Filter current page", { exact: true }).click();
  await page
    .getByRole("searchbox", { name: "Search this page" })
    .fill("missing");
  await expect(
    page.getByText("No matches on this page.", { exact: false }),
  ).toBeVisible();
  await page.getByRole("searchbox", { name: "Search this page" }).fill("alpha");
  await expect(table.getByRole("row")).toHaveCount(2);
  expect(captured.workspaceCalls()).toBe(0);
});

test("Returns activity switches between scoped refunds and reimbursements", async ({
  page,
}) => {
  const captured = await setup(page);
  await page.route("**/api/live/frontend/v1/records/refunds*", (route) =>
    route.fulfill({
      json: {
        data: [
          {
            id: "ref",
            date: "2026-01-10",
            amount: 6500,
            currency: "INR",
            marketplace: "IN",
            status: "actual",
            source: "Synthetic refund",
            orderId: "SAMPLE-REF",
          },
        ],
        meta: { asOf, source: "live", nextCursor: null },
      },
    }),
  );
  await page.route("**/api/live/frontend/v1/records/reimbursements*", (route) =>
    route.fulfill({
      json: {
        data: [],
        meta: { asOf, source: "live", nextCursor: null },
      },
    }),
  );
  await page.goto("/app#Returns%20%26%20refunds");
  await expect(
    page.getByRole("heading", { name: "Returns & refunds" }),
  ).toBeVisible();
  await expect(page.getByText("SAMPLE-REF", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Reimbursements", exact: true })
    .click();
  await expect(page.getByText("No records match these filters.")).toBeVisible();
  expect(captured.workspaceCalls()).toBe(0);
});

test("command navigation and appearance preview stay scoped to the workspace", async ({
  page,
}) => {
  await setup(page);
  await page.goto("/app");
  await expect(
    page.getByRole("searchbox", { name: "Search modules" }),
  ).toBeVisible();
  await page.keyboard.press("Control+k");
  const palette = page.getByRole("dialog", { name: "Go to a workspace page" });
  await expect(palette).toBeVisible();
  await palette.getByRole("searchbox").fill("Appearance");
  await palette.getByRole("searchbox").press("Enter");
  const panel = page.getByRole("region", { name: "Appearance preferences" });
  const shell = page.locator(".sp-dashboard-shell");
  await panel.getByRole("radio", { name: "Midnight" }).check();
  await expect(shell).toHaveAttribute("data-theme", "midnight");
  await panel.getByRole("button", { name: "Discard preview" }).click();
  await expect(shell).toHaveAttribute("data-theme", "light");
  await panel.getByRole("radio", { name: "Graphite" }).check();
  await panel.getByRole("button", { name: "Apply appearance" }).click();
  await page.getByRole("button", { name: "Expand navigation" }).click();
  await page.reload();
  await expect(shell).toHaveAttribute("data-theme", "graphite");
  await expect(
    page.getByRole("button", { name: "Collapse navigation" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Account and workspaces" }).click();
  await page.getByRole("button", { name: /Switch workspace:/ }).click();
  await page.getByRole("button", { name: "US test store · viewer" }).click();
  await expect(shell).toHaveAttribute("data-theme", "light");
  await expect(
    page.getByRole("button", { name: "Expand navigation" }),
  ).toBeVisible();
});

test("Studio changes chart presentation and zoom without refetching the financial series", async ({
  page,
}) => {
  const capture = await setup(page);
  await page.goto("/app#Sales%20Intelligence");
  await expect(
    page.getByRole("region", { name: "Metric by period" }),
  ).toBeVisible();
  const chart = page.getByRole("region", { name: "Chart workspace" });
  await chart.getByText("Chart: Textured bars", { exact: true }).click();
  await chart.getByRole("button", { name: "Line", exact: true }).click();
  await expect(
    chart.getByRole("img", { name: "Selected metric trend" }),
  ).toBeVisible();
  await chart.getByRole("button", { name: "Zoom in" }).click();
  await chart.getByLabel("Pan date window").fill("1");
  await chart.getByRole("button", { name: "Reset zoom" }).click();
  await page.getByLabel("View name").fill("Morning review");
  await page.getByRole("button", { name: "Save chart view" }).click();
  expect(capture.calls.filter((call) => call.path === "/finance")).toHaveLength(
    1,
  );
  const priorRequest = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return (
      url.pathname.endsWith("/finance") &&
      url.searchParams.get("start") === "2025-11-13" &&
      url.searchParams.get("end") === "2025-12-12"
    );
  });
  await chart.getByText("Chart settings", { exact: true }).click();
  await chart
    .getByRole("checkbox", { name: "Compare previous period" })
    .check();
  await priorRequest;
  await expect(chart.getByText(/Dotted line · previous period/)).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Morning review" }).click();
  await expect(
    chart.getByRole("img", { name: "Selected metric trend" }),
  ).toBeVisible();
  expect(capture.workspaceCalls()).toBe(0);
});

test("Overview protects the initial request budget and restores named layouts", async ({
  page,
}) => {
  const capture = await setup(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    if (sessionStorage.getItem("layout-seeded")) return;
    sessionStorage.setItem("layout-seeded", "yes");
    localStorage.setItem(
      'sellerpiece:v1:["synthetic-actor","synthetic-india","overview-widgets"]',
      JSON.stringify({ version: 999, entries: [] }),
    );
  });
  await page.goto("/app");
  await expect(page.getByText("Recorded spend", { exact: true })).toBeVisible();
  expect(
    capture.calls.filter((call) =>
      [
        "/inventory/health",
        "/finance/product-leaders",
        "/records/inventory",
        "/finance/products",
      ].includes(call.path),
    ),
  ).toHaveLength(0);
  expect(capture.calls).toHaveLength(7);
  const center = page.getByRole("region", { name: "Business command center" });
  const scroll = () =>
    page
      .locator("#sp-main")
      .evaluate((node) => (node.scrollTop = node.scrollHeight));
  await scroll();
  await expect(
    center.getByRole("heading", { name: "Recent adjustments" }),
  ).toBeVisible();
  await expect(
    center.getByText("48 products with activity", { exact: false }),
  ).toBeVisible();
  await expect(center.getByText("3 records out of stock")).toBeVisible();
  await expect(
    center.getByText("9 recommendations", { exact: true }),
  ).toBeVisible();
  await center.getByRole("button", { name: "Edit sections" }).click();
  await center.getByRole("checkbox", { name: "Net sales" }).uncheck();
  await center.getByRole("checkbox", { name: "Advertising spend" }).check();
  await center
    .getByRole("combobox", { name: "Inventory health size" })
    .selectOption("Wide");
  await center
    .getByRole("button", { name: "Move Inventory health up" })
    .click();
  await center.getByRole("checkbox", { name: "Recent adjustments" }).uncheck();
  await center.getByLabel("Layout name").fill("Inventory focus");
  await center.getByRole("button", { name: "Save named layout" }).click();
  await page.reload();
  await expect(page.getByText("Recorded spend", { exact: true })).toBeVisible();
  await scroll();
  await center.getByRole("button", { name: "Edit sections" }).click();
  await expect(
    center.getByRole("heading", { name: "Recent adjustments" }),
  ).toHaveCount(0);
  await center
    .getByRole("button", { name: "Restore default sections" })
    .click();
  await expect(
    center.getByRole("heading", { name: "Recent adjustments" }),
  ).toBeVisible();
  await center.getByRole("button", { name: "Inventory focus" }).click();
  await expect(
    center.getByRole("heading", { name: "Recent adjustments" }),
  ).toHaveCount(0);
  await expect(
    center.getByRole("checkbox", { name: "Advertising spend" }),
  ).toBeChecked();
  await expect(
    center.getByRole("combobox", { name: "Inventory health size" }),
  ).toHaveValue("Wide");
  await expect(
    center.getByRole("heading", { name: "Inventory health" }),
  ).toBeVisible();
  expect(capture.workspaceCalls()).toBe(0);
});

test("command center renders independent loading, failure, empty and incomplete states", async ({
  page,
}) => {
  await setup(page, { missing: true });
  let release = () => {};
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  let attempts = 0;
  await page.route(
    "**/api/live/frontend/v1/inventory/health*",
    async (route) => {
      if (++attempts === 1) {
        await delayed;
        return route.fulfill({
          status: 503,
          json: {
            error: {
              code: "UNAVAILABLE",
              message: "Stock data is temporarily unavailable.",
            },
          },
        });
      }
      return route.fulfill({
        json: {
          data: {
            total: 0,
            healthy: 0,
            low: 0,
            out: 0,
            unknown: 0,
            lowThreshold: 5,
            risks: [],
          },
          meta: { source: "live", asOf },
        },
      });
    },
  );
  await page.goto("/app");
  const loadCenter = page.getByRole("button", {
    name: "Load business command center",
  });
  await loadCenter.focus();
  await expect(loadCenter).toBeFocused();
  await page.keyboard.press("Enter");
  const center = page.getByRole("region", { name: "Business command center" });
  await expect(
    center.getByRole("status", { name: "Loading Inventory health" }),
  ).toBeVisible();
  await expect(
    center.getByText("Manufacturing costs missing", { exact: true }).first(),
  ).toBeVisible();
  await expect(
    center.getByLabel("Net profit by day", { exact: true }),
  ).toHaveCount(0);
  release();
  await expect(
    center.getByText("Stock data is temporarily unavailable."),
  ).toBeVisible();
  await center.getByRole("button", { name: "Retry" }).click();
  await expect(
    center.getByText("No stock records in this scope"),
  ).toBeVisible();
  await expect(
    center.getByText("48 products with activity", { exact: false }),
  ).toBeVisible();
});

test("command center compares equal periods, inspects products and stock, and remembers collapsed sections", async ({
  page,
}) => {
  const capture = await setup(page, { visual: true });
  await page.goto("/app");
  const prior = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return (
      url.pathname.endsWith("/v1/finance") &&
      url.searchParams.get("start") === "2025-11-13" &&
      url.searchParams.get("end") === "2025-12-12" &&
      url.searchParams.get("summary") === "1"
    );
  });
  const reveal = page.getByRole("button", {
    name: "Load business command center",
  });
  await reveal.focus();
  await reveal.press("Enter");
  await prior;
  const center = page.getByRole("region", { name: "Business command center" });
  const chart = center.getByRole("slider", { name: "Ordered sales by day" });
  await expect(chart).toHaveAttribute("aria-valuenow", "30");
  await chart.press("Home");
  await expect(chart).toHaveAttribute("aria-valuenow", "1");
  await expect(chart).toHaveAttribute("aria-valuetext", /13 Dec/);
  await expect(
    center.getByRole("heading", {
      name: "Business Intelligence and Action Centre",
    }),
  ).toBeVisible();
  await expect(
    center.getByRole("link", { name: /Review connection.*sync failed/ }),
  ).toBeVisible();
  const countBefore = capture.calls.filter(
    ({ path }) => path === "/finance/product-leaders",
  ).length;
  await center.getByRole("button", { name: "Rank by: Net sales" }).click();
  await center.getByRole("button", { name: "Units sold", exact: true }).click();
  await expect(
    center.getByRole("button", { name: "Rank by: Units sold" }),
  ).toBeVisible();
  await expect(center.locator(".sp-cc-rank button").first()).toHaveText(
    "Bamboo drawer organizer",
  );
  expect(
    capture.calls.filter(({ path }) => path === "/finance/product-leaders"),
  ).toHaveLength(countBefore);

  await center.getByRole("button", { name: "Rank by: Units sold" }).click();
  await center.getByRole("button", { name: "Net sales", exact: true }).click();
  await center.getByRole("button", { name: "Bamboo drawer organizer" }).click();
  const product = page.getByRole("dialog", {
    name: "Product performance details",
  });
  await expect(product.getByText("TEST123450", { exact: false })).toBeVisible();
  await page.keyboard.press("Escape");

  await center.getByRole("button", { name: "Inspect low stock: 9" }).click();
  await expect(
    center.getByRole("list", { name: "Low stock records" }),
  ).toContainText("Ceramic oil dispenser");
  await center
    .getByRole("button", { name: "Collapse Inventory health" })
    .click();
  await expect(
    center.getByRole("group", { name: "Recorded stock categories" }),
  ).toBeHidden();
  await page.reload();
  await reveal.focus();
  await reveal.press("Enter");
  await expect(
    center.getByRole("button", { name: "Expand Inventory health" }),
  ).toBeVisible();
  expect(capture.workspaceCalls()).toBe(0);
});

test("expanded navigation uses inline disclosures and preserves active ancestors", async ({
  page,
}) => {
  await setup(page);
  await page.goto("/app#Sales%20history");
  await page.getByRole("button", { name: "Expand navigation" }).click();
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  const modules = nav.getByRole("button", { name: "Modules" });
  await expect(modules).toHaveAttribute("aria-expanded", "true");
  const sales = nav.getByRole("link", { name: "Sales history" });
  await expect(sales).toHaveAttribute("aria-current", "page");
  await sales.focus();
  await page.keyboard.press("Escape");
  await expect(modules).toBeFocused();
  await expect(sales).toBeHidden();
  await nav.getByRole("button", { name: "Analytics" }).click();
  await expect(
    nav.getByRole("link", { name: "Sales Intelligence" }),
  ).toBeVisible();
  await expect(page.locator(".sp-sidebar .sp-nav-popover")).toHaveCount(0);
});

test("Research opens from authenticated bootstrap and leaves provider actions gated by consent", async ({
  page,
}) => {
  const capture = await setup(page);
  await page.route("**/api/research/config", (route) =>
    route.fulfill({
      json: {
        canWrite: true,
        aiEnabled: true,
        limits: { enabled: true },
        providers: [],
        reason: "Synthetic research configuration",
      },
    }),
  );
  let writes = 0;
  page.on("request", (request) => {
    if (request.url().includes("/api/research/") && request.method() !== "GET")
      writes++;
  });
  await page.goto("/app#Research");
  await expect(
    page.getByRole("heading", { name: "Keyword and product intelligence" }),
  ).toBeVisible();
  await expect(
    page.getByText("Synthetic research configuration"),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Generate keyword suggestions" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Analyze visible attributes" }),
  ).toBeDisabled();
  expect(capture.workspaceCalls()).toBe(0);
  expect(writes).toBe(0);
});

test("Hybrid Light is the default, Original is preserved, and investigation uses scoped finance", async ({
  page,
}) => {
  const capture = await setup(page, { missing: true });
  let releaseAccount: () => void = () => undefined;
  const accountReady = new Promise<void>((resolve) => {
    releaseAccount = resolve;
  });
  const holdAccount: Parameters<Page["route"]>[1] = async (route) => {
    await accountReady;
    return route.fulfill({ json: account });
  };
  await page.route("**/api/account/session", holdAccount);
  try {
    await page.goto("/app");
    await expect(
      page.getByRole("status").filter({ hasText: "Loading your account" }),
    ).toBeVisible();
    await expect(page.locator(".sp-auth .public-site")).toHaveCSS(
      "background-color",
      "rgb(238, 239, 237)",
    );
  } finally {
    releaseAccount();
  }
  await expect(page.getByText("Recorded spend", { exact: true })).toBeVisible();
  await page.unroute("**/api/account/session", holdAccount);
  const shell = page.locator(".sp-dashboard-shell");
  await expect(shell).toHaveAttribute("data-look", "hybrid");
  await expect(shell).toHaveAttribute("data-design", "folio-atlas");
  await expect(shell).toHaveAttribute("data-theme", "light");
  await expect(shell).toHaveAttribute("data-chart", "aurora");
  await page.goto("/app#Appearance");
  await page.getByRole("radio", { name: "Original", exact: true }).check();
  await expect(shell).toHaveAttribute("data-look", "original");
  await page.getByRole("button", { name: "Discard preview" }).click();
  await expect(shell).toHaveAttribute("data-look", "hybrid");
  await expect(shell).toHaveAttribute("data-design", "folio-atlas");
  await page.getByRole("radio", { name: "Original", exact: true }).check();
  await page.getByRole("radio", { name: "Obsidian", exact: true }).check();
  await page.getByRole("button", { name: "Apply appearance" }).click();
  await page.reload();
  await expect(shell).toHaveAttribute("data-look", "original");
  await expect(shell).toHaveAttribute("data-theme", "obsidian");
  await page.goto("/app#Overview");
  await expect(page.getByText("Recorded spend", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Investigate this chart/ }),
  ).toHaveCount(0);
  await page.goto("/app#Appearance");
  await page.getByRole("button", { name: "Preview defaults" }).click();
  await expect(shell).toHaveAttribute("data-look", "hybrid");
  await expect(shell).toHaveAttribute("data-design", "folio-atlas");
  await expect(shell).toHaveAttribute("data-theme", "light");
  await expect(shell).toHaveAttribute("data-chart", "aurora");
  await page.getByRole("button", { name: "Apply appearance" }).click();
  const beforeOverview = capture.calls.length;
  await page.goto("/app#Overview");
  await expect(shell).toHaveAttribute("data-theme", "light");
  await expect(page.getByText("Recorded spend", { exact: true })).toBeVisible();
  await expect.poll(() => capture.calls.length - beforeOverview).toBe(7);
  await page.getByRole("button", { name: /Investigate this chart/ }).click();
  const dialog = page.getByRole("dialog", { name: "Chart investigation" });
  await expect(
    dialog.getByText("Ordered sales", { exact: true }),
  ).toBeVisible();
  await expect(dialog.getByText(/manufacturing costs missing/)).toBeVisible();
  await expect(
    dialog.getByText(/Conversational analysis requires setup/),
  ).toBeVisible();
  await expect(
    dialog.getByRole("link", { name: "Open product profitability" }),
  ).toHaveAttribute("href", "#Product%20profitability");
  await page.keyboard.press("Escape");
  expect(capture.calls.length - beforeOverview).toBe(7);
  expect(capture.workspaceCalls()).toBe(0);
});

test("Studio changes stepped, dot-matrix and heatmap renderers without refetching", async ({
  page,
}) => {
  const capture = await setup(page);
  await page.goto("/app#Sales%20Intelligence");
  await expect(
    page.getByRole("region", { name: "Metric by period" }),
  ).toBeVisible();
  const initial = capture.calls.filter(
    (call) => call.path === "/finance",
  ).length;
  await page.getByText("Chart: Textured bars", { exact: true }).click();
  await page.getByRole("button", { name: "Stepped", exact: true }).click();
  const plot = page.getByRole("img", { name: "Selected metric trend" });
  const line = plot.locator("polyline").first();
  await expect(line).toBeVisible();
  const coordinates = (await line.getAttribute("points"))!.split(" ");
  expect(coordinates[0].split(",")[1]).toBe(coordinates[1].split(",")[1]);
  await page.getByText("Chart: Stepped", { exact: true }).click();
  await page.getByRole("button", { name: "Dot matrix", exact: true }).click();
  await page.getByText("Chart settings", { exact: true }).click();
  await page
    .getByText("Chart appearance: Use workspace", { exact: true })
    .click();
  await page.getByRole("button", { name: "Pulse", exact: true }).click();
  await expect(plot.locator("[data-dot-date]")).toHaveCount(30);
  await expect(page.locator(".sp-studio-panel")).toHaveAttribute(
    "data-chart",
    "pulse",
  );
  await page.getByRole("checkbox", { name: "Show chart grid" }).check();
  await expect(plot.locator(".sp-studio-gridline")).toHaveCount(5);
  const box = (await plot.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.36, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.5, {
    steps: 4,
  });
  await page.mouse.up();
  await expect(page.getByRole("button", { name: "Reset zoom" })).toBeEnabled();
  expect(await plot.locator("[data-dot-date]").count()).toBeLessThan(30);
  await page.getByRole("button", { name: "Reset zoom" }).click();
  await page.getByText("Chart: Dot matrix", { exact: true }).click();
  await page.getByRole("button", { name: "Heatmap", exact: true }).click();
  const heatmap = page.getByRole("region", { name: "Metric by period" });
  await expect(heatmap.getByRole("button")).toHaveCount(30);
  const firstDay = heatmap.getByRole("button").first();
  await firstDay.click();
  await expect(firstDay).toHaveAttribute("aria-pressed", "true");
  await expect(heatmap.getByText(/13 Dec/).first()).toBeVisible();
  await page.getByRole("button", { name: "Linked metric: Off" }).click();
  await page.getByRole("button", { name: "Units sold", exact: true }).click();
  const linked = page.getByRole("region", { name: "Units sold by period" });
  await expect(linked.getByRole("button").first()).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await linked.getByRole("button").nth(1).click();
  await expect(heatmap.getByRole("button").nth(1)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(capture.calls.filter((call) => call.path === "/finance")).toHaveLength(
    initial,
  );
});

test("fee and expense summaries come from reconciled finance with independent record reads", async ({
  page,
}) => {
  const capture = await setup(page, { visual: true });
  const financeRead = page.waitForRequest((request) =>
    new URL(request.url()).pathname.endsWith("/v1/finance"),
  );
  await page.goto("/app#Amazon%20fees");
  const query = new URL((await financeRead).url()).searchParams;
  expect([...query.keys()].sort()).toEqual(["currency", "end", "start"]);
  await expect(
    page.getByRole("term").filter({ hasText: /^Reconciled Amazon fees$/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Fees by posting day" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Amazon fees", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Investigate this chart/ }).click();
  const investigation = page.getByRole("dialog", {
    name: "Chart investigation",
  });
  await expect(
    investigation.getByText(/Amazon source coverage unverified/),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto("/app#Expense%20history");
  await expect(
    page.getByRole("region", { name: "Operating expenses by day" }),
  ).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Allocated expense categories" }),
  ).toContainText("Packaging");
  expect(capture.calls.map(({ path }) => path)).toEqual(
    expect.arrayContaining(["/finance", "/records/fees", "/records/expenses"]),
  );
  expect(capture.workspaceCalls()).toBe(0);
});

test("campaign status scopes attribution, and inspection returns focus to the selected campaign", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/api/config", (route) =>
    route.fulfill({
      json: { mode: "live", supabaseUrl: null, publishableKey: null },
    }),
  );
  const workspace = createFixture();
  const campaigns = workspace.campaigns
    .filter((campaign) => campaign.currency === "INR")
    .slice(0, 2);
  const [active, paused] = campaigns;
  await page.route("**/api/live/workspace*", (route) =>
    route.fulfill({
      json: {
        ...workspace,
        mode: "live",
        campaigns: campaigns.map((campaign, index) => ({
          ...campaign,
          status: index ? "Paused" : "Active",
          daily: [
            {
              ...campaign.daily[0],
              date: "2026-01-05",
              spend: 1200,
              sales: 7200,
            },
          ],
        })),
      },
    }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app#Advertising");
  const ledger = page.getByRole("region", {
    name: "Campaign performance ledger",
  });
  await expect(
    ledger.getByRole("button", {
      name: new RegExp(active.name.split("|")[0].trim()),
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Campaign status: All statuses" })
    .click();
  await page
    .getByRole("group", { name: "Campaign status", exact: true })
    .getByRole("button", { name: "Paused", exact: true })
    .click();
  await expect(ledger.getByText(active.name, { exact: true })).toHaveCount(0);
  const inspect = ledger.getByRole("button", {
    name: new RegExp(paused.name.split("|")[0].trim()),
  });
  await inspect.click();
  const drawer = page.getByRole("dialog", { name: paused.name });
  await expect(
    drawer.getByText("Attributed sales", { exact: true }).first(),
  ).toBeVisible();
  await expect(
    drawer.getByText("₹72.00", { exact: true }).first(),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(inspect).toBeFocused();
  const search = page.getByRole("textbox", { name: "Search campaigns" });
  await search.fill(active.name);
  await search.press("Enter");
  await expect(
    page.getByText("No campaigns match these filters", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("₹0.00", { exact: true })).toHaveCount(0);
});

if (process.env.SELLERPIECE_VISUAL_MATRIX === "1") {
  test.use({
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  test("capture the authenticated SellerPiece route matrix with synthetic data", async ({
    page,
  }) => {
    test.setTimeout(600_000);
    const output = test.info().outputPath("visual-matrix");
    await mkdir(output, { recursive: true });
    const capture = await setup(page, { visual: true });
    let legacyReads = 0;
    await page.route("**/api/config", (route) =>
      route.fulfill({
        json: {
          mode: new URL(page.url()).pathname === "/demo" ? "fixture" : "live",
          supabaseUrl: null,
          publishableKey: null,
        },
      }),
    );
    const legacyWorkspace = {
      ...visualWorkspace,
      mode: "live",
      campaigns: visualWorkspace.campaigns.map((campaign) => ({
        ...campaign,
        daily: campaign.daily.slice(0, 11).map((day, index) => ({
          ...day,
          date: `2026-01-${String(index + 1).padStart(2, "0")}`,
        })),
      })),
    };
    await page.route("**/api/live/workspace*", (route) => {
      legacyReads++;
      return route.fulfill({ json: legacyWorkspace });
    });
    await page.route("**/api/research/config", (route) =>
      route.fulfill({
        json: {
          canWrite: true,
          aiEnabled: false,
          providers: [],
          reason: "Synthetic visual fixture",
        },
      }),
    );

    const major = [
      "Overview",
      "Sales Intelligence",
      "Sales history",
      "Catalog",
      "Stock",
      "Profit & loss",
      "Product profitability",
      "Amazon fees",
      "Expense history",
      "Settlements",
      "Returns & refunds",
      "Refunds",
      "Reimbursements",
      "Cashflow",
      "Repricer",
      "Advertising",
      "PPC Manager",
      "PPC Automation",
      "Alerts",
      "Bulk Jobs",
      "Listing Manager",
      "Create Listing",
      "Local Bulk Builder",
      "Research",
      "Reports",
      "Settings",
      "Appearance",
    ];
    const workflows = [
      "Orders",
      "Products",
      "Inventory",
      "Returns",
      "Expenses",
      "Dashboard",
    ];
    const representative = [
      "Overview",
      "Sales Intelligence",
      "Sales history",
      "Advertising",
      "Repricer",
      "Create Listing",
      "Settings",
    ];
    const screenshot = async (file: string) => {
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.screenshot({
        path: `${output}/${file}`,
        quality: 82,
        animations: "disabled",
      });
    };
    const results = [];
    for (const theme of ["Light", "Obsidian"]) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/app#Appearance");
      await page.getByRole("radio", { name: theme, exact: true }).check();
      await page.getByRole("button", { name: "Apply appearance" }).click();
      await expect(page.locator(".sp-dashboard-shell")).toHaveAttribute(
        "data-theme",
        theme.toLowerCase(),
      );
      for (const width of [1440, 390, 1920, 1280, 1024, 768]) {
        await page.setViewportSize({
          width,
          height: width === 390 ? 844 : 900,
        });
        const routes =
          width === 1440 || width === 390
            ? [...major, ...workflows]
            : representative;
        for (const route of routes) {
          const file = `${theme.toLowerCase()}-${width}-${route.toLowerCase().replace(/[^a-z]+/g, "-")}.jpg`;
          const first = capture.calls.length;
          const legacy = legacyReads;
          const start = performance.now();
          await page.goto("/app#" + encodeURIComponent(route));
          const main = page.locator("#sp-main");
          await expect(main).toBeVisible();
          await expect(main.locator(".sp-bootstrap").first()).toBeHidden();
          await expect(main.getByText(/^Loading .+…$/).first()).toBeHidden();
          const readyMs = Math.round(performance.now() - start);
          const overflow = await page.evaluate(
            () =>
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          );
          const reads = capture.calls.slice(first);
          results.push({
            route,
            theme,
            width,
            file,
            overflow,
            readyMs,
            reads: reads.length,
            bytes: reads.reduce((total, request) => total + request.bytes, 0),
            legacyReads: legacyReads - legacy,
            alerts: await main.getByRole("alert").allTextContents(),
          });
          await screenshot(`${file}`);
        }
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/app#Sales%20history");
      const market = page.getByRole("button", { name: /Marketplace:/ });
      await market.click();
      await expect(
        page.getByRole("group", { name: "Marketplace", exact: true }),
      ).toBeVisible();
      await screenshot(`${theme.toLowerCase()}-390-open-marketplace.jpg`);
      await market.press("Escape");
    }
    for (const theme of ["Light", "Obsidian"]) {
      await page.goto("/app#Appearance");
      await page.getByRole("radio", { name: theme, exact: true }).check();
      await page.getByRole("button", { name: "Apply appearance" }).click();
      for (const width of [1440, 390]) {
        await page.setViewportSize({
          width,
          height: width === 390 ? 844 : 900,
        });
        await page.goto("/app#Overview");
        await page.reload();
        const load = page.getByRole("button", {
          name: "Load business command center",
        });
        await load.focus({ timeout: 5000 });
        await page.keyboard.press("Enter");
        const center = page.getByRole("region", {
          name: "Business command center",
        });
        await expect(center).toBeVisible();
        await expect(center.getByText(/^Loading .+…$/).first()).toBeHidden();
        await center.scrollIntoViewIfNeeded();
        await screenshot(`${theme.toLowerCase()}-${width}-command-center.jpg`);
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    const presets = [];
    const presetCases = [
      { theme: "Graphite", scheme: "dark" },
      { theme: "Midnight", scheme: "dark" },
      { theme: "Forest", scheme: "dark" },
      { theme: "System", scheme: "light" },
      { theme: "System", scheme: "dark" },
    ] as const;
    const operationalPresets = [];
    const operationalRoutes = [
      "Advertising",
      "PPC Manager",
      "PPC Automation",
      "Listing Manager",
      "Create Listing",
      "Bulk Jobs",
      "Local Bulk Builder",
    ];
    for (const { theme, scheme } of presetCases) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/app#Appearance");
      await page.getByRole("radio", { name: theme, exact: true }).check();
      await page.getByRole("button", { name: "Apply appearance" }).click();
      await page.goto("/app#Sales%20Intelligence");
      const chart = page.getByRole("button", { name: /Chart: Textured bars/ });
      await chart.click();
      await expect(
        page.getByRole("group", { name: "Chart", exact: true }),
      ).toBeVisible();
      const scan = await new AxeBuilder({ page })
        .include("#sp-main")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      presets.push({
        theme,
        scheme,
        violations: scan.violations.map(({ id, nodes }) => ({
          id,
          targets: nodes.map(({ target }) => target),
        })),
      });
      await screenshot(`${theme.toLowerCase()}-${scheme}-1440-studio-menu.jpg`);
      for (const width of [1440, 390]) {
        await page.setViewportSize({
          width,
          height: width === 390 ? 844 : 900,
        });
        for (const route of operationalRoutes) {
          await page.goto("/app#" + encodeURIComponent(route));
          const main = page.locator("#sp-main");
          await expect(main).toBeVisible();
          await expect(main.locator(".sp-bootstrap").first()).toBeHidden();
          await expect(main.getByText(/^Loading .+…$/).first()).toBeHidden();
          const overflow = await page.evaluate(
            () =>
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          );
          expect(overflow, `${theme} ${scheme} ${width} ${route}`).toBe(0);
          if (route === "Advertising" && width === 390) {
            const trigger = page.getByRole("button", {
              name: "Campaign status: All statuses",
            });
            await trigger.press("ArrowDown");
            await expect(
              page.getByRole("group", { name: "Campaign status", exact: true }),
            ).toBeVisible();
            await screenshot(
              `${theme.toLowerCase()}-${scheme}-390-campaign-menu.jpg`,
            );
            await page.keyboard.press("Escape");
            await expect(trigger).toBeFocused();
          }
          const file = `${theme.toLowerCase()}-${scheme}-${width}-${route.toLowerCase().replace(/[^a-z]+/g, "-")}.jpg`;
          await screenshot(file);
          operationalPresets.push({
            theme,
            scheme,
            width,
            route,
            file,
            overflow,
          });
        }
      }
    }
    await writeFile(
      `${output}/operational-presets.json`,
      JSON.stringify(operationalPresets, null, 2) + "\n",
    );
    await writeFile(
      `${output}/presets.json`,
      JSON.stringify(presets, null, 2) + "\n",
    );
    await page.emulateMedia({ colorScheme: "light" });
    for (const look of ["Original", "Hybrid", "Folio × Atlas"]) {
      await page.goto("/app#Appearance");
      await page.getByRole("radio", { name: look, exact: true }).check();
      await page.getByRole("radio", { name: "Light", exact: true }).check();
      await page.getByRole("button", { name: "Apply appearance" }).click();
      for (const width of [1440, 390]) {
        await page.setViewportSize({
          width,
          height: width === 390 ? 844 : 900,
        });
        await page.goto("/app#Overview");
        await expect(
          page.getByText("Recorded spend", { exact: true }),
        ).toBeVisible();
        await screenshot(
          `look-${look === "Folio × Atlas" ? "folio-atlas" : look.toLowerCase()}-${width}.jpg`,
        );
      }
    }
    const entryPoints = [
      "/login",
      "/signup",
      "/forgot-password",
      "/verify-email",
      "/reset-password",
      "/account",
      "/onboarding",
      "/connect-amazon",
      "/admin",
      "/demo",
    ];
    const entryReviews = [];
    await page.route("**/api/account/session", (route) =>
      route.fulfill({
        json: {
          ...account,
          onboarding_completed: !page.url().endsWith("/onboarding"),
        },
      }),
    );
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      for (const path of entryPoints) {
        await page.goto(path);
        await expect(page.locator("#root")).not.toBeEmpty();
        await expect(
          page
            .getByText(/^Loading (SellerPiece|your account|administration)…$/)
            .first(),
        ).toBeHidden();
        const file = `entry-${width}-${path.slice(1)}.jpg`;
        await screenshot(`${file}`);
        entryReviews.push({
          file,
          route: path,
          width,
          overflow: await page.evaluate(
            () =>
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          ),
        });
      }
    }
    await page.unroute("**/api/account/session");
    await page.route("**/api/account/session", (route) =>
      route.fulfill({ json: account }),
    );
    await page.goto("/app#Appearance");
    await page.getByRole("radio", { name: "Light", exact: true }).check();
    await page.getByRole("button", { name: "Apply appearance" }).click();
    const cold = [];
    for (const route of [
      "Overview",
      "Sales Intelligence",
      "Sales history",
      "Repricer",
      "Advertising",
      "Reports",
      "Settings",
    ]) {
      await page.goto("about:blank");
      const first = capture.calls.length;
      const legacy = legacyReads;
      const start = performance.now();
      await page.goto("/app#" + encodeURIComponent(route));
      const main = page.locator("#sp-main");
      await expect(main).toBeVisible();
      await expect(main.locator(".sp-bootstrap").first()).toBeHidden();
      await expect(main.getByText(/^Loading .+…$/).first()).toBeHidden();
      const reads = capture.calls.slice(first);
      cold.push({
        route,
        readyMs: Math.round(performance.now() - start),
        reads: reads.length,
        bytes: reads.reduce((sum, request) => sum + request.bytes, 0),
        legacyReads: legacyReads - legacy,
      });
    }
    await writeFile(
      `${output}/entry-points.json`,
      JSON.stringify(entryReviews, null, 2),
    );
    await writeFile(`${output}/cold-reads.json`, JSON.stringify(cold, null, 2));
    await writeFile(
      `${output}/matrix.json`,
      JSON.stringify(results, null, 2) + "\n",
    );
    console.log(
      `Captured ${results.length} synthetic route and viewport combinations.`,
    );
  });
}
test("large signed spend fits the ring and exposes the precise amount by keyboard", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/api/live/frontend/v1/finance?**", async (route) => {
    const data = finance(new URL(route.request().url()), false);
    Object.assign(data.totals, {
      amazonFees: -1234567890123,
      shipping: 0,
      cogs: 0,
      advertising: 0,
      expenses: 0,
    });
    await route.fulfill({ json: { data, meta: { asOf, source: "live" } } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app");
  const value = page.getByRole("button", { name: /Inspect Recorded spend/ });
  await expect(value).toHaveAttribute("data-compact", "true");
  const exact = await value.getAttribute("title");
  expect(exact).toContain("12,34,56,78,901.23");
  const fits = await value.evaluate((el) => {
    const visible = el.querySelectorAll("strong")[1].getBoundingClientRect();
    const frame = el.getBoundingClientRect();
    return visible.left >= frame.left - 1 && visible.right <= frame.right + 1;
  });
  expect(fits).toBe(true);
  await value.focus();
  await value.press("Enter");
  await expect(page.locator(".sp-money-detail:popover-open b")).toHaveText(
    exact!,
  );
  await page.keyboard.press("Escape");
  const period = page.getByRole("button", {
    name: "Period: Last 30 Days",
    exact: true,
  });
  await period.press("ArrowDown");
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "Period: Last 7 Days", exact: true }),
  ).toBeFocused();
});
test("calendar keyboard inspection fetches a day only after selection", async ({
  page,
}) => {
  const capture = await setup(page);
  await page.goto("/app");
  const calendar = page.getByRole("region", {
    name: "Business performance calendar",
  });
  await calendar.locator(".sp-daily-total").waitFor();
  const selected = calendar.locator('[aria-pressed="true"]');
  const original = await selected.getAttribute("aria-label");
  const calls = capture.calls.filter((call) => call.path === "/finance").length;
  await selected.focus();
  await selected.press("ArrowLeft");
  expect(await selected.getAttribute("aria-label")).toBe(original);
  expect(capture.calls.filter((call) => call.path === "/finance")).toHaveLength(
    calls,
  );
  await page.keyboard.press("Enter");
  await expect(selected).not.toHaveAttribute("aria-label", original!);
  await expect(selected).toBeFocused();
});
test("a failed connection check leaves a signed-in recovery action", async ({
  page,
}) => {
  await setup(page);
  let reads = 0;
  await page.route("**/api/live/amazon/private/status", (route) => {
    reads++;
    return route.fulfill({ status: 503, json: { error: "Unavailable" } });
  });
  await page.goto("/connect-amazon");
  const retry = page.getByRole("button", {
    name: "Check connection status again",
  });
  await expect(retry).toBeVisible();
  await expect(page.getByText("Checking connection…")).toHaveCount(0);
  await expect(
    page
      .getByRole("navigation", { name: "Website" })
      .getByRole("link", { name: "Your account" }),
  ).toBeVisible();
  await retry.click();
  await expect(retry).toBeVisible();
  expect(reads).toBe(2);
});
test("the first visible chart menu frame is anchored to its trigger", async ({
  page,
}) => {
  await setup(page);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/app#Sales%20Intelligence");
  const trigger = page.getByRole("button", {
    name: "Chart: Textured bars",
    exact: true,
  });
  await trigger.scrollIntoViewIfNeeded();
  const observed = trigger.evaluate(
    (button) =>
      new Promise<boolean>((resolve) => {
        const menu = document.getElementById(
          button.getAttribute("aria-controls")!,
        )!;
        function sample() {
          if (
            !menu.matches(":popover-open") ||
            getComputedStyle(menu).visibility === "hidden"
          ) {
            requestAnimationFrame(sample);
            return;
          }
          const panel = menu.getBoundingClientRect();
          const anchor = button.getBoundingClientRect();
          resolve(
            Math.min(
              Math.abs(panel.top - anchor.bottom),
              Math.abs(panel.bottom - anchor.top),
            ) <= 5 &&
              panel.left >= 8 &&
              panel.right <= innerWidth - 8,
          );
        }
        requestAnimationFrame(sample);
      }),
  );
  await trigger.click();
  expect(await observed).toBe(true);
  await expect(
    page.getByRole("button", { name: "Textured bars", exact: true }),
  ).toBeFocused();
});

test("Studio shows invalid ranges with their fields and preserves the applied series", async ({
  page,
}) => {
  const capture = await setup(page);
  await page.goto("/app#Sales%20Intelligence");
  await expect(
    page.getByRole("region", { name: "Chart workspace" }),
  ).toBeVisible();
  const filters = page.getByRole("form", { name: "Chart filters" });
  await filters.getByLabel("From").fill("2026-01-12");
  const before = capture.calls.filter(({ path }) => path === "/finance").length;
  await filters.getByRole("button", { name: "Apply date range" }).click();
  await expect(filters.getByRole("alert")).toHaveText(
    "Start date must be on or before the end date.",
  );
  await expect(filters.getByLabel("From")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  expect(capture.calls.filter(({ path }) => path === "/finance")).toHaveLength(
    before,
  );
  await filters.getByLabel("From").fill("2026-01-01");
  await filters.getByRole("button", { name: "Apply date range" }).click();
  await expect(filters.getByRole("alert")).toHaveCount(0);
});

test("Catalog presents one workspace-level management entry", async ({
  page,
}) => {
  await setup(page, { visual: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app#Catalog");
  const main = page.locator("#sp-main");
  await expect(main.getByRole("table")).toBeVisible();
  await expect(main.locator('a[href="#Products"]:visible')).toHaveCount(1);
  await expect(
    main.getByRole("link", { name: /Open products workspace/ }),
  ).toBeVisible();
});

test("mobile Stock keeps long observation timestamps in their cells", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/api/live/frontend/v1/records/inventory?**", (route) =>
    route.fulfill({
      json: {
        data: [
          {
            id: "fixture-stock",
            name: "Synthetic stocked item",
            sku: "SYN-STOCK",
            asin: "B0TESTSTOCK",
            marketplace: "IN",
            currency: "INR",
            stock: 21,
            inbound: 7,
            amazonFba: { quantity: 0, observedAt: "2026-01-11T12:35:00.000Z" },
            amazonObservedAt: "2026-01-11T12:35:00.000Z",
          },
        ],
        meta: { asOf, source: "live", nextCursor: null },
      },
    }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app#Stock");
  const cell = page.locator('td[data-label="FBA fulfillable"]');
  await expect(cell).toContainText("0");
  await expect(cell.locator("time")).toHaveText("11 Jan 2026, 12:35 UTC");
  await expect(page.locator('td[data-label="FBM available"]')).toHaveText(
    "Unavailable",
  );
  await expect(cell).toBeVisible();
  await expect
    .poll(() =>
      cell.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const { left, right } = element.getBoundingClientRect();
        return Array.from(range.getClientRects()).every(
          (rect) => rect.left >= left - 1 && rect.right <= right + 1,
        );
      }),
    )
    .toBe(true);
  await page.getByRole("button", { name: "View", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Inventory details" });
  await expect(
    drawer.getByText("2026-01-11T12:35:00.000Z", { exact: true }).first(),
  ).toBeVisible();
});

test("Studio inspects adjacent bars with a single keyboard tab entry", async ({
  page,
}) => {
  const capture = await setup(page);
  await page.goto("/app#Sales%20Intelligence");
  const plot = page.getByRole("region", { name: "Metric by period" });
  const bars = plot.getByRole("button");
  await expect(bars.last()).toHaveAttribute("aria-pressed", "true");
  const previous = bars.nth((await bars.count()) - 2);
  const reads = capture.calls.filter(({ path }) => path === "/finance").length;
  await bars.last().press("ArrowLeft");
  await expect(previous).toBeFocused();
  await expect(previous).toHaveAttribute("aria-pressed", "true");
  await expect(plot.locator("button[tabindex='0']")).toHaveCount(1);
  await previous.press("Home");
  await expect(bars.first()).toBeFocused();
  expect(capture.calls.filter(({ path }) => path === "/finance")).toHaveLength(
    reads,
  );
});

for (const scope of [
  {
    start: "2026-12-05",
    end: "2026-12-06",
    currency: "INR",
    market: "India",
    code: "IN",
  },
  {
    start: "2026-12-02",
    end: "2026-12-03",
    currency: "USD",
    market: "United States",
    code: "US",
  },
]) {
  test(`Sales history carries ${scope.start}–${scope.end} into Orders CSV and Back`, async ({
    page,
  }) => {
    const capture = await setup(page);
    await page.goto("/app#Sales history");
    await page.getByLabel("From", { exact: true }).fill(scope.start);
    await page.getByLabel("Through", { exact: true }).fill(scope.end);
    await page.getByRole("button", { name: /^Marketplace:/ }).click();
    await page.getByRole("button", { name: scope.market, exact: true }).click();
    await page.getByRole("button", { name: /^Currency:/ }).click();
    await page
      .getByRole("button", { name: scope.currency, exact: true })
      .click();
    await page.getByRole("button", { name: "Apply filters" }).click();
    const search = page.getByRole("searchbox", {
      name: "Search all matching Amazon orders",
    });
    await search.fill("SYN-DEC");
    await page.getByRole("button", { name: "Search collection" }).click();
    await page.getByRole("link", { name: /Open orders workspace/ }).click();
    await expect(
      page.getByText(
        new RegExp(
          `Export scope.*${scope.start}.*${scope.end}.*${scope.currency}.*SYN-DEC`,
        ),
      ),
    ).toBeVisible();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export", exact: true }).click();
    const csv = await readFile((await (await download).path())!, "utf8");
    expect(csv.trim().split(/\r?\n/).slice(1)).toEqual([
      `${scope.start},SYN-DEC-A,TEST-PRODUCT,${scope.code},${scope.currency},1,253499,Shipped`,
      `${scope.end},SYN-DEC-B,TEST-PRODUCT,${scope.code},${scope.currency},1,253499,Shipped`,
    ]);
    expect(capture.workspaceCalls()).toBe(0);
    await page.goBack();
    await expect(page.getByLabel("From", { exact: true })).toHaveValue(
      scope.start,
    );
    await expect(page.getByLabel("Through", { exact: true })).toHaveValue(
      scope.end,
    );
    await expect(search).toHaveValue("SYN-DEC");
  });
}

test("overview applies range inputs as a draft and plots equally sized complete intervals", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/api/live/frontend/v1/finance?*", (route) => {
    const url = new URL(route.request().url());
    const data = finance(url, false);
    data.daily = data.daily.map((day) => ({ ...day, sales: 100_00 }));
    data.totals.sales = data.daily.length * 100_00;
    return route.fulfill({ json: { data, meta: { source: "live" } } });
  });
  await page.goto("/app");
  const range = page.getByRole("button", { name: "Range", exact: true });
  await range.click();
  let form = page.getByRole("dialog", { name: "Chart filters" });
  await form.getByLabel("Metric").selectOption("units");
  await page.keyboard.press("Escape");
  await expect(range).toBeFocused();
  await expect(
    page.getByRole("heading", { name: "Ordered sales revenue" }),
  ).toBeVisible();
  await range.click();
  form = page.getByRole("dialog", { name: "Chart filters" });
  await expect(form.getByLabel("Metric")).toHaveValue("sales");
  await form.getByLabel("Start", { exact: true }).fill("2026-01-01");
  await form.getByLabel("End", { exact: true }).fill("2026-01-14");
  await form.getByRole("button", { name: "Apply" }).click();
  await expect(range).toHaveAttribute("aria-pressed", "true");
  const chart = page.locator(".sp-bar-chart");
  await expect(
    chart.getByRole("button", { name: /Ordered sales: ₹200/ }),
  ).toHaveCount(7);
  await expect(page.locator(".sp-revenue-total")).toContainText("₹1,400");
  await range.click();
  await form.getByLabel("End", { exact: true }).fill("2026-01-13");
  await form.getByRole("button", { name: "Apply" }).click();
  await expect(
    chart.getByRole("button", { name: /₹100, partial interval/ }),
  ).toHaveCount(1);
});

test("Bulk Operations command resolves the workspace name and keeps its legacy link", async ({
  page,
}) => {
  await setup(page);
  await page.goto("/app");
  await expect(
    page.getByRole("heading", { name: "Overview", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Control+k");
  await page
    .getByRole("searchbox", { name: "Find a workspace page" })
    .fill("Bulk Operations");
  const link = page
    .getByRole("dialog")
    .getByRole("link", { name: "Bulk Operations" });
  await expect(link).toHaveAttribute("href", "#Bulk Jobs");
  await link.click();
  await expect(
    page.getByRole("heading", { name: "Bulk Operations", exact: true }).first(),
  ).toBeVisible();
});

test("research library distinguishes failed and empty responses and retries the same filters", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/api/research/config", (route) =>
    route.fulfill({
      json: { canWrite: false, aiEnabled: false, providers: [] },
    }),
  );
  const observed: string[] = [];
  await page.route("**/api/research/library/groups?*", (route) => {
    const search = new URL(route.request().url()).searchParams;
    if (search.get("q") !== "studio")
      return route.fulfill({ json: { items: [], total: 0, pageSize: 50 } });
    observed.push(search.toString());
    if (observed.length === 1)
      return route.fulfill({
        status: 503,
        json: { error: "Temporary failure" },
      });
    return route.fulfill({ json: { items: [], total: 0, pageSize: 50 } });
  });
  await page.goto("/app#Research");
  await page
    .getByRole("button", { name: "Keyword Groups", exact: true })
    .click();
  await page.getByLabel("Search research").fill("studio");
  await expect(page.getByRole("alert")).toContainText(
    "could not load this research library",
  );
  await expect(
    page.getByText("No research records match these filters."),
  ).toHaveCount(0);
  await expect(page.getByText(/0 records · page/)).toHaveCount(0);
  await page.getByRole("button", { name: "Retry library" }).click();
  await expect(
    page.getByText("No research records match these filters."),
  ).toBeVisible();
  expect(observed).toEqual([observed[0], observed[0]]);
});

test("bulk job detail separates a missing job from a recoverable read failure", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/api/bulk-listings?*", (route) =>
    route.fulfill({ json: { items: [auditBulkJob], total: 1 } }),
  );
  await page.route("**/api/bulk-listings/definitions", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/bulk-listings/templates", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/listings/config", (route) =>
    route.fulfill({ json: { publishingEnabled: false } }),
  );
  let reads = 0;
  await page.route(`**/api/bulk-listings/${auditBulkJob.id}?*`, (route) => {
    expect(route.request().method()).toBe("GET");
    if (++reads === 1)
      return route.fulfill({ status: 404, json: { error: "Missing job" } });
    if (reads === 2)
      return route.fulfill({
        status: 503,
        json: { error: "Temporarily unavailable" },
      });
    return route.fulfill({ json: auditBulkDetail });
  });
  await page.goto("/app#Bulk Jobs");
  const open = page.getByRole("button", { name: "Open job" });
  await open.click();
  await expect(page.getByRole("alert")).toContainText("no longer available");
  await expect(
    page.getByRole("button", { name: "Retry loading this job" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Back to job history" }).click();
  await open.click();
  await expect(page.getByRole("alert")).toContainText(
    "could not load this bulk job",
  );
  await page.getByRole("button", { name: "Retry loading this job" }).click();
  await page.getByRole("button", { name: "Row 2 details" }).click();
  await expect(
    page.getByText("Marketplace rejected the submitted colour.", {
      exact: false,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "All jobs", exact: true }).click();
  await expect(open).toBeVisible();
  expect(reads).toBe(3);
});
