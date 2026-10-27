-- Preserve records; cancel this phase's unfinished synthetic trial jobs before another run.
select sellerpiece_r33_20261027.recommendation_job_cancel(tenant_id,actor_id,id) as progress from sellerpiece_r33_20261027.recommendation_jobs where state in ('queued','processing','retry_wait');
