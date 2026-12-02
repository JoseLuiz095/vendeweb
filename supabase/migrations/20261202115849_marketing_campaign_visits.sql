-- shared_future: current-URL campaign visits only. No buyer identity, payment,
-- clinical content, order attribution or cross-page attribution window.
begin;
create schema if not exists food_marketing_private;
revoke all on schema food_marketing_private from public;
create table food_marketing_private.campaign_visits (
 store_id uuid not null references public.food_stores(id),
 campaign_id uuid not null,
 session_id uuid not null,
 visit_day date not null default (timezone('UTC',now())::date),
 occurred_at timestamptz not null default now(),
 primary key(campaign_id,session_id,visit_day),
 foreign key(campaign_id,store_id) references public.food_creator_campaigns(id,store_id)
);
create index food_campaign_visits_store_time_idx on food_marketing_private.campaign_visits(store_id,occurred_at desc);
alter table food_marketing_private.campaign_visits enable row level security;
revoke all on food_marketing_private.campaign_visits from public,anon,authenticated;

create function food_marketing_private.track_visit(p_store uuid,p_campaign uuid,p_session uuid)
returns void language plpgsql security definer set search_path='' as $$
declare today date:=timezone('UTC',now())::date;
begin
 if p_store is null or p_campaign is null or p_session is null then return; end if;
 if not public.food_store_accessible(p_store) or not food_business_private.module_enabled(p_store,'creator') then return; end if;
 if not exists(select 1 from public.food_creator_campaigns c where c.id=p_campaign and c.store_id=p_store and c.status='active' and (c.starts_at is null or c.starts_at<=now()) and (c.ends_at is null or c.ends_at>=now())) then return; end if;
 -- Serializes retries of this anonymous session/store/day. It is not an IP or
 -- person identity and does not claim protection against arbitrary new IDs.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('marketing:'||p_store::text||':'||p_session::text||':'||today::text,0));
 -- A technical abuse ceiling for distinct campaigns, not a commercial quota.
 if (select count(*) from food_marketing_private.campaign_visits v where v.store_id=p_store and v.session_id=p_session and v.visit_day=today)>=100 then return; end if;
 insert into food_marketing_private.campaign_visits(store_id,campaign_id,session_id,visit_day)
 values(p_store,p_campaign,p_session,today) on conflict do nothing;
end $$;

create function food_marketing_private.report(p_store uuid,p_from timestamptz,p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not food_business_private.read_module(p_store,'creator') then raise exception 'Sem acesso às campanhas desta loja.' using errcode='42501'; end if;
 if p_from is null or p_to is null or p_from>=p_to or p_to-p_from>interval '366 days' then raise exception 'Escolha um período válido de até 366 dias.' using errcode='22023'; end if;
 return jsonb_build_object('from',p_from,'to',p_to,'scope','current_url','deduplication','session_campaign_utc_day','attributed_orders',null,'instagram_reach',null,'items',coalesce((
 select jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'sessions',coalesce(v.sessions,0),'session_days',coalesce(v.session_days,0)) order by c.created_at desc,c.id)
 from public.food_creator_campaigns c left join lateral (
  select count(distinct x.session_id) sessions,count(*) session_days from food_marketing_private.campaign_visits x
  where x.store_id=p_store and x.campaign_id=c.id and x.occurred_at>=p_from and x.occurred_at<p_to
 ) v on true where c.store_id=p_store
 ),'[]'::jsonb));
end $$;

create function public.food_track_campaign_visit_v1(p_store uuid,p_campaign uuid,p_session uuid)
returns void language sql security invoker set search_path='' as $$select food_marketing_private.track_visit(p_store,p_campaign,p_session)$$;
create function public.food_campaign_visits_v1(p_store uuid,p_from timestamptz,p_to timestamptz)
returns jsonb language sql stable security invoker set search_path='' as $$select food_marketing_private.report(p_store,p_from,p_to)$$;
revoke all on function food_marketing_private.track_visit(uuid,uuid,uuid),food_marketing_private.report(uuid,timestamptz,timestamptz),public.food_track_campaign_visit_v1(uuid,uuid,uuid),public.food_campaign_visits_v1(uuid,timestamptz,timestamptz) from public,anon,authenticated;
grant usage on schema food_marketing_private to anon,authenticated;
grant execute on function food_marketing_private.track_visit(uuid,uuid,uuid),public.food_track_campaign_visit_v1(uuid,uuid,uuid) to anon,authenticated;
grant execute on function food_marketing_private.report(uuid,timestamptz,timestamptz),public.food_campaign_visits_v1(uuid,timestamptz,timestamptz) to authenticated;
commit;
