create or replace function public.mcp_user_from_token(p_hash text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare u uuid;
begin
  update api_tokens set last_used_at = now() where token_hash = p_hash returning user_id into u;
  if u is null then
    perform public.security_canary_check(p_hash, null);
  end if;
  return u;
end $$;
