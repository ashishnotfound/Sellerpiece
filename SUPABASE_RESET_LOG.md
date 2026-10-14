# Authorized reset log — 14 October 2026

Target only: `owrztiubkhgfnsyiczzi` (`reyo-image-host`). The old SellerPlus source is not changed. Verified external backups and a local restore are documented in SUPABASE_BACKUP_REPORT.md.

Completed: temporarily disabled signup; checked every old table's canonical record checksum against verified backups; executed guarded retirement; removed 30 old public tables, dependent policies/triggers, old signup hook, SellerPlus private schemas, non-extension functions and enums. Removed the single private TSV and bucket via Storage APIs and the two original accounts via Auth Admin. Archived 25 obsolete migration versions and marked them reverted using supported CLI repair. Installed the new SaaS migrations. Managed schemas, platform extensions and project identity remain intact.

The first checksum attempt aborted before deletion because local restored timestamp output used a different timezone. UTC normalization and native PostgreSQL comparison confirmed identical records; all checksum gates remained enforced. Both isolated restores and retirement rehearsal passed before deletion.

Reenabled signup with email confirmation and local Ledgerboard callback URLs. Custom email templates were rejected by the free default provider, so default emails use server-held PKCE exchange. The user agreed to leave delivery unverified.

Created and probed fresh publishable/server keys. Disabled both legacy JWT keys, deleted two old modern keys and rotated the retired PostgreSQL password through supported Management APIs. Old source/deployment files were never changed. Backup key values are now revoked; recovery requires fresh credentials.

The adversarial access check found that disabling legacy API keys alone still accepted the old service token as Authorization with a fresh publishable key. Revoked the previously-used HS256 signing key, preserving the active ES256 signing key. After service propagation, direct API-key and bearer-token probes all return HTTP 401. Fresh-key Auth/persistence/browser flows were reverified afterward. Evidence: `reports/retired-access-verification.json`; private signing-key metadata/receipt are retained outside Git.

Actual operation receipts and replacement credentials are stored privately under the backup directory. Real cloud tests use reserved test identities, verify persistence/isolation and delete generated users/workspaces afterward. Account-retirement constraints were fixed so audit/export actors can become null. The temporary native restore server was stopped. The retirement migration skips fresh Ledgerboard schemas and must never be replayed to remove new application data.
