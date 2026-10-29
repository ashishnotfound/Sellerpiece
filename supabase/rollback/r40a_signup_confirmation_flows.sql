begin;
-- Restore the earlier application deployment first; this invalidates pending
-- signup confirmations. Existing confirmed accounts and sessions are retained.
drop function public.r40_signup_confirmation(text,text,text,text);
drop table private.email_confirmation_flows;
commit;
