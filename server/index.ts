import "dotenv/config";
import express from "express";
import path from "node:path";
import { createApp } from "./app";
import { BulkRepository, BulkLocal } from "./bulk-repository";
import { FixtureStore } from "./store";
import { startBulkWorker } from "./bulk-worker";
const workerFile = new FixtureStore(process.env.FIXTURE_FILE).listingFile;
startBulkWorker(
  new BulkRepository(null, new BulkLocal(workerFile + ".bulk.json")),
  workerFile,
);
const app = createApp();
app.use(express.static(path.resolve("dist")));
app.get("/{*path}", (_req, res) =>
  res.sendFile(path.resolve("dist/index.html")),
);
const port = Number(process.env.PORT ?? 3001);
app.listen(port, process.env.HOST ?? "127.0.0.1", () =>
  console.log(
    JSON.stringify({
      event: "server_started",
      port,
      mode: process.env.APP_MODE ?? "fixture",
    }),
  ),
);
