import type { r3Application } from "./r3-application";
type Fixture = Awaited<ReturnType<typeof r3Application>>;
/** Local protocol double. Actual migrated SQL/RLS; no managed Auth/PostgREST. */
export function postgresClient(
  f: Fixture,
  actor: string | undefined,
  sessions: Map<string, string>,
  count: (kind: "query" | "rpc") => void,
  legacy = false,
) {
  const builder = (
    source: string,
    args: unknown[] = [],
    kind: "query" | "rpc" = "query",
  ) => {
    const filters: { key: string; value: unknown; operator: string }[] = [];
    let columns = "*",
      single = false,
      first = 0,
      last = 999;
    const orders: string[] = [];
    const query = {
      select: (fields: string) => {
        columns = fields;
        return query;
      },
      eq: (key: string, value: unknown) => {
        filters.push({ key, value, operator: "=" });
        return query;
      },
      gte: (key: string, value: unknown) => {
        filters.push({ key, value, operator: ">=" });
        return query;
      },
      lte: (key: string, value: unknown) => {
        filters.push({ key, value, operator: "<=" });
        return query;
      },
      order: (key: string, options?: { ascending?: boolean }) => {
        orders.push(key + (options?.ascending === false ? " desc" : " asc"));
        return query;
      },
      range: (from: number, to: number) => {
        first = from;
        last = to;
        return query;
      },
      limit: (n: number) => {
        last = n - 1;
        return query;
      },
      maybeSingle: () => {
        single = true;
        return query;
      },
      then: (
        resolve: (value: unknown) => unknown,
        reject: (reason: unknown) => unknown,
      ) => {
        count(kind);
        const values = [...args, ...filters.map((x) => x.value)];
        const sql = `select ${columns} from ${source}${filters.length ? " where " + filters.map((x, i) => `${x.key}${x.operator}$${args.length + i + 1}`).join(" and ") : ""}${orders.length ? " order by " + orders.join(",") : ""} limit ${last - first + 1} offset ${first}`;
        const pending = actor
          ? f.db.transaction(async (tx) => {
              await tx.query(
                "select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",
                [
                  actor,
                  JSON.stringify({
                    sub: actor,
                    session_id: sessions.get(actor),
                  }),
                ],
              );
              await tx.exec("set local role authenticated");
              return tx.query(sql, values);
            })
          : f.db.query(sql, values);
        return pending.then(
          (r) =>
            resolve({
              data: single ? (r.rows[0] ?? null) : r.rows,
              error: null,
            }),
          reject,
        );
      },
    };
    return query;
  };
  return {
    auth: {
      getUser: async (token: string) => ({
        data: {
          user: sessions.has(token)
            ? { id: token, email_confirmed_at: "2026-10-13T10:00:00Z" }
            : null,
        },
        error: null,
      }),
    },
    from: (table: string) => builder("public." + table),
    rpc: (name: string, args: Record<string, unknown>) => {
      if (name === "financial_window")
        return builder(
          "public.financial_window($1,$2,$3)",
          [args.p_tenant, args.p_start, args.p_end],
          "rpc",
        );
      count("rpc");
      if (name === "read_credential")
        return f.db
          .query<{ data: unknown }>(
            "select to_jsonb(c) data from private.credentials c where tenant_id=$1 and provider=$2",
            [args.p_tenant, args.p_provider],
          )
          .then((r) => ({ data: r.rows.map((r) => r.data), error: null }));
      return f
        .rpc(
          legacy && name === "automation_v3_bootstrap"
            ? "automation_v3_snapshot"
            : name,
          args,
        )
        .then(
          (data) => ({ data, error: null }),
          (error) => ({ data: null, error }),
        );
    },
  };
}
