import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { r3Application } from "../fixtures/r3-application";
import { processRecommendationChunk } from "../../server/recommendation-worker";
test("persisted job UI reconciles a lost submission response, displays completion and cancels after reload", async ({
  page,
}) => {
  const f = await r3Application(2, undefined, "UTC");
  for (const file of [
    "20261027074907_automation_r33_recommendation_jobs.sql",
    "20261027083913_automation_r33_retry_policy_guard.sql",
    "20261027085251_automation_r33_retained_job_receipts.sql",
  ])
    await f.db.exec(await readFile("supabase/migrations/" + file, "utf8"));
  let lost = false;
  try {
    await page.route("**/api/fixture/workspace*", async (route) =>
      route.fulfill({ json: await f.workspace() }),
    );
    await page.route("**/api/live/automation/v3/jobs**", async (route) => {
      const r = route.request(),
        parts = new URL(r.url()).pathname.split("/"),
        id = parts[6];
      const base = { p_tenant: f.tenant, p_actor: f.user };
      try {
        let result;
        if (parts[7] === "results")
          result = await f.rpc("recommendation_job_results", {
            ...base,
            p_id: id,
            p_checkpoint: 0,
          });
        else if (r.method() === "GET")
          result = await f.rpc("recommendation_job_status", {
            ...base,
            p_id: id ?? null,
          });
        else if (parts[7] === "cancel")
          result = await f.rpc("recommendation_job_cancel", {
            ...base,
            p_id: id,
          });
        else {
          const body = r.postDataJSON();
          result = await f.rpc("recommendation_job_submit", {
            ...base,
            p_key: body.key,
            p_products: body.productIds,
            p_semantics: body.semantics,
          });
          if (!lost) {
            lost = true;
            await route.abort("failed");
            return;
          }
        }
        await route.fulfill({ json: result });
      } catch (e) {
        await route.fulfill({
          status: 409,
          json: { error: (e as Error).message },
        });
      }
    });
    await page.goto("/#Repricer");
    await page.getByRole("button", { name: "Products", exact: true }).click();
    await page
      .getByRole("checkbox", { name: "Select AUDIT-0", exact: true })
      .check();
    await page
      .getByRole("button", { name: "Background jobs", exact: true })
      .click();
    const panel = page.getByRole("region", {
      name: "Background recommendation jobs",
    });
    await panel.getByRole("checkbox").check();
    await panel
      .getByRole("button", { name: "Queue recommendations", exact: true })
      .click();
    await expect(panel.getByRole("alert")).toBeVisible();
    await panel
      .getByRole("button", { name: "Queue recommendations", exact: true })
      .click();
    await expect(panel.getByText("queued", { exact: true })).toBeVisible();
    await expect(
      panel.getByRole("progressbar", { name: "Listings processed" }),
    ).toHaveAttribute("value", "0");
    expect(
      (
        await f.db.query<{ n: number }>(
          "select count(*)::int n from recommendation_jobs",
        )
      ).rows[0].n,
    ).toBe(1);
    await processRecommendationChunk(f.rpc, randomUUID());
    await panel
      .getByRole("button", { name: "Refresh jobs", exact: true })
      .click();
    await expect(panel.getByText("completed", { exact: true })).toBeVisible();
    await expect(
      panel.getByRole("progressbar", { name: "Listings processed" }),
    ).toHaveAttribute("value", "1");
    await panel
      .getByRole("button", { name: "View saved results", exact: true })
      .click();
    await expect(
      panel.getByRole("region", { name: "Saved job results" }),
    ).toContainText("audit-0");
    await page.reload();
    await page
      .getByRole("button", { name: "Background jobs", exact: true })
      .click();
    await expect(panel.getByText("completed", { exact: true })).toBeVisible();
    await f.rpc("recommendation_job_submit", {
      p_tenant: f.tenant,
      p_actor: f.user,
      p_key: randomUUID(),
      p_products: ["audit-1"],
      p_semantics: "independent_batches",
    });
    await panel
      .getByRole("button", { name: "Refresh jobs", exact: true })
      .click();
    await panel
      .getByRole("button", { name: "Cancel job", exact: true })
      .click();
    await expect(panel.getByText("cancelled", { exact: true })).toBeVisible();
  } finally {
    await f.db.close();
  }
});
