begin;
drop trigger automation_v325_product_update on public.products;
drop trigger automation_v325_product_move on public.products;
drop trigger automation_v325_product_capture on public.products;
drop trigger automation_v3_product_input on public.products;
create trigger automation_v3_product_input after insert or update or delete on public.products for each row execute function private.automation_v3_invalidate();
drop function private.automation_v325_product_update();
drop function private.automation_v325_capture_product_move();
drop table private.automation_v325_moved_products;
-- Listing counters and histories are intentionally retained unchanged.
commit;
