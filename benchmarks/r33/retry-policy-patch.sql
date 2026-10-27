begin;
-- A reduced retry ceiling must terminate exhausted queued work without stalling claims.
create or replace function sellerpiece_r33_20261027_private.recommendation_job_guard() returns trigger language plpgsql security invoker set search_path='' set timezone='UTC' as $$
begin
 if tg_op='DELETE' then
 if pg_trigger_depth()>1 then return old;end if;
 if old.state not in ('completed','failed','cancelled') or old.updated_at>=clock_timestamp()-interval '30 days' then raise exception 'Job retention fence';end if;
 return old;end if;
 if (new.tenant_id,new.id,new.idempotency_key,new.actor_id,new.selection,new.binding,new.config_version,new.semantics) is distinct from (old.tenant_id,old.id,old.idempotency_key,old.actor_id,old.selection,old.binding,old.config_version,old.semantics) then raise exception 'Immutable job identity';end if;
 if new.fence<old.fence or new.processed<old.processed or new.attempts<old.attempts or new.failures<old.failures then raise exception 'Invalid job progress transition';end if;
 if new.state<>old.state and not ((old.state='queued' and (new.state in ('processing','cancelled') or (new.state='failed' and new.last_failure='retry_exhausted' and new.failures>=(select max_failures from sellerpiece_r33_20261027.recommendation_job_policy)))) or (old.state='retry_wait' and new.state in ('processing','cancelled','failed')) or (old.state='processing' and new.state in ('queued','retry_wait','completed','failed','cancelled'))) then raise exception 'Invalid job state transition';end if;
 return new;
end $$;
commit;
