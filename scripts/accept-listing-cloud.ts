/** Controlled, additive acceptance. Retains all test users/data; sends no mail or Amazon/AI calls. */
import "dotenv/config";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import express, { type Response } from "express";
import sharp from "sharp";
import { chromium, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { createApp } from "../server/app";
import { serviceClient } from "../server/supabase";
import { parseSession, writeSession } from "../server/sessions";
import { emptyListing, createBatch, addRows } from "../src/domain/mass-editor";
import type { ListingData } from "../src/domain/listing-types";
import { canonical, type MassRow } from "../src/domain/mass-contract";

assert(
  process.argv.includes("--run"),
  "Explicit --run required: creates retained isolated test accounts and drafts",
);
const project = "owrztiubkhgfnsyiczzi";
assert.equal(process.env.SUPABASE_URL, `https://${project}.supabase.co`);
assert.notEqual(
  process.env.AMAZON_AUTHORIZATION_VERIFIED,
  "true",
  "Acceptance requires Amazon authorization gate closed",
);
process.env.APP_MODE = "live";
const run = randomUUID(),
  admin = serviceClient(),
  checks: string[] = [];
const retained: { user: string; tenant?: string }[] = [];
const previous = process.argv.includes("--reuse")
  ? (JSON.parse(
      await readFile("reports/listing-phase3c-cloud.json", "utf8"),
    ) as { project: string; retained: { user: string; tenant: string }[] })
  : undefined;
if (previous) assert.equal(previous.project, project);
const app = createApp();
app.use(express.static(path.resolve("dist")));
app.get("/{*path}", (_req, res) =>
  res.sendFile(path.resolve("dist/index.html")),
);
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((r) => server.once("listening", r));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
process.env.APP_URL = base;
const cookies: string[] = [];
async function request(
  p: string,
  body?: unknown,
  cookie?: string,
  method = body === undefined ? "GET" : "POST",
  tenant?: string,
) {
  return fetch(base + p, {
    method,
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(tenant ? { "X-Tenant-ID": tenant } : {}),
      "Content-Type":
        body instanceof Uint8Array
          ? "application/octet-stream"
          : "application/json",
    },
    ...(body === undefined
      ? {}
      : {
          body:
            body instanceof Uint8Array
              ? new Uint8Array(body)
              : JSON.stringify(body),
        }),
  });
}
async function json(
  p: string,
  body?: unknown,
  cookie?: string,
  method?: string,
) {
  const response = await request(p, body, cookie, method);
  assert(response.ok, `${method ?? "request"} ${p}: HTTP ${response.status}`);
  return response.json();
}
async function signup() {
  const prior = previous?.retained[retained.length];
  const existing = prior
    ? await admin.auth.admin.getUserById(prior.user)
    : undefined;
  if (existing) {
    assert(
      !existing.error &&
        existing.data.user.email?.startsWith("sellerpiece-3c-"),
    );
    assert.equal(
      existing.data.user.user_metadata.full_name,
      "Phase 3C isolated acceptance",
    );
  }
  const generated = await admin.auth.admin.generateLink(
    existing
      ? { type: "magiclink", email: existing.data.user.email! }
      : {
          type: "signup",
          email: `sellerpiece-3c-${randomUUID()}@example.com`,
          password: randomBytes(32).toString("base64url"),
          options: { data: { full_name: "Phase 3C isolated acceptance" } },
        },
  );
  assert(!generated.error, "Controlled Auth link generation failed");
  const record = {
    user: generated.data.user.id,
    tenant: undefined as string | undefined,
  };
  retained.push(record);
  const confirmation = await request("/api/auth/confirm", {
    tokenHash: generated.data.properties.hashed_token,
    type: existing ? "magiclink" : "email",
  });
  assert.equal(confirmation.status, 200);
  const cookie = confirmation.headers.get("set-cookie")?.split(";")[0];
  assert(cookie);
  cookies.push(cookie);
  const session = await json("/api/account/session", undefined, cookie);
  assert.equal(session.approval, "approved");
  record.tenant = session.default_workspace;
  assert(record.tenant);
  if (prior) assert.equal(record.tenant, prior.tenant);
  return { ...record, cookie };
}
let failure: string | null = null,
  elapsedMs = 0,
  cloudUiMs = 0,
  imageBytes = 0;
try {
  const a = await signup(),
    b = await signup();
  assert.notEqual(a.tenant, b.tenant);
  checks.push(
    "Two actual Auth OTP confirmations and independent approved workspaces; no email delivery claimed",
  );
  assert.equal(
    (await request("/api/listings", undefined, a.cookie, "GET", b.tenant))
      .status,
    403,
  );
  assert.equal(
    (await request("/api/listings", undefined, undefined)).status,
    401,
  );
  assert.equal(
    (await request("/api/listings", undefined, "ledgerboard_session=invalid"))
      .status,
    401,
  );
  checks.push(
    "Anonymous, malformed session and forged workspace selection rejected",
  );
  // Never place synthetic requirements into an existing seller workspace.
  const definitionId = randomUUID();
  const definition = await admin.from("listing_definitions").insert({
    id: definitionId,
    tenant_id: a.tenant,
    seller_id: "PHASE3C_ISOLATED_TEST_ONLY",
    marketplace: "IN",
    product_type: "PHASE3C_TEST",
    requirements: "LISTING",
    fetched_at: new Date().toISOString(),
    version: "synthetic-acceptance-v1",
    checksum: "synthetic-not-amazon-data",
    schema_data: {
      type: "object",
      required: ["item_name", "size"],
      properties: {
        item_name: {
          type: "array",
          minItems: 1,
          items: {
            type: "object",
            required: ["value"],
            properties: { value: { type: "string", minLength: 1 } },
          },
        },
        size: { type: "string", minLength: 1 },
      },
    },
    groups: {},
  });
  assert(!definition.error, "Isolated synthetic definition setup failed");
  const images: { bytes: Buffer; hash: string }[] = [];
  for (let i = 0; i < 4; i++) {
    const width = 900 + i * 270,
      height = 700 + i * 190;
    const pixels = Buffer.alloc(width * height * 3);
    // Deterministic textured fixtures, distinct content and dimensions, not product photographs.
    for (let n = 0; n < pixels.length; n++)
      pixels[n] = ((n * 31 + (n >> 5) * 17 + i * 67) ^ (n >> 9)) & 255;
    const encoder = sharp(pixels, { raw: { width, height, channels: 3 } });
    const bytes = await (
      i % 2 ? encoder.jpeg({ quality: 87 }) : encoder.png()
    ).toBuffer();
    images.push({
      bytes,
      hash: createHash("sha256").update(bytes).digest("hex"),
    });
    imageBytes += bytes.length;
  }
  const data = {
    ...emptyListing("IN"),
    name: "Phase 3C single acceptance",
    sku: run + "-single",
    productType: "PHASE3C_TEST",
    attributes: {
      item_name: [{ value: "Manual acceptance title" }],
      size: "A4",
    },
  };
  const single = await json(
    "/api/listings",
    { data, revision: 0, definitionId },
    a.cookie,
  );
  const edited = await json(
    "/api/listings/" + single.id,
    {
      data: { ...data, notes: "Persisted revision" },
      revision: single.revision,
      definitionId,
    },
    a.cookie,
    "PATCH",
  );
  const history = await json("/api/listings/" + single.id, undefined, a.cookie);
  assert.equal(history.draft.revision, edited.revision);
  assert.equal(history.revisions.length, 2);
  assert.equal(history.draft.data.notes, "Persisted revision");
  assert.equal(
    (await request("/api/listings/" + single.id, undefined, b.cookie)).status,
    404,
  );
  checks.push(
    "Single create/edit and two actual persisted immutable revisions; cross-tenant lookup denied",
  );
  await json(
    "/api/account/onboarding",
    {
      businessName: "Phase 3C isolated acceptance",
      currency: "INR",
      country: "IN",
      timezone: "Asia/Calcutta",
    },
    a.cookie,
  );
  const rows: MassRow[] = Array.from({ length: 50 }, (_, i) => ({
    row: i + 1,
    definitionId,
    data: {
      ...data,
      name: "Controlled bulk product " + i,
      sku: run + "-batch-" + i,
      attributes: { ...data.attributes, size: i % 2 ? "A3" : "A4" },
    },
    localImages: [images[i % images.length].hash],
  }));
  const id = randomUUID(),
    prefix = "/api/bulk-listings/mass/" + id;
  const started = performance.now();
  await json(
    "/api/bulk-listings/mass",
    {
      requestId: id,
      marketplace: "IN",
      total: rows.length,
      manifest: createHash("sha256").update(canonical(rows)).digest("hex"),
      confirm: "MASS SUBMIT DRAFTS",
    },
    a.cookie,
  );
  for (let offset = 0; offset < rows.length; offset += 20)
    await json(
      prefix + "/rows",
      { offset, rows: rows.slice(offset, offset + 20) },
      a.cookie,
      "PUT",
    );
  for (const image of images)
    assert.equal(
      (
        await request(
          prefix + "/images/" + image.hash,
          new Uint8Array(image.bytes),
          a.cookie,
          "PUT",
        )
      ).status,
      200,
    );
  const failedUpload = await request(
    prefix + "/images/" + images[0].hash,
    new Uint8Array([1, 2, 3]),
    a.cookie,
    "PUT",
  );
  assert.equal(failedUpload.status, 400);
  await json(
    prefix + "/seal",
    { confirm: "VALIDATE AND SAVE DRAFTS" },
    a.cookie,
  );
  const first = await json(prefix + "/process", {}, a.cookie);
  assert.equal(Object.keys(first.mass.accepted).length, 20);
  // Destroy the browser context after a real authenticated refresh, then resume through a new context.
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const [name, ...value] = a.cookie.split("=");
    await context.addCookies([
      {
        name,
        value: value.join("="),
        url: base,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    const page = await context.newPage();
    await page.goto(base + "/app#Listings");
    await page.reload();
    assert.equal((await page.request.get(base + prefix)).status(), 200);
    await context.close();
    const recovered = await browser.newContext();
    await recovered.addCookies([
      {
        name,
        value: value.join("="),
        url: base,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    const next = await recovered.newPage();
    await next.goto(base + "/app");
    await expect(
      next.getByRole("heading", { name: "Dashboard", exact: true }),
    ).toBeVisible();
    let job = await (await next.request.get(base + prefix)).json();
    while (job.mass.cursor < rows.length) {
      const response = await next.request.post(base + prefix + "/process", {
        data: {},
      });
      assert.equal(response.status(), 200);
      job = await response.json();
    }
    assert.equal(job.status, "completed");
    assert.equal(Object.keys(job.mass.accepted).length, 50);
    elapsedMs = Math.round(performance.now() - started);
    const local = createBatch("IN");
    local.filename = "Cloud UI acceptance " + run;
    local.creation!.shared = { ...data, sku: "", name: "" };
    local.creation!.definitionId = definitionId;
    addRows(local, 50);
    local.rows.forEach((row, index) => {
      row.data = {
        ...structuredClone(rows[index].data),
        sku: run + "-ui-" + index,
      };
      row.localImages = [...rows[index].localImages];
    });
    await next.goto(base + "/app#Local Bulk Builder");
    await next
      .getByRole("button", { name: "Create product batch", exact: true })
      .click();
    await next
      .getByLabel("Import batch recovery", { exact: true })
      .setInputFiles({
        name: "controlled-cloud-batch.json",
        mimeType: "application/json",
        buffer: Buffer.from(
          JSON.stringify({
            format: "sellerpiece-local-batch",
            version: 1,
            job: local,
            assets: Object.fromEntries(
              images.map((image, index) => [
                image.hash,
                {
                  type: index % 2 ? "image/jpeg" : "image/png",
                  base64: image.bytes.toString("base64"),
                },
              ]),
            ),
          }),
        ),
      });
    await expect(next.getByText(/Recovered a new local copy/)).toBeVisible({
      timeout: 30000,
    });
    await next
      .getByRole("button", { name: "Confirm shared information", exact: true })
      .click();
    await expect(next.getByText(/^Saved locally —/)).toBeVisible();
    let processingRequests = 0;
    await next.route("**/api/bulk-listings/mass/*/process", async (route) => {
      if (++processingRequests === 2) await route.abort("failed");
      else await route.continue();
    });
    const uiStart = performance.now();
    await next
      .getByRole("button", { name: "Review Mass Submit", exact: true })
      .click();
    const initialized = next.waitForResponse(
      (response) =>
        response.url().endsWith("/api/bulk-listings/mass") &&
        response.request().method() === "POST",
    );
    await next
      .getByRole("button", { name: "Confirm Mass Submit", exact: true })
      .click();
    const uiJob = await (await initialized).json();
    await expect(next.getByRole("alert")).toContainText(/fetch|Failed/i, {
      timeout: 60000,
    });
    const interrupted = await (
      await next.request.get(base + "/api/bulk-listings/mass/" + uiJob.id)
    ).json();
    assert.equal(Object.keys(interrupted.mass.accepted).length, 20);
    await next.reload();
    await next
      .getByRole("listitem")
      .filter({ hasText: local.filename })
      .getByRole("button", { name: "Restore local draft", exact: true })
      .click();
    await next
      .getByRole("button", {
        name: "Resume acknowledged submission",
        exact: true,
      })
      .click();
    await expect(
      next.getByText("Server status: completed", { exact: true }),
    ).toBeVisible({ timeout: 60000 });
    await next
      .getByRole("button", {
        name: "Resume acknowledged submission",
        exact: true,
      })
      .click();
    await expect(
      next.getByText("Server status: completed", { exact: true }),
    ).toBeVisible();
    cloudUiMs = Math.round(performance.now() - uiStart);
    const uiSaved = await admin
      .from("listing_drafts")
      .select("id,data")
      .eq("tenant_id", a.tenant!)
      .like("sku", run + "-ui-%");
    assert(!uiSaved.error);
    assert.equal(uiSaved.data.length, 50);
    for (const row of local.rows) {
      const saved: { id: string; data: ListingData } | undefined =
        uiSaved.data.find((draft) => draft.data.sku === row.data.sku);
      assert(saved);
      assert.deepEqual(saved.data.attributes, row.data.attributes);
      assert.deepEqual(saved.data.imageAssets, row.localImages);
    }
    const uiRows = await admin
      .from("listing_mass_rows")
      .select("draft_id")
      .eq("tenant_id", a.tenant!)
      .eq("job_id", uiJob.id);
    assert(!uiRows.error);
    assert.equal(uiRows.data.length, 50);
    checks.push(
      "Built live bulk editor imports local images, confirms shared info and Mass Submit, interrupts after 20 actual accepts, refreshes/restores/resumes/replays to exactly 50 independently verified drafts and checkpoints",
    );
    await recovered.close();
  } finally {
    await browser.close();
  }
  await json(prefix + "/process", {}, a.cookie);
  const persisted = await admin
    .from("listing_drafts")
    .select("id,data")
    .eq("tenant_id", a.tenant!)
    .like("sku", run + "-batch-%");
  assert(!persisted.error, "Persisted batch query failed");
  assert.equal(persisted.data.length, 50);
  for (const row of rows) {
    const draft: { id: string; data: ListingData } | undefined =
      persisted.data.find((d) => d.data.sku === row.data.sku);
    assert(draft);
    assert.deepEqual(draft.data.imageAssets, row.localImages);
    assert.deepEqual(draft.data.attributes, row.data.attributes);
  }
  const accepted = await admin
    .from("listing_mass_rows")
    .select("draft_id")
    .eq("tenant_id", a.tenant!)
    .eq("job_id", id);
  assert(!accepted.error);
  assert.equal(accepted.data.length, 50);
  checks.push(
    "Exactly 50 persisted drafts and acceptance checkpoints after process interruption, browser refresh/new context, resume and replay; all image references and overrides verified",
  );
  for (const image of images) {
    const own = await request(
      "/api/listings/media/" + image.hash,
      undefined,
      a.cookie,
    );
    assert.equal(own.status, 200);
    assert.deepEqual(Buffer.from(await own.arrayBuffer()), image.bytes);
    assert.equal(
      (await request("/api/listings/media/" + image.hash, undefined, b.cookie))
        .status,
      404,
    );
  }
  const outsider = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } },
  );
  const denied = await outsider.storage
    .from("sellerpiece-listing-media")
    .download(a.tenant + "/" + images[0].hash);
  assert(denied.error);
  checks.push(
    "Real PNG/JPEG private Storage bytes round-trip; cross-tenant API and anonymous Storage denied",
  );
  const duplicate = await request(
    "/api/listings",
    { data: rows[0].data, revision: 0, definitionId },
    a.cookie,
  );
  assert.equal(duplicate.status, 409);
  checks.push("Duplicate active SKU rejected without overwriting saved draft");
  const tokens = parseSession(b.cookie, process.env.TOKEN_ENCRYPTION_KEY!);
  assert(tokens);
  const scoped = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_PUBLISHABLE_KEY!,
    {
      global: { headers: { Authorization: `Bearer ${tokens.access_token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
  for (const table of [
    "listing_drafts",
    "listing_media",
    "listing_mass_rows",
    "listing_definitions",
  ]) {
    const leaked = await scoped
      .from(table)
      .select("*")
      .eq("tenant_id", a.tenant!);
    assert(!leaked.error);
    assert.equal(leaked.data.length, 0);
  }
  const forbidden = await scoped
    .from("listing_drafts")
    .update({ data })
    .eq("id", single.id)
    .select("id");
  assert.equal(forbidden.data?.length ?? 0, 0);
  const unchanged = await admin
    .from("listing_drafts")
    .select("data,revision")
    .eq("tenant_id", a.tenant!)
    .eq("id", single.id)
    .single();
  assert(!unchanged.error);
  assert.deepEqual(unchanged.data.data, edited.data);
  assert.equal(unchanged.data.revision, edited.revision);
  checks.push(
    "Direct authenticated PostgREST RLS denies foreign drafts, definitions, media, acceptance rows and browser updates",
  );
  let expiredCookie = "";
  writeSession(
    {
      cookie: (name: string, value: string) => {
        expiredCookie = name + "=" + encodeURIComponent(value);
      },
    } as unknown as Response,
    { ...tokens, expires_at: 1 },
  );
  const refresh = await request(
    "/api/account/session",
    undefined,
    expiredCookie,
  );
  assert.equal(refresh.status, 200);
  const rotated = refresh.headers.get("set-cookie")?.split(";")[0];
  assert(rotated);
  cookies.push(rotated);
  assert.equal(
    (await request("/api/listings", undefined, rotated)).status,
    200,
  );
  checks.push(
    "Expired sealed access-session timestamp refreshes against actual Auth and rotated cookie retains workspace access",
  );
  async function intake(selectedRows: MassRow[]) {
    const requestId = randomUUID(),
      route = "/api/bulk-listings/mass/" + requestId;
    await json(
      "/api/bulk-listings/mass",
      {
        requestId,
        total: selectedRows.length,
        marketplace: "IN",
        manifest: createHash("sha256")
          .update(canonical(selectedRows))
          .digest("hex"),
        confirm: "MASS SUBMIT DRAFTS",
      },
      a.cookie,
    );
    await json(
      route + "/rows",
      { offset: 0, rows: selectedRows },
      a.cookie,
      "PUT",
    );
    await json(
      route + "/seal",
      { confirm: "VALIDATE AND SAVE DRAFTS" },
      a.cookie,
    );
    return json(route + "/process", {}, a.cookie);
  }
  const partialRows = structuredClone(rows.slice(0, 3));
  partialRows.forEach((row, index) => {
    row.row = index + 1;
    row.data.sku = run + "-partial-" + index;
  });
  partialRows[1].data.attributes.size = "";
  partialRows[2].data.sku = rows[0].data.sku;
  const partial = await intake(partialRows);
  assert.equal(partial.status, "partially_completed");
  assert.equal(Object.keys(partial.mass.accepted).length, 1);
  assert(partial.rows[1].issues.length > 0);
  assert(partial.rows[2].issues.length > 0);
  const corrected = structuredClone([partialRows[1]]);
  corrected[0].data.attributes.size = "A2";
  const correction = await intake(corrected);
  assert.equal(correction.status, "completed");
  const correctCount = await admin
    .from("listing_drafts")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", a.tenant!)
    .like("sku", run + "-partial-%");
  assert(!correctCount.error);
  assert.equal(correctCount.count, 2);
  checks.push(
    "Actual partial intake accepts one row, rejects invalid category and duplicate SKU, then accepts a corrected row without repeating successes",
  );
} catch (error) {
  failure = error instanceof Error ? error.message : "Acceptance failed";
  console.error(failure);
  process.exitCode = 1;
} finally {
  for (const cookie of cookies)
    await request("/api/auth/logout", {}, cookie).catch(() => {});
  await new Promise<void>((r) => server.close(() => r()));
  await mkdir("reports", { recursive: true });
  await writeFile(
    "reports/listing-phase3c-cloud.json",
    JSON.stringify(
      {
        project,
        run,
        at: new Date().toISOString(),
        checks,
        failure,
        elapsedMs,
        cloudUiMs,
        imageBytes,
        uniqueImages: 4,
        retained,
        testUsersDeleted: false,
        syntheticDefinitions: true,
        emailDeliveryTested: false,
        amazonCalls: 0,
        aiCalls: 0,
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({ passed: checks.length, failure, elapsedMs, imageBytes }),
  );
}
