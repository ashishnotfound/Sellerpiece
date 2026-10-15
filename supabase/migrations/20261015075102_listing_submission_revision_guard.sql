begin;
-- Different request IDs cannot duplicate a persistent write for one snapshot.
create unique index listing_submission_once_per_revision on public.listing_submissions(tenant_id,draft_id,revision) where status<>'rejected';
create index listing_draft_definition_reference on public.listing_drafts(tenant_id,definition_id);
commit;
