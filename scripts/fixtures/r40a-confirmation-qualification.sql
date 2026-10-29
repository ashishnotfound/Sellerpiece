-- Dev B only. Does not send email or create an Auth account. All data rolls back.
begin;
set local role service_role;
do $$
declare email_value text:='r40a-capsule-'||gen_random_uuid()||'@example.invalid'; reference text:=encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex'); digest text;
begin
 begin
  insert into private.staging_allowed_emails(email) values(email_value);
  digest:=encode(sha256(convert_to(email_value,'UTF8')),'hex');
  begin perform public.r40_signup_confirmation('store',reference,'synthetic-ciphertext',repeat('0',64)); raise exception 'Foreign email accepted'; exception when others then if sqlerrm<>'Private staging confirmation required' then raise; end if; end;
  perform public.r40_signup_confirmation('store',reference,'synthetic-ciphertext',digest);
  if public.r40_signup_confirmation('consume',reference) is distinct from 'synthetic-ciphertext' then raise exception 'Consume failed'; end if;
  if public.r40_signup_confirmation('consume',reference) is not null then raise exception 'Replay accepted'; end if;
  insert into private.email_confirmation_flows(reference_hash,email_hash,capsule,expires_at) values(reference,digest,'expired-ciphertext',clock_timestamp()-interval '1 second');
  if public.r40_signup_confirmation('consume',reference) is not null then raise exception 'Expired accepted'; end if;
  if has_function_privilege('authenticated','public.r40_signup_confirmation(text,text,text,text)','execute') or has_table_privilege('anon','private.email_confirmation_flows','select') then raise exception 'Browser privilege'; end if;
  raise exception using errcode='Z4001',message='Synthetic capsule qualification complete; roll back';
 exception when sqlstate 'Z4001' then null;
 end;
end $$;
select jsonb_build_object('qualification','r40a-managed-confirmation-capsules','passed',true,'executionRole',current_user,'retainedSyntheticCapsules',(select count(*) from private.email_confirmation_flows),'ownerEmailAcceptanceVerified',false) result;
rollback;
