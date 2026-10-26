export type SyntheticHistoryStore = {
  tenant: string;
  db: {
    query: <T = Record<string, unknown>>(
      query: string,
      params?: unknown[],
    ) => Promise<{ rows: T[] }>;
  };
};
/** Six retained rows per listing. Never call on a live or remote database. */
export async function seedRetainedHistories(f: SyntheticHistoryStore) {
  await f.db.query(
    `insert into automation_v3_records(tenant_id,kind,id,entity_id,version,data)
 select tenant_id,'observations','retained-obs-'||entity_id||'-'||g,entity_id,1,
 data||jsonb_build_object('id','retained-obs-'||entity_id||'-'||g,'observedAt','2026-10-1'||g||'T10:00:00Z')
 from automation_v3_records cross join generate_series(1,2) g where tenant_id=$1 and kind='observations' and id not like 'retained-%'`,
    [f.tenant],
  );
  await f.db.query(
    `insert into automation_v3_records(tenant_id,kind,id,entity_id,version,data)
 select tenant_id,'modelHistory','retained-model-'||entity_id,entity_id,1,
 (data-'financial')||jsonb_build_object('reviewedRevision',0,'confirmedAt','2026-10-10T10:00:00Z')
 from automation_v3_records where tenant_id=$1 and kind='models'`,
    [f.tenant],
  );
  await f.db.query(
    `insert into automation_v3_records(tenant_id,kind,id,entity_id,version,data)
 select tenant_id,'proposals','retained-proposal-'||entity_id,entity_id,1,
 jsonb_build_object('id','retained-proposal-'||entity_id,'module','repricer','entityId',entity_id,'ruleId','audit-rule','field','price','before',10000,'after',9900,
 'reason','Synthetic retained recommendation','rejection','Synthetic retained rejection','createdAt','2026-10-12T10:00:00Z','revision',0,'status','Rejected')
 from automation_v3_records where tenant_id=$1 and kind='assignments'`,
    [f.tenant],
  );
  await f.db.query(
    `insert into automation_v3_records(tenant_id,kind,id,entity_id,version,data)
 select tenant_id,'executions','retained-execution-'||entity_id||'-'||g,entity_id,1,
 jsonb_build_object('id','retained-execution-'||entity_id||'-'||g,'proposalId','retained-proposal-'||entity_id,'module','repricer','entityId',entity_id,
 'action','price','before',10000,'after',9900,'status','Rejected','reason','Synthetic retained rejection; no price applied','createdAt','2026-10-12T10:00:00Z','actor','Synthetic fixture')
 from automation_v3_records cross join generate_series(1,2) g where tenant_id=$1 and kind='assignments'`,
    [f.tenant],
  );
  return Object.fromEntries(
    (
      await f.db.query<{ kind: string; count: number }>(
        "select kind,count(*)::int count from automation_v3_records where tenant_id=$1 and id like 'retained-%' group by kind",
        [f.tenant],
      )
    ).rows.map((r) => [r.kind, r.count]),
  );
}
