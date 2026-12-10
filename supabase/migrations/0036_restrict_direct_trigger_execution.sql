-- These functions run as triggers. Browser roles do not need direct execution.
revoke execute on function public.add_store_owner_member(), public.handle_new_user(), public.require_merchant_account_for_store_membership() from public, anon, authenticated;
