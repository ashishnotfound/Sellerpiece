/** Serial synthetic qualification. Run from the repo: node --import tsx benchmarks/engineering-scale.ts */
import { PGlite } from "@electric-sql/pglite";
import express, { type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import { performance } from "node:perf_hooks";
import { liveRouter } from "../server/live";
import {
  encodeRecordCursor,
  recordCursorColumns,
} from "../server/records-pagination";
import { createFixture } from "../src/domain/fixtures";
import { productAnalytics } from "../src/domain/finance";
import type { Workspace } from "../src/domain/types";

const sizes = (
  process.env.SELLERPIECE_SCALE_SIZES ?? "1000,10000,50000,100000,1000000"
)
  .split(",")
  .map(Number);
const financeMax = Number(process.env.SELLERPIECE_SCALE_FINANCE_MAX ?? 100_000);
const pageSize = 100;
const samples = 5;
const tenant = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const foreignTenant = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const actor = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const id = (n: number) => String(n).padStart(8, "0");

if (
  sizes.some(
    (size, index) =>
      !Number.isSafeInteger(size) ||
      size < 2 * pageSize ||
      size % pageSize !== 0 ||
      (index > 0 && size <= sizes[index - 1]),
  )
) {
  throw new Error(
    "SELLERPIECE_SCALE_SIZES must contain ascending multiples of 100 of at least 200",
  );
}

function sampledRssMiB() {
  return Number((process.memoryUsage().rss / 1024 ** 2).toFixed(1));
}

async function profile<T>(run: () => T | Promise<T>) {
  await run(); // Warm the code/query path before measuring.
  const durations: number[] = [];
  let rss = sampledRssMiB();
  let result: T | undefined;
  for (let i = 0; i < samples; i++) {
    const started = performance.now();
    result = await run();
    durations.push(performance.now() - started);
    rss = Math.max(rss, sampledRssMiB());
  }
  durations.sort((a, b) => a - b);
  return {
    result: result as T,
    medianMs: Number(durations[Math.floor(samples / 2)].toFixed(2)),
    maxMs: Number(durations[samples - 1].toFixed(2)),
    sampledRssMiB: rss,
  };
}

function withMeasurement<T extends object>(
  sample: Awaited<ReturnType<typeof profile<T>>>,
) {
  const { result, ...timing } = sample;
  return { ...timing, ...result };
}

function financialWorkspace(size: number): Workspace {
  const fixture = createFixture();
  const template = fixture.products[0];
  const catalogSize = Math.max(1, Math.floor(size / 10));
  const workspace: Workspace = {
    ...fixture,
    products: [],
    orders: [],
    events: [],
    expenses: [],
    costPeriods: [],
  };
  for (let i = 0; i < catalogSize; i++) {
    const productId = `sku-${id(i)}`;
    workspace.products.push({ ...template, id: productId, sku: productId });
  }
  for (let i = 0; i < size; i++) {
    const productId = workspace.products[i % catalogSize].id;
    const orderId = `order-${id(i)}:line`;
    workspace.orders.push({
      id: orderId,
      productId,
      date: "2026-11-15",
      marketplace: "IN",
      currency: "INR",
      units: 1,
      sales: 1_000,
      status: "Shipped",
      fulfillment: "FBA",
      payment: "Prepaid",
    });
    for (const [kind, amount] of [
      ["sale", 1_000],
      ["cogs", 400],
    ] as const) {
      const componentKey = `${orderId}:${kind}`;
      workspace.events.push({
        id: componentKey,
        tenantId: workspace.tenantId,
        marketplace: "IN",
        currency: "INR",
        date: "2026-11-15",
        kind,
        amount,
        productId,
        orderId,
        status: "actual",
        componentKey,
        source: "synthetic",
      });
    }
  }
  return workspace;
}

async function profileFinancial(size: number) {
  const workspace = financialWorkspace(size);
  const filter = {
    start: "2026-11-01",
    end: "2026-11-30",
    currency: "INR" as const,
    marketplace: "IN" as const,
    search: "",
  };
  return withMeasurement(
    await profile(() => {
      const result = productAnalytics(workspace, filter);
      if (result.length !== workspace.products.length) {
        throw new Error("Financial aggregation omitted a synthetic product");
      }
      return {
        products: result.length,
        financialEvents: workspace.events.length,
      };
    }),
  );
}

async function listen(app: express.Express) {
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

async function orderPage(db: PGlite, offset: number, limit: number) {
  return (
    await db.query<{ id: string; tenant_id: string }>(
      `
    SELECT tenant_id, id, marketplace, currency, order_date, data, updated_at
    FROM orders WHERE tenant_id = $1 ORDER BY id, marketplace
    LIMIT $2 OFFSET $3`,
      [tenant, limit, offset],
    )
  ).rows;
}

async function exactCount(db: PGlite) {
  return Number(
    (
      await db.query<{ count: string }>(
        "SELECT count(*) FROM orders WHERE tenant_id = $1",
        [tenant],
      )
    ).rows[0].count,
  );
}

async function cursorPage(db: PGlite, limit: number, filter?: string) {
  const columns =
    "tenant_id, id, marketplace, currency, order_date, data, updated_at";
  const scope = "FROM orders WHERE tenant_id = $1";
  if (!filter) {
    return (
      await db.query(
        `SELECT ${columns} ${scope} ORDER BY marketplace, id LIMIT $2`,
        [tenant, limit],
      )
    ).rows;
  }
  const match =
    /^\(marketplace\.gt\."IN",and\(marketplace\.eq\."IN",id\.gt\."(\d{8})"\)\)$/.exec(
      filter,
    );
  if (!match)
    throw new Error("Application sent an unexpected synthetic cursor filter");
  return (
    await db.query(
      `SELECT ${columns} ${scope}
    AND (marketplace > $2 OR (marketplace = $2 AND id > $3))
    ORDER BY marketplace, id LIMIT $4`,
      [tenant, "IN", match[1], limit],
    )
  ).rows;
}

function checkPage(rows: { id: string; tenant_id: string }[], first: number) {
  if (
    rows.length !== pageSize ||
    rows.some((row, i) => row.tenant_id !== tenant || row.id !== id(first + i))
  ) {
    throw new Error(`Wrong synthetic order page starting at ${first}`);
  }
}

async function startBenchmarkServers(db: PGlite) {
  const transport = express();
  transport.use((_req, res, next) => {
    res.set("Connection", "close");
    next();
  });
  transport.get("/auth/v1/user", (_req, res) => {
    res.json({
      id: actor,
      email: "benchmark@example.invalid",
      email_confirmed_at: "2026-11-01T00:00:00Z",
    });
  });
  transport.get("/rest/v1/account_profiles", (_req, res) => {
    res.json([{ approval: "approved", default_workspace: tenant }]);
  });
  transport.get("/rest/v1/memberships", (_req, res) => {
    res.json([{ tenant_id: tenant, role: "owner" }]);
  });
  transport.post("/rest/v1/rpc/:name", (_req, res) => {
    res.status(204).end();
  });
  transport.get("/rest/v1/orders", async (req, res) => {
    const cursor = req.query.order === "marketplace.asc,id.asc";
    if (
      req.query.tenant_id !== `eq.${tenant}` ||
      (!cursor && req.query.order !== "id.asc,marketplace.asc")
    ) {
      throw new Error(
        "Application omitted the expected tenant or ordering contract",
      );
    }
    const offset = Number(req.query.offset ?? 0);
    const limit = Number(req.query.limit ?? pageSize);
    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > (cursor ? pageSize + 1 : pageSize)
    ) {
      throw new Error("Application sent an invalid range");
    }
    if (cursor) {
      if (req.get("Prefer")?.includes("count=exact") || offset !== 0) {
        throw new Error("Cursor requested a count or an offset");
      }
      const filter =
        typeof req.query.or === "string" ? req.query.or : undefined;
      return res.json(await cursorPage(db, limit, filter));
    }
    const count = await exactCount(db);
    const rows = await orderPage(db, offset, limit);
    res
      .set("Content-Range", `${offset}-${offset + rows.length - 1}/${count}`)
      .json(rows);
  });
  const gateway = await listen(transport);

  process.env.APP_MODE = "live";
  process.env.SELLERPIECE_STAGING = "false";
  process.env.SUPABASE_URL = gateway.url;
  process.env.SUPABASE_PUBLISHABLE_KEY = "synthetic-publishable";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";
  const app = express();
  app.use((_req, res, next) => {
    res.set("Connection", "close");
    next();
  });
  app.use("/api/live", liveRouter);
  app.use(
    (
      error: Error & { status?: number },
      _req: Request,
      res: Response,
      _next: express.NextFunction,
    ) => {
      res.status(error.status ?? 500).json({ error: error.message });
    },
  );
  try {
    return { gateway, api: await listen(app) };
  } catch (error) {
    await gateway.close();
    throw error;
  }
}

async function httpPage(baseUrl: string, page: number, expectedTotal: number) {
  const response = await fetch(
    `${baseUrl}/api/live/records/orders?page=${page}&limit=${pageSize}`,
    {
      headers: { Authorization: "Bearer synthetic-session" },
    },
  );
  const body = await response.text();
  if (!response.ok)
    throw new Error(`Records HTTP returned ${response.status}: ${body}`);
  const result = JSON.parse(body);
  if (result.count !== expectedTotal)
    throw new Error("HTTP returned an incorrect scoped count");
  checkPage(result.rows, (page - 1) * pageSize + 1);
  return {
    status: response.status,
    rows: result.rows.length,
    bytes: Buffer.byteLength(body),
  };
}

async function httpCursorPage(
  baseUrl: string,
  after: number,
  expectedMore: boolean,
  frontend = false,
) {
  const scope = JSON.stringify([
    tenant,
    "orders",
    undefined,
    ...(frontend ? [undefined] : []),
    undefined,
    undefined,
  ]);
  const token =
    after === 0
      ? ""
      : encodeRecordCursor(scope, recordCursorColumns("orders"), {
          marketplace: "IN",
          id: id(after),
        });
  const response = await fetch(
    `${baseUrl}/api/live/${frontend ? "frontend/v1/" : ""}records/orders?cursor=${token}&limit=${pageSize}`,
    {
      headers: { Authorization: "Bearer synthetic-session" },
    },
  );
  const body = await response.text();
  if (!response.ok)
    throw new Error(`Cursor HTTP returned ${response.status}: ${body}`);
  const result = JSON.parse(body);
  const rows = frontend ? result.data : result.rows;
  if (
    "count" in result ||
    Boolean(frontend ? result.meta?.nextCursor : result.nextCursor) !==
      expectedMore
  ) {
    throw new Error("HTTP returned an incorrect cursor envelope");
  }
  if (frontend) {
    if (
      rows.length !== pageSize ||
      rows.some(
        (row: { id: string; tenant_id?: string }, index: number) =>
          row.id !== id(after + index + 1) || row.tenant_id !== undefined,
      )
    )
      throw new Error("Frontend returned an incorrect page");
  } else {
    checkPage(rows, after + 1);
  }
  return {
    status: response.status,
    rows: rows.length,
    bytes: Buffer.byteLength(body),
  };
}

async function httpBootstrap(baseUrl: string) {
  const response = await fetch(`${baseUrl}/api/live/frontend/v1/bootstrap`, {
    headers: { Authorization: "Bearer synthetic-session" },
  });
  const body = await response.text();
  if (!response.ok || JSON.parse(body).data.tenantId !== tenant)
    throw new Error("Frontend bootstrap did not return the expected tenant");
  return { status: response.status, bytes: Buffer.byteLength(body) };
}

const db = new PGlite();
try {
  await db.exec(`
    CREATE TABLE orders (
      tenant_id uuid NOT NULL, id text NOT NULL, marketplace text NOT NULL,
      currency text NOT NULL, order_date date NOT NULL, data jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (tenant_id, marketplace, id)
    );
    CREATE INDEX orders_by_period ON orders (tenant_id, order_date);
  `);
  const { gateway, api } = await startBenchmarkServers(db);
  try {
    console.log(
      JSON.stringify({
        samples,
        pageSize,
        financeMax,
        database: `PGlite (${(await db.query<{ version: string }>("SELECT version()")).rows[0].version})`,
        scope:
          "Synthetic standalone SQL and real localhost SellerPiece records route with a local Auth/PostgREST adapter. Serial timings, warmed, sampled whole-process RSS, no browser or managed-service claim.",
      }),
    );
    let previous = 0;
    for (const size of sizes) {
      const seeded = performance.now();
      await db.query(
        `
        INSERT INTO orders (tenant_id, id, marketplace, currency, order_date, data)
        SELECT $1, lpad(n::text, 8, '0'), 'IN', 'INR', '2026-11-15'::date,
               jsonb_build_object('id',lpad(n::text,8,'0'),'productId','sku-' || (n % 10000),
                 'date','2026-11-15','marketplace','IN','currency','INR','status','Shipped','units',1,'sales',1000)
        FROM generate_series($2::int, $3::int) n`,
        [tenant, previous + 1, size],
      );
      if (previous === 0) {
        await db.query(
          "INSERT INTO orders VALUES ($1, '99999999', 'IN', 'INR', '2026-11-15', '{}', now())",
          [foreignTenant],
        );
      }
      await db.exec("ANALYZE orders");
      const seedMs = Number((performance.now() - seeded).toFixed(2));
      const deepOffset = size - pageSize;
      const exact = withMeasurement(
        await profile(async () => ({ rows: await exactCount(db) })),
      );
      if (exact.rows !== size)
        throw new Error("SQL counted a wrong synthetic tenant");
      const sqlOffset = withMeasurement(
        await profile(async () => {
          checkPage(await orderPage(db, deepOffset, pageSize), deepOffset + 1);
          return { rows: pageSize };
        }),
      );
      const sqlCursor = withMeasurement(
        await profile(async () => {
          const { rows } = await db.query<{ id: string; tenant_id: string }>(
            `
          SELECT tenant_id, id, marketplace, currency, order_date, data, updated_at
          FROM orders WHERE tenant_id = $1 AND (marketplace, id) > ('IN', $2)
          ORDER BY marketplace, id LIMIT $3`,
            [tenant, id(deepOffset), pageSize],
          );
          checkPage(rows, deepOffset + 1);
          return { rows: pageSize };
        }),
      );
      const httpFirst = withMeasurement(
        await profile(() => httpPage(api.url, 1, size)),
      );
      const httpDeep = withMeasurement(
        await profile(() => httpPage(api.url, size / pageSize, size)),
      );
      const httpCursorFirst = withMeasurement(
        await profile(() => httpCursorPage(api.url, 0, true)),
      );
      const httpCursorDeep = withMeasurement(
        await profile(() => httpCursorPage(api.url, deepOffset, false)),
      );
      const frontendBootstrap = withMeasurement(
        await profile(() => httpBootstrap(api.url)),
      );
      const frontendOrdersDeep = withMeasurement(
        await profile(() => httpCursorPage(api.url, deepOffset, false, true)),
      );
      console.log(
        JSON.stringify({
          records: size,
          seedMs,
          exactCount: exact,
          sqlDeepOffset: sqlOffset,
          sqlDeepCursor: sqlCursor,
          httpFirst,
          httpDeep,
          httpCursorFirst,
          httpCursorDeep,
          frontendBootstrap,
          frontendOrdersDeep,
          sharedFinance:
            size <= financeMax ? await profileFinancial(size) : null,
        }),
      );
      previous = size;
    }
  } finally {
    await api.close();
    await gateway.close();
  }
} finally {
  await db.close();
}
