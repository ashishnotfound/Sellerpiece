/** Synthetic qualification helpers. Caller supplies an explicitly isolated SQL connection. */
import { repricerAuditFixture } from "../../tests/fixtures/repricer-audit";
import { sqlJson, sqlString } from "./native-database";
import type { Rpc } from "../../server/automation-v3-repository";
export function rpcSql(name: string, args: Record<string, unknown>) {
  if (
    !/^(private\.)?(recommendation_job_[a-z_]+|automation_v3_[a-z_]+)$/.test(
      name,
    )
  )
    throw Error("Unexpected qualification RPC");
  return (
    "select to_jsonb(" +
    name +
    "(" +
    Object.entries(args)
      .map(([key, value]) => {
        if (!/^p_[a-z_]+$/.test(key)) throw Error("Invalid parameter");
        return (
          key +
          "=>" +
          (value === null
            ? "null"
            : key === "p_products"
              ? "array[" +
                (value as string[]).map(sqlString).join(",") +
                "]::text[]"
              : typeof value === "object"
                ? sqlJson(value)
                : sqlString(String(value)))
        );
      })
      .join(",") +
    "));"
  );
}
export function qualificationRpc(
  sql: (q: string) => Promise<string>,
  role: string,
): Rpc {
  if (!["service_role", "sellerpiece_recommendation_worker"].includes(role))
    throw Error("Unexpected test role");
  return async <T>(name: string, args: Record<string, unknown>) => {
    const value = await sql(
      "begin;set local role " + role + ";" + rpcSql(name, args) + "commit;",
    );
    return (value === "" ? null : JSON.parse(value)) as T;
  };
}
export async function seedR33(
  sql: (query: string) => Promise<string>,
  tenant: string,
  actor: string,
  count: number,
) {
  const { w, s } = repricerAuditFixture(count);
  s.revision = 1;
  const now = JSON.parse(
    await sql("select to_jsonb(clock_timestamp());"),
  ) as string;
  await sql(
    `insert into auth.users(id) values(${sqlString(actor)});update account_profiles set approval='approved' where user_id=${sqlString(actor)};insert into tenants(id,name) values(${sqlString(tenant)},'R33 isolated synthetic');insert into memberships values(${sqlString(tenant)},${sqlString(actor)},'owner');insert into private.credentials(tenant_id,provider,encrypted_token,seller_id,marketplace,region,updated_at) values(${sqlString(tenant)},'sp','synthetic-unusable',${sqlString("r33-" + tenant)},'IN','IN','2026-10-13T10:00:00Z');`,
  );
  const revision = JSON.parse(
    await sql(
      `select to_jsonb(updated_at) from private.credentials where tenant_id=${sqlString(tenant)};`,
    ),
  ) as string;
  for (const m of s.models) {
    m.source = "Seller estimate";
    m.financial!.source = "Seller reviewed";
    Object.assign(m.financial!.identity, {
      tenantId: tenant,
      sellerId: "r33-" + tenant,
      accountRevision: revision,
    });
  }
  for (const o of s.observations) {
    o.source = "Amazon";
    o.quality!.confidence = "Provider";
    o.observedAt = now;
    Object.assign(o.binding!, {
      tenantId: tenant,
      sellerId: "r33-" + tenant,
      accountRevision: revision,
    });
  }
  for (let i = 0; i < w.products.length; i += 100)
    await sql(
      `insert into products(tenant_id,id,marketplace,currency,data) values ${w.products
        .slice(i, i + 100)
        .map(
          (p) =>
            `(${sqlString(tenant)},${sqlString(p.id)},'IN','INR',${sqlJson(p)})`,
        )
        .join(",")};`,
    );
  await sql(
    `select save_automation_state(${sqlString(tenant)},0,${sqlJson(s)},${sqlString(actor)});select activate_automation_v3(${sqlString(tenant)},${sqlString(actor)},1,(select encode(sha256(convert_to(data::text,'UTF8')),'hex') from automation_state where tenant_id=${sqlString(tenant)}));`,
  );
  return { tenant, actor, count };
}
