-- Dawnward annual campaign setup; review and test in staging before applying.
-- Additive only. No existing campaign, quest, XP, or streak rows are modified.
begin;
create table public.dawnward_milestones (
 guild_id uuid not null references public.guilds(id),
 campaign_year integer not null check (campaign_year between 2027 and 2100),
 slot integer not null check (slot between 1 and 17),
 objective text not null default '' check (char_length(objective)<=160),
 unit text not null default '' check (char_length(unit)<=40),
 owner_label text not null default 'Shared' check (owner_label in ('Shared','Kate','Drew')),
 target numeric(12,2) not null default 1 check (target>0),
 progress numeric(12,2) not null default 0 check (progress>=0),
 reward text not null default '' check (char_length(reward)<=180),
 redeemed_at timestamptz,
 revision bigint not null default 0,
 primary key(guild_id,campaign_year,slot),
 check(slot<=12 or (objective='' and progress=0 and target=1 and unit='' and owner_label='Shared'))
);
alter table public.dawnward_milestones enable row level security;
revoke all on public.dawnward_milestones from public,anon,authenticated;
grant select,insert on public.dawnward_milestones to authenticated;
grant update(objective,unit,owner_label,target,progress,reward,redeemed_at,revision) on public.dawnward_milestones to authenticated;
create policy dawnward_read on public.dawnward_milestones for select to authenticated using(public.is_guild_member(guild_id));
create policy dawnward_insert on public.dawnward_milestones for insert to authenticated with check(public.is_guild_member(guild_id));
create policy dawnward_update on public.dawnward_milestones for update to authenticated using(public.is_guild_member(guild_id)) with check(public.is_guild_member(guild_id));

-- Manual, shared goal tracking. Redemption is validated against completed milestones.
-- The invoker trigger cannot see or write any other guild's data.
create function public.dawnward_check_milestone() returns trigger
language plpgsql security invoker set search_path='' as $$
declare lo integer; hi integer; complete_count integer;
begin
 if tg_op='UPDATE' then
  if old.redeemed_at is not null then raise exception 'A redeemed milestone is a permanent record'; end if;
  new.revision:=old.revision+1;
 else
  new.revision:=0;
 end if;
 if new.redeemed_at is not null then
  if trim(new.reward)='' then raise exception 'Choose a reward first'; end if;
  if new.slot<=12 then
   if trim(new.objective)='' or new.progress<new.target then raise exception 'Complete the goal before redeeming'; end if;
  else
   lo:=case when new.slot=17 then 1 else (new.slot-13)*3+1 end;
   hi:=case when new.slot=17 then 12 else lo+2 end;
   select count(*) into complete_count from public.dawnward_milestones
    where guild_id=new.guild_id and campaign_year=new.campaign_year and slot between lo and hi
     and trim(objective)<>'' and progress>=target;
   if complete_count<>hi-lo+1 then raise exception 'Complete every monthly goal in this chapter first'; end if;
  end if;
  new.redeemed_at:=now();
 end if;
 return new;
end $$;
revoke execute on function public.dawnward_check_milestone() from public,anon,authenticated;
create trigger dawnward_milestone_guard before insert or update on public.dawnward_milestones for each row execute function public.dawnward_check_milestone();
commit;
