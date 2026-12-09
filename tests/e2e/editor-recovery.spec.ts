import { expect, test } from "@playwright/test";

for (const scenario of [
  {
    route: "Listing Manager",
    endpoint: /\/api\/listings\/\?/,
    loading: "Loading listing drafts…",
    retry: "Retry loading listings",
    empty: "Start with the facts you know",
  },
  {
    route: "Bulk Jobs",
    endpoint: /\/api\/bulk-listings\?/,
    loading: "Loading bulk jobs…",
    retry: "Retry loading bulk jobs",
    empty: "No imports yet. Start with your own product facts.",
  },
]) {
  test(`${scenario.route} distinguishes loading, failure and an empty result`, async ({
    page,
  }) => {
    let finish!: () => void;
    const held = new Promise<void>((resolve) => {
      finish = resolve;
    });
    let reads = 0;
    await page.route(scenario.endpoint, async (route) => {
      expect(route.request().method()).toBe("GET");
      if (++reads === 1) {
        await held;
        await route.fulfill({
          status: 503,
          json: { error: "Synthetic unavailable response" },
        });
      } else {
        await route.fulfill({ json: { items: [], total: 0 } });
      }
    });
    await page.goto("/#" + encodeURIComponent(scenario.route));
    try {
      await expect(
        page.getByRole("status").filter({ hasText: scenario.loading }),
      ).toBeVisible();
      await expect(page.getByText(scenario.empty, { exact: true })).toHaveCount(
        0,
      );
    } finally {
      finish();
    }
    await expect(
      page.getByRole("alert").getByRole("button", { name: scenario.retry }),
    ).toBeVisible();
    await expect(page.getByText(scenario.empty, { exact: true })).toHaveCount(
      0,
    );
    await page.getByRole("button", { name: scenario.retry }).click();
    await expect(page.getByText(scenario.empty, { exact: true })).toBeVisible();
    expect(reads).toBe(2);
  });
}

test("Local Bulk Builder retries workspace verification without granting access after a failed read", async ({
  page,
}) => {
  let reads = 0;
  await page.route("**/api/bulk-listings/local-context", (route) => {
    if (++reads === 1)
      return route.fulfill({
        status: 503,
        json: { error: "Synthetic unavailable response" },
      });
    return route.continue();
  });
  await page.goto("/#Local%20Bulk%20Builder");
  await expect(page.getByRole("alert")).toContainText(
    "could not verify access",
  );
  await expect(
    page.getByText("Verifying user and workspace", { exact: false }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Verify workspace again" }).click();
  await expect(
    page.getByRole("button", { name: "Verify workspace again" }),
  ).toHaveCount(0);
  await expect.poll(() => reads).toBeGreaterThanOrEqual(2);
  await expect(
    page.getByRole("region", {
      name: "Local bulk workspace",
      exact: false,
    }),
  ).toBeVisible();
});
