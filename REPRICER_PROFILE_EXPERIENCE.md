# Seller-friendly Repricer profile experience

Continues baseline `21f761f` in the existing app. The financial engine, approvals, audits, role checks, tenant isolation and Amazon adapters are retained. The backend receives small additions for explicit enrollment and atomic profile/boundary assignment; it is not rebuilt.

## Using the workflow

1. Open Repricer → Profiles → Create profile. Name the profile, choose a strategy, select fixed or formula limits and set minimum unit profit. Formula targets appear only for the selected formula. Advanced Settings retains every existing setting, with explanations; liquidation controls appear only for Liquidation.
2. Choose specific SKUs inside the profile editor, or use Assign Products on an existing profile. This assigns the selected listings while paused. New assignments remain unenrolled. Saving a profile never turns on the engine.
3. Use Add Products to Repricer. Search by title, SKU, ASIN or marketplace; select individual or filtered listings and a profile. Enroll selected starts them paused. Products displays enrolled listings; Overview retains full filtered catalog diagnostics.
4. In Products, click Edit pricing or either price limit. Enter optional fixed minimum/maximum overrides, choose a profile and review estimated unit profits, the mandatory profit floor, the effective safe range and the next guarded decision. Blank boundaries inherit the profile. Seller Central limits remain available in an expandable section. Profile and boundaries save in one server action.
5. Resume a listing explicitly, choose a safe mode under Settings and enable the global engine only when ready. Select the exact listings before Run repricer. Recommendations and dry runs preserve catalog prices; approvals still revalidate every safety rule. Real Amazon price writes remain disabled.
6. Pause product retains configuration and enrollment. Remove from repricer requires confirmation, removes enrollment and retains its profile, fixed limits, protection and history. Unassign selected remains a distinct existing operation that clears assigned profiles.

Profiles show strategy, separate minimum/maximum rules, minimum profit, assigned/enrolled counts and Active/Paused profile status. Edit, Duplicate, Assign Products, Pause/Resume and guarded Delete actions work through the existing server API. A paused profile cannot produce a decision even when its listing is resumed. Approvals remains an additional navigation section alongside Overview, Products, Profiles, History and Settings.

## Persistence and safeguards

Assignments now include an optional `enrolled` flag. Explicit false always excludes a listing from the executable rule selector, including approval validation. For existing records without the flag, prior manually assigned listings retain their enrollment behavior; the default catalog remains excluded. `enabled` controls listing pause/resume independently. Protection remains independent, and blocked status comes from the existing current safety checks. An enabled + explicitly unenrolled action is rejected server-side.

The existing canonical automation JSON and its tenant-scoped assignment projection persist this flag; no schema migration, cloud project, provider credentials or unrelated module changes are required. Profile creation can assign only the supplied product IDs atomically; it cannot enroll the rest of the catalog. Currency checks apply even to paused assignments. Product IDs represent distinct seller SKUs; selection does not expand to all offers sharing an ASIN.

Entered boundaries are never silently clamped. Reversed entered pairs are rejected by both editor and API. Other conflicting constraints save as configuration but pause the decision, with the engine's reason displayed. The safe floor can exceed the entered minimum. Preview calls the same integer-money financial engine used by execution, while honoring saved enrollment, protection, current controls, observations and freshness.

## Reference verification

The [official Repricer overview](https://blog.sellerboard.com/2026/09/03/the-sellerboard-repricer-dynamic-amazon-repricing-that-runs-on-your-real-profit-numbers/) documents profiles, three goals, ROI/margin/markup boundaries, product overrides, profit floors, metrics and history. The homepage and help center were reviewed again. The public demo still redirects to `demolinkConfirm`; no authorized private Repricer screen was observable. Shipping-profile help pages are not treated as evidence for the Repricer layout.

This is an original presentation based on documented behavior. Private navigation, profile dialogs, labels, spacing and responsive layouts cannot be visually verified against Sellerboard. No exact-copy claim or reference artwork is shipped.

## Evidence and limits

New browser coverage exercises fixed profile limits, three-SKU assignment without enrollment, searchable filtered enrollment, single-SKU overrides, reload persistence, previews, pause/removal, invalid boundaries and retained protection. Previous formula, duplication/deletion, approval, emergency stop, PPC, finance, reporting and screenshot tests remain intact. New unit/API/database checks cover explicit enrollment gates, currency validation, approval revalidation and canonical/projection persistence. See TEST_RESULTS.md for executed counts.

Screenshots in `artifacts/screenshots`: `repricer-simple-profile-1440.png`, `repricer-simple-profile-1024.png`, `repricer-profile-list-1440.png`, `repricer-add-products-1440.png`, `repricer-edit-pricing-1440.png`, `repricer-edit-pricing-320.png`, `repricer-live-preview-1440.png`, `repricer-enrolled-products-1440.png`. These capture the local simulation, not Sellerboard or real seller outcomes.

Provider writes, continuous scheduling, actual offer/fee/price reconciliation and a complete Supabase Auth/PostgREST runtime remain unverified. Selector images are existing category illustrations because source product photographs are unavailable. Fulfillment is unavailable unless an observation supplies it. Bulk selection is capped at 500; search can reach other loaded listings. Strategy overrides are made by editing or duplicating a profile; per-listing strategy overrides are not invented. Large-history scaling limits from REPRICER_REFERENCE_AUDIT.md remain open.
