# Database migrations

All SQL is version-controlled under `supabase/migrations/`, generated with Supabase CLI and executed together in database tests. Applied target: `owrztiubkhgfnsyiczzi`. Review `db push --dry-run` before changes. Never seed demo records into live users.

| Version | Purpose |
|---|---|
| 20261013082405 | Tenant, financial, inventory, credential/integration contracts |
| 20261013093530 | Cash entries/settlements and transactional receipts |
| 20261013094409 | Saved reports |
| 20261013102307 | Optimistic automation state and repricer/PPC projections |
| 20261014073241 | Explicit assignment/enrollment projection |
| 20261014095426 | Accounts, approval/session RLS, empty bootstrap/onboarding and relational additions |
| 20261014130436 | Guarded SellerPlus retirement, executed before Ledgerboard installation |
| 20261014135833 | Atomic manual imports and period indexes |
| 20261014140942 | Account retirement integrity and strict session UUID guard |
| 20261014141331 | Foreign-key indexes and separate report write policies |
| 20261014142414 | Serialized imports, immutable marketplace/currency and historical cost baseline |
| 20261014143650 | Order items and reconciled manual sales/COGS estimates |
| 20261014144235 | RLS-safe financial windows resolving replacements across dates |

The 25 old SellerPlus migration entries are archived privately and were marked reverted using supported CLI repair. Retirement requires the exact old schema/inventory/checksums and immutable-project context; it skips a fresh Ledgerboard schema. Do not replay maintenance to remove new data. `npm run db:test` validates the entire fresh sequence, including this no-op path and tenant/transaction rules.

Rollback uses the external old schema/data/files with supported Auth/Storage recovery and fresh credentials. Managed record exports assist operator recovery; blindly recreating managed schemas, old sessions or revoked API keys is unsupported. See SUPABASE_BACKUP_REPORT.md.
