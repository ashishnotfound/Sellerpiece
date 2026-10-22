import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createFixture, FIXTURE_TODAY } from "../src/domain/fixtures";
const file = path.resolve(".testdata/e2e-workspace.json");
await mkdir(path.dirname(file), { recursive: true });
await writeFile(file, JSON.stringify(createFixture()));
// Every managed test-server run starts with isolated synthetic listing state.
await writeFile(
  file + ".listings.json",
  JSON.stringify({
    drafts: [],
    revisions: [],
    definitions: [],
    submissions: [],
  }),
);
await writeFile(
  file + ".listings.json.bulk.json",
  JSON.stringify({ jobs: [], files: {}, templates: [] }),
);
await writeFile(
  file + ".listings.json.mass.json",
  JSON.stringify({ jobs: [], files: {}, templates: [] }),
);
process.env.APP_MODE = "fixture";
process.env.PORT = "3002";
process.env.APP_URL = "http://127.0.0.1:5174";
process.env.FIXTURE_FILE = file;
// The synthetic fixture has a fixed reporting date. Inject only its automation
// clock; production clocks, calculations and freshness rules are unchanged.
const { createApp } = await import("../server/app");
const { FixtureStore } = await import("../server/store");
const { BulkRepository, BulkLocal } = await import("../server/bulk-repository");
const { startBulkWorker } = await import("../server/bulk-worker");
const store = new FixtureStore(file);
startBulkWorker(
  new BulkRepository(null, new BulkLocal(store.listingFile + ".bulk.json")),
  store.listingFile,
);
createApp(store, { automationNow: FIXTURE_TODAY + "T12:00:00.000Z" }).listen(
  3002,
  "127.0.0.1",
);
