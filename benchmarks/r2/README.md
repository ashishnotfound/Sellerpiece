# R2 verification laboratory

Only the two authorized development projects may host this schema. Core remains authoritative and is never a lab installation target.

Fresh setup: `npx tsx scripts/prepare-r2-lab.ts` generates `cloud-lab.generated.sql` from the checked-in original/optimized functions plus `harness.sql` and `recovery.sql`. It also generates the function-only application rollback. Install fresh setup only on a verified empty development schema. After fresh setup, apply `cloud-retained.generated.sql` to add the retained-history benchmark. Existing labs received the separately retained recovery, revision and bounded-recovery patch files; do not replay those historical patches after installing their equivalent fresh definitions. The retained-history function is separate from the fresh setup generator.

Cloud SQL comparison on each development project:

```sql
select sellerpiece_r2_lab.benchmark(5000,'baseline');
select sellerpiece_r2_lab.benchmark(5000,'optimized');
select sellerpiece_r2_lab.benchmark_retained(100,'baseline');
select sellerpiece_r2_lab.benchmark_retained(100,'optimized');
```

Repeat retained comparisons at 100, 500, 1000 and 5000, three trials each, alternating mode order and using one project at a time. The benchmark resets only its synthetic comparison tables; it does not touch the outbox/inbox/checkpoint experiment. Its synthetic data creation/reset is outside timed save phases. Cloud functions return initial, unchanged and one-edit SQL times, retained-history/count checks, canonical bytes and unchanged assignment tuple rewrites. Inspect final assignments and history independently as recorded in the verification report.

Local request benchmark: `npx tsx scripts/benchmark-r2-local.ts`. Run alone. It uses embedded Postgres and loopback HTTP, records exact returned JSON, two client SQL statements/request, full-body latency, CPU and sampled process memory. It does not access production configuration or perform repricing calculations.

Focused regression commands:

```powershell
npx vitest run tests/r2-database.test.ts tests/r2-recovery.test.ts tests/r2-process-recovery.test.ts --maxWorkers=1
npm test -- --maxWorkers=1
npx playwright test
npm run build
npm run lint
```

Recovery cloud test sequence and persisted assertions are in `reports/r2-cloud-recovery.json`: commit source events; claim/fail while withholding target calls; inspect pending/empty receiver; deliver only one event without acknowledgement; expire the synthetic lease; claim from a new session; replay both; reject the old token; inspect sent states and receiver checkpoints; deliver revisions out of order; reject conflicting batches; reconcile an exhausted event from retained source content; concurrently claim ten distinct events; deny foreign tenant/origin and client roles. Only test leases/timing are deliberately changed, and no project is paused.

The synchronization experiment reads core metadata without mutation, then delivers 100 equal-sized synthetic events in one destination or 50 each in two parallel destinations. Five trials alternate placement order. MCP SQL request latency is not application REST latency. Independently inspect persisted inbox partition/count/content after timing; those verification reads are outside measured workflow requests.

The child-process recovery worker is test-only and intentionally exits between committed operations. Do not import it into the server or run it against an application database. It closes embedded files before exit to model committed external-database operations; it does not certify storage crash durability.
