/** Dev B only. Managed Auth creates users through the real global signup trigger. */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const project = "cmveqcqjfhwlpcgwqhks",
  url = `https://${project}.supabase.co`;
const keys = JSON.parse(
  await readFile(".testdata/r34-secrets/dev-b-keys.json", "utf8"),
) as { name: string; api_key: string }[];
const serviceKey = keys.find((k) => k.name === "service_role")!.api_key;
const publicKey = keys.find((k) => k.name === "anon")!.api_key;
const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const users: { id: string; tenant: string; email: string; password: string }[] =
  [];
const checks: string[] = [];
const ok = <R extends { error: { message: string } | null }>(
  r: R,
): R extends { data: infer D } ? NonNullable<D> : undefined => {
  if (r.error) throw Error(r.error.message);
  if ("data" in r && r.data === null)
    throw Error("Missing managed response data");
  return ("data" in r ? r.data : undefined) as R extends { data: infer D }
    ? NonNullable<D>
    : undefined;
};
async function sql(query: string) {
  await writeFile(".testdata/r34-secrets/managed-query.sql", query);
  return JSON.parse(
    execFileSync(
      "cmd.exe",
      [
        "/d",
        "/s",
        "/c",
        `npx supabase db query --linked --project-ref ${project} --file .testdata/r34-secrets/managed-query.sql --output json --agent no`,
      ],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      },
    ),
  );
}
try {
  const foreign = await service.auth.admin.createUser({
    email: "r34-foreign@example.invalid",
    password: randomBytes(24).toString("hex"),
    email_confirm: true,
  });
  assert.ok(foreign.error);
  checks.push(
    "Global Auth trigger rejects foreign signup, even through admin API",
  );
  for (const email of ["r34-a@example.invalid", "r34-b@example.invalid"]) {
    const password = randomBytes(24).toString("hex");
    const created = ok(
      await service.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      }),
    );
    assert.ok(created.user);
    const id = created.user.id;
    const profile = ok(
      await service
        .from("account_profiles")
        .select("default_workspace")
        .eq("user_id", id)
        .single(),
    );
    assert.ok(profile.default_workspace);
    users.push({ id, tenant: profile.default_workspace, email, password });
    await writeFile(
      ".testdata/r34-secrets/managed-identities.json",
      JSON.stringify(users),
    );
    const receipt = ok(
      await service.rpc("ensure_seller_account", {
        p_user: id,
        p_name: "Repeated",
      }),
    );
    assert.equal(receipt, profile.default_workspace);
  }
  checks.push(
    "Two real managed Auth users provision independently via trigger; service fallback is idempotent without Auth grants",
  );
  const clients: SupabaseClient[] = [];
  for (const user of users) {
    const c = createClient(url, publicKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    ok(
      await c.auth.signInWithPassword({
        email: user.email,
        password: user.password,
      }),
    );
    const own = ok(await c.from("account_profiles").select("user_id"));
    assert.deepEqual(
      own.map((p) => p.user_id),
      [user.id],
    );
    ok(
      await c.from("products").insert({
        tenant_id: user.tenant,
        id: "r34-synthetic",
        marketplace: "IN",
        currency: "INR",
        data: {
          name: user.email.startsWith("r34-a") ? "Synthetic A" : "Synthetic B",
        },
      }),
    );
    clients.push(c);
  }
  for (let i = 0; i < clients.length; i++) {
    const own = ok(await clients[i].from("products").select("tenant_id,id"));
    assert.equal(own.length, 1);
    assert.equal(own[0].tenant_id, users[i].tenant);
    assert.ok(
      (
        await clients[i].from("products").insert({
          tenant_id: users[1 - i].tenant,
          id: "foreign",
          marketplace: "IN",
          currency: "INR",
          data: {},
        })
      ).error,
    );
  }
  checks.push(
    "Populated independent tenants: direct REST reads isolated and foreign writes denied",
  );
  const first = clients[0];
  await sql(
    "delete from private.staging_allowed_emails where email='r34-a@example.invalid';",
  );
  assert.equal(ok(await first.from("products").select("id")).length, 0);
  await sql(
    "insert into private.staging_allowed_emails(email) values('r34-a@example.invalid');",
  );
  assert.equal(ok(await first.from("products").select("id")).length, 1);
  ok(
    await service.auth.admin.updateUserById(users[0].id, {
      email: "r34-revoked@example.invalid",
    }),
  );
  assert.equal(ok(await first.from("products").select("id")).length, 0);
  ok(
    await service.auth.admin.updateUserById(users[0].id, {
      email: users[0].email,
    }),
  );
  checks.push(
    "Already-issued JWT loses direct REST access immediately after allowlist removal and Auth email change",
  );
  const session = ok(await first.auth.getSession()).session!;
  ok(await first.auth.refreshSession());
  checks.push("Real refresh token rotation");
  const current = ok(await first.auth.getSession()).session!;
  ok(await first.auth.signOut());
  const stale = await fetch(url + "/rest/v1/products?select=id", {
    headers: {
      apikey: publicKey,
      Authorization: "Bearer " + current.access_token,
    },
  });
  assert.equal(stale.status, 200);
  assert.deepEqual(await stale.json(), []);
  assert.notEqual(session.access_token, current.access_token);
  checks.push("Logout invalidates RLS access for still-unexpired access token");
  await clients[1].auth.signOut();
  await writeFile(
    "reports/r34-managed.json",
    JSON.stringify(
      {
        at: new Date().toISOString(),
        project,
        passed: true,
        checks,
        scope:
          "Actual managed Auth/PostgREST; admin-created synthetic accounts exercise real provisioning trigger. Does not prove public signup email delivery or hosted Vercel.",
      },
      null,
      2,
    ) + "\n",
  );
  console.log("R34 managed qualification passed: " + checks.length + " groups");
} catch (error) {
  await writeFile(
    "reports/r34-managed-failed.json",
    JSON.stringify(
      {
        at: new Date().toISOString(),
        project,
        checks,
        error: error instanceof Error ? error.message : "failure",
      },
      null,
      2,
    ) + "\n",
  );
  throw error;
}
