import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { r3Application } from "../fixtures/r3-application";
import { processRecommendationChunk } from "../../server/recommendation-worker";
import {
  reviewJobResults,
  regenerateJobResult,
} from "../../server/recommendation-review";
import { saveNormalizedAction } from "../../server/automation-v3-actions";
import { money } from "../../src/domain/finance";
test("job results show checkpoint staleness, explicitly regenerate and record an individual review without price execution", async ({
  page,
}) => {
  const f = await r3Application(30, undefined, "UTC");
  try {
    for (const file of [
      "20261027074907_automation_r33_recommendation_jobs.sql",
      "20261027083913_automation_r33_retry_policy_guard.sql",
      "20261027085251_automation_r33_retained_job_receipts.sql",
      "20261027135757_automation_r335_operations.sql",
    ])
      await f.db.exec(await readFile("supabase/migrations/" + file, "utf8"));
    await f.db.exec(
      "update automation_v3_control set config=jsonb_set(config,'{repricer,mode}','\"Manual approval\"');with fresh as (select tenant_id,entity_id,data,gen_random_uuid()::text id from automation_v3_records where kind='observations') insert into automation_v3_records(tenant_id,kind,id,entity_id,data) select tenant_id,'observations',id,entity_id,jsonb_set(jsonb_set(data,'{observedAt}',to_jsonb(clock_timestamp())),'{id}',to_jsonb(id)) from fresh;",
    );
    await f.rpc("recommendation_job_submit", {
      p_tenant: f.tenant,
      p_actor: f.user,
      p_key: randomUUID(),
      p_products: Array.from({ length: 30 }, (_, i) => "audit-" + i),
      p_semantics: "independent_batches",
    });
    await processRecommendationChunk(f.rpc, randomUUID());
    await processRecommendationChunk(f.rpc, randomUUID());
    await page.route("**/api/fixture/workspace*", async (route) =>
      route.fulfill({ json: await f.workspace() }),
    );
    await page.route("**/api/live/automation/v3/actions", async (route) => {
      try {
        await route.fulfill({
          json: await saveNormalizedAction(
            f.rpc,
            f.tenant,
            f.user,
            route.request().postDataJSON(),
          ),
        });
      } catch (error) {
        await route.fulfill({
          status: 409,
          json: { error: (error as Error).message },
        });
      }
    });
    await page.route("**/api/live/automation/v3/jobs**", async (route) => {
      const request = route.request(),
        url = new URL(request.url()),
        parts = url.pathname.split("/"),
        id = parts[6],
        checkpoint = Number(url.searchParams.get("checkpoint") ?? 0),
        scope = { p_tenant: f.tenant, p_actor: f.user };
      try {
        let result;
        if (id === "operations")
          result = {
            durable: await f.rpc("recommendation_job_operations", scope),
            processLocal: { requests: 1, failures: 0 },
          };
        else if (parts[7] === "review")
          result = await reviewJobResults(
            f.rpc,
            f.tenant,
            f.user,
            id,
            checkpoint,
          );
        else if (parts[7] === "regenerate") {
          const body = request.postDataJSON();
          result = await regenerateJobResult(
            f.rpc,
            f.tenant,
            f.user,
            id,
            body.checkpoint,
            body.proposalId,
            body.eventId,
          );
        } else if (parts[7] === "results")
          result = await f.rpc("recommendation_job_results", {
            ...scope,
            p_id: id,
            p_checkpoint: checkpoint,
          });
        else
          result = await f.rpc("recommendation_job_status", {
            ...scope,
            p_id: id ?? null,
          });
        await route.fulfill({ json: result });
      } catch (error) {
        await route.fulfill({
          status: 409,
          json: { error: (error as Error).message },
        });
      }
    });
    await page.goto("/#Repricer");
    await page
      .getByRole("button", { name: "Background jobs", exact: true })
      .click();
    const panel = page.getByRole("region", {
      name: "Background recommendation jobs",
    });
    await panel
      .getByRole("button", { name: "View saved results", exact: true })
      .click();
    await panel
      .getByRole("button", {
        name: "Check current recommendations",
        exact: true,
      })
      .click();
    const review = panel.getByRole("region", {
        name: "Current recommendation review",
      }),
      first = review.getByRole("listitem").first();
    await expect(first).toContainText("stale");
    const selectedProduct = (await first.innerText()).split(" · ")[0];
    expect(selectedProduct).toMatch(/^audit-\d+$/);
    await page.evaluate(() => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith("sellerpiece:job-regeneration:")) {
          Storage.prototype.setItem = original;
          throw new DOMException(
            "Synthetic storage unavailable",
            "QuotaExceededError",
          );
        }
        original.call(this, key, value);
      };
    });
    await first
      .getByRole("button", { name: "Regenerate this listing", exact: true })
      .click();
    await expect(panel).toContainText("Synthetic storage unavailable");
    await expect(
      first.getByRole("button", {
        name: "Regenerate this listing",
        exact: true,
      }),
    ).toBeEnabled();
    await first
      .getByRole("button", { name: "Regenerate this listing", exact: true })
      .click();
    await expect(first).toContainText(selectedProduct + " · current");
    const proposal = (
      await f.db.query<{
        data: import("../../src/domain/automation-types").Proposal;
      }>(
        "select data from automation_v3_records where kind='proposals' and entity_id=$1 order by (data->>'revision')::int desc limit 1",
        [selectedProduct],
      )
    ).rows[0].data;
    const currency = proposal.decision!.binding!.currency;
    await expect(first).toContainText(
      `Current proposal: ${money(Number(proposal.before), currency)} → ${money(Number(proposal.after), currency)} (${currency})`,
    );
    await expect(first).toContainText(proposal.reason);
    await first
      .getByRole("button", { name: "Record individual approval", exact: true })
      .click();
    await expect
      .poll(
        async () =>
          (
            await f.db.query<{ n: number }>(
              "select count(*)::int n from automation_v3_records where kind='approvals'",
            )
          ).rows[0].n,
      )
      .toBe(1);
    expect(
      (
        await f.db.query<{ n: number }>(
          "select count(*)::int n from automation_v3_records where kind='executions' and data->>'status'='Applied (simulation)' ",
        )
      ).rows[0].n,
    ).toBe(0);
    await panel
      .getByRole("button", { name: "Inspect queue operations", exact: true })
      .click();
    await expect(
      panel.getByRole("region", { name: "Queue operations" }),
    ).toContainText("Durable state");
  } finally {
    await f.db.close();
  }
});
