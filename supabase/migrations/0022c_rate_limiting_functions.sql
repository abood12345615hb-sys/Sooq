create table if not exists private.rate_limits (
  bucket       text primary key,
  window_start timestamptz not null default now(),
  hits         integer not null default 0
);
alter table private.rate_limits enable row level security;
revoke all on private.rate_limits from public, anon, authenticated;

create or replace function private.client_key()
returns text language plpgsql stable security definer set search_path = '' as $$
declare h json;
begin
  if auth.uid() is not null then return 'u:' || auth.uid()::text; end if;
  begin h := nullif(current_setting('request.headers', true), '')::json; exception when others then h := null; end;
  return 'ip:' || coalesce(nullif(h->>'cf-connecting-ip', ''),
                           nullif(trim(split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1)), ''),
                           'unknown');
end $$;

create or replace function private.rl_hit(p_bucket text, p_max integer, p_window interval)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare v_hits integer;
begin
  insert into private.rate_limits as r (bucket, window_start, hits)
  values (left(p_bucket, 300), now(), 1)
  on conflict (bucket) do update set
    hits         = case when r.window_start < now() - p_window then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - p_window then now() else r.window_start end
  returning hits into v_hits;
  return v_hits <= p_max;
end $$;

create or replace function private.check_request()
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_method text := upper(coalesce(current_setting('request.method', true), ''));
  v_path   text := coalesce(current_setting('request.path', true), '');
  v_role   text;
  v_key    text;
  v_rpc    text;
  v_vol    "char";
  v_max    integer;
  v_win    interval;
begin
  if v_method not in ('POST', 'PATCH', 'PUT', 'DELETE') then return; end if;
  v_role := coalesce(nullif(current_setting('request.jwt.claims', true), '')::json->>'role', 'anon');
  if v_role not in ('anon', 'authenticated') then return; end if;

  v_rpc := substring(v_path from '/rpc/([A-Za-z0-9_]+)');
  if v_rpc is not null then
    select p.provolatile into v_vol from pg_catalog.pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname = v_rpc limit 1;
    if v_vol is distinct from 'v' then return; end if;
  end if;

  v_key := private.client_key();

  if not private.rl_hit('g:' || v_key, 120, interval '1 minute') then
    raise sqlstate 'PT429' using message = 'طلبات كثيرة جدًا، انتظر دقيقة ثم حاول مجددًا';
  end if;

  if v_rpc is not null then
    select t.m, t.w into v_max, v_win from (values
      ('place_order',            6, interval '10 minutes'),
      ('cancel_order',          10, interval '10 minutes'),
      ('open_ticket',            5, interval '10 minutes'),
      ('reply_ticket',          30, interval '10 minutes'),
      ('ask_question',           5, interval '10 minutes'),
      ('submit_review',         20, interval '10 minutes'),
      ('request_return',        10, interval '10 minutes'),
      ('notify_when_available', 30, interval '10 minutes'),
      ('register_push_token',   10, interval '10 minutes'),
      ('cart_merge',            20, interval '1 minute'),
      ('enter_raffle',          20, interval '10 minutes'),
      ('claim_gifts',           20, interval '10 minutes'),
      ('claim_coupon_pack',     20, interval '10 minutes'),
      ('redeem_reward',         20, interval '10 minutes'),
      ('become_seller',          3, interval '1 hour'),
      ('apply_referral',         5, interval '1 hour'),
      ('invite_store_member',   20, interval '1 hour'),
      ('confirm_delivery',      20, interval '10 minutes'),
      ('confirm_order_delivery',20, interval '10 minutes'),
      ('courier_pickup_batch',  20, interval '10 minutes'),
      ('admin_test_notify',      5, interval '10 minutes'),
      ('admin_broadcast',       10, interval '10 minutes'),
      ('ad_track',              60, interval '1 minute'),
      ('record_story_view',     60, interval '1 minute'),
      ('log_search',            60, interval '1 minute')
    ) as t(n, m, w) where t.n = v_rpc;

    if v_max is not null and not private.rl_hit('r:' || v_rpc || ':' || v_key, v_max, v_win) then
      raise sqlstate 'PT429' using message = 'تجاوزت الحد المسموح لهذه العملية، حاول لاحقًا';
    end if;
  end if;
exception
  when sqlstate 'PT429' then raise;
  when others then return;
end $$;

revoke all on function private.client_key()                    from public;
revoke all on function private.rl_hit(text, integer, interval) from public;
revoke all on function private.check_request()                 from public;
grant execute on function private.check_request() to anon, authenticated;
grant execute on function private.client_key()    to anon, authenticated;

create or replace function public.ad_track(p_campaign uuid, p_event text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_event not in ('click', 'view') then return; end if;
  if not private.rl_hit('ad:' || p_event || ':' || p_campaign::text || ':' || private.client_key(), 1, interval '1 hour') then
    return;
  end if;
  if p_event = 'click' then
    update public.ad_campaigns set clicks = clicks + 1 where id = p_campaign and status = 'active';
  else
    update public.ad_campaigns set impressions = impressions + 1 where id = p_campaign and status = 'active';
  end if;
end $$;

create or replace function public.record_story_view(p_story uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_n int;
begin
  if not exists (select 1 from public.stories where id = p_story and expires_at > now()) then return; end if;
  if auth.uid() is not null then
    insert into public.story_views (story_id, viewer_id) values (p_story, auth.uid()) on conflict do nothing;
    get diagnostics v_n = row_count;
    if v_n = 0 then return; end if;
  elsif not private.rl_hit('sv:' || p_story::text || ':' || private.client_key(), 1, interval '1 day') then
    return;
  end if;
  update public.stories set view_count = view_count + 1 where id = p_story;
end $$;

select cron.unschedule('sawqy_rate_limits_cleanup')
 where exists (select 1 from cron.job where jobname = 'sawqy_rate_limits_cleanup');
select cron.schedule('sawqy_rate_limits_cleanup', '17 * * * *',
  $$delete from private.rate_limits where window_start < now() - interval '1 day'$$);
