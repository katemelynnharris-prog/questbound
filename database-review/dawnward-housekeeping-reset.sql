-- REVIEW ONLY: Dawnward 2027 housekeeping reset.
-- Run in a staging copy first. This installs a date-gated reset, not fake completions.
-- The date follows the guild-local effective date (including intentional playtest offsets).
-- The existing single-guild deployment is verified below. No IDs or personal records are embedded.
begin;
do $guard$
declare gid uuid; n integer;
begin
 select count(*) into n from public.guilds;
 if n<>1 then raise exception 'Expected exactly one guild; review reset scope';end if;
 select id into gid from public.guilds;
 select count(*) into n from public.quest_templates q where q.guild_id=gid and q.active and lower(q.category)='home' and q.owner_type='shared' and game_private.can_move_cleaning_reminder(q) and q.key in ('change-sheets','clean-baseboards','clean-out-the-freezer','clean-out-the-fridge','clean-windows','dust-blinds','dust-living-room','dust-the-bedroom','dust-window-sills','purge-mail-basket','vacuum-ceiling-fan-blades','vacuum-crown-molding-ceiling-corners','wash-bathroom-rugs','wash-couch-covers','wipe-down-appliances','wipe-down-cabinet-faces','clean-one-bathroom') and ((q.key='clean-one-bathroom' and q.recurrence->>'type'='room_slots') or (q.key<>'clean-one-bathroom' and q.recurrence->>'type'='interval' and q.recurrence->>'anchor'='last_completion')) and not (q.recurrence ? 'dawnward_housekeeping_reset');
 if n<>17 then raise exception 'Expected 17 reviewed housekeeping templates; stop and inspect';end if;
end $guard$;
-- Snapshot recurrence outputs only, before making any changes. Temporary table is transaction-local.
create temporary table dawnward_reset_before on commit drop as
select q.id,q.key,q.recurrence, d.day, game_private.quest_cycle(q,gm.user_id,d.day) as cycle
from public.quest_templates q
cross join lateral (select user_id from public.guild_members where guild_id=q.guild_id order by joined_at,user_id limit 1) gm
cross join (values(date '2026-12-31'),(date '2027-01-01'),(date '2027-01-04')) d(day)
where q.active and lower(q.category)='home';

-- Exact-definition guard prevents overwriting changes made since review.
do $guard$
begin
 if pg_get_functiondef('game_private.quest_cycle(public.quest_templates,uuid,date)'::regprocedure) is distinct from $original$CREATE OR REPLACE FUNCTION game_private.quest_cycle(p_q quest_templates, p_uid uuid, p_today date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
 r jsonb:=p_q.recurrence; t text:=coalesce(r->>'type','once');
 s date; e date; last_date date; n integer:=0; target integer:=1;
 unlimited boolean:=t='repeatable' and coalesce((r->>'unlimited_per_day')::boolean,false); next_log integer;
 k text; due date; active boolean:=true; slot_day integer; span_days integer;
begin
 if t='once' then s:='0001-01-01';e:='9999-12-31';k:='once';
 elsif t in ('daily','repeatable') then
   s:=p_today;e:=p_today;k:=case when t='daily' then p_today::text else 'repeatable:'||p_today::text end;
   if t='daily' then target:=greatest(1,coalesce((r->>'count_target')::integer,1));end if;
 elsif t in ('weekly','room_slots') then
   s:=p_today-(extract(isodow from p_today)::integer-1);e:=s+6;k:='week:'||s;
   if t='room_slots' then target:=greatest(1,jsonb_array_length(coalesce(r->'slots','[]'::jsonb)));k:='room_slots:'||s;end if;
 elsif t='monthly_dates' then
   select max(value::integer) into slot_day from jsonb_array_elements_text(r->'days') where value::integer<=extract(day from p_today);
   s:=date_trunc('month',p_today)::date;
   if slot_day is null then
     s:=(s-interval '1 month')::date;
     select max(value::integer) into slot_day from jsonb_array_elements_text(r->'days');
   end if;
   s:=s+least(coalesce(slot_day,1),extract(day from (s+interval '1 month -1 day'))::integer)-1;
   select min(value::integer) into slot_day from jsonb_array_elements_text(r->'days') where value::integer>extract(day from p_today);
   e:=case when slot_day is null then (date_trunc('month',p_today)+interval '1 month -1 day')::date else date_trunc('month',p_today)::date+slot_day-2 end;
   k:='monthly_dates:'||s;due:=s;
 elsif t in ('monthly_fixed','frequency') then
   s:=date_trunc(case when t='monthly_fixed' then 'month' else coalesce(r->>'period','month') end,p_today)::date;
   e:=(s+case when r->>'period'='quarter' then interval '3 months' when r->>'period'='year' then interval '1 year' when r->>'period'='week' then interval '1 week' else interval '1 month' end-interval '1 day')::date;
   k:=t||':'||s;
   if t='frequency' then target:=greatest(1,coalesce((r->>'target')::integer,1));due:=e;
   else due:=s+least(coalesce((r->>'day')::integer,1),extract(day from e)::integer)-1;end if;
 elsif t='interval' then
  if r->>'anchor'='schedule' then
   span_days:=greatest(1,coalesce((r->>'count')::integer,1))*case when r->>'unit'='weeks' then 7 when r->>'unit'='days' then 1 else 0 end;
   if span_days<1 or r->>'start_date' is null then raise exception 'Scheduled intervals require a start date and days or weeks';end if;
   s:=(r->>'start_date')::date;
   if p_today>=s then s:=s+((p_today-s)/span_days)*span_days;end if;
   e:=s+span_days-1;due:=s;k:='interval:scheduled:'||s;
  else
   select max(coalesce(c.effective_date,(c.completed_at at time zone g.timezone)::date)) into last_date
   from public.quest_completions c join public.guilds g on g.id=c.guild_id
   where c.quest_id=p_q.id and c.reversed_at is null
     and ((p_q.owner_type not in ('individual','personal_daily') and coalesce(p_q.recurrence->>'completion_scope','household')<>'player') or coalesce(c.subject_user_id,c.completed_by)=p_uid)
     and coalesce(c.effective_date,(c.completed_at at time zone g.timezone)::date)<=p_today;
   due:=(coalesce(last_date,(p_q.created_at at time zone (select timezone from public.guilds where id=p_q.guild_id))::date)
     + make_interval(days=>case when r->>'unit'='days' then coalesce((r->>'count')::int,1) when r->>'unit'='weeks' then 7*coalesce((r->>'count')::int,1) else 0 end,
       months=>case when r->>'unit'='months' then coalesce((r->>'count')::int,1) when r->>'unit'='quarters' then 3*coalesce((r->>'count')::int,1) else 0 end,
       years=>case when r->>'unit'='years' then coalesce((r->>'count')::int,1) else 0 end))::date;
   -- A first reminder may be staggered; later reminders follow real completion dates.
   if last_date is null and r->>'first_due_date' is not null then due:=(r->>'first_due_date')::date;end if;
   n:=case when last_date is not null and p_today<due then 1 else 0 end;
   k:='interval:after:'||coalesce(last_date::text,'first');
  end if;
 elsif t='seasonal' then
   active:=extract(month from p_today)::integer=coalesce((r->>'month')::integer,0);
   s:=date_trunc('month',p_today)::date;e:=(s+interval '1 month -1 day')::date;k:='seasonal:'||s;due:=e;
 elsif t='seasonal_wildcard' then
   -- Meteorological seasons: winter is December through February, across years.
   s:=(date_trunc('quarter',p_today+interval '1 month')-interval '1 month')::date;
   e:=(s+interval '3 months -1 day')::date;k:='seasonal_wildcard:'||s;due:=e;
 else raise exception 'Unsupported recurrence type: %',t;
 end if;
 if t<>'interval' or r->>'anchor'='schedule' then
   select count(*) into n from public.quest_completions c join public.guilds g on g.id=c.guild_id
   where c.quest_id=p_q.id and c.reversed_at is null
     and ((p_q.owner_type not in ('individual','personal_daily') and coalesce(p_q.recurrence->>'completion_scope','household')<>'player') or coalesce(c.subject_user_id,c.completed_by)=p_uid)
     and case when t='interval' and r->>'anchor'='schedule' then
       -- The recorded occurrence owns the completion, even when done early.
       (c.occurrence_key=k or
        (coalesce(c.occurrence_key,'') not like 'interval:scheduled:%' and coalesce(c.effective_date,(c.completed_at at time zone g.timezone)::date) between s and e))
       and coalesce(c.effective_date,(c.completed_at at time zone g.timezone)::date)<=p_today
     else coalesce(c.effective_date,(c.completed_at at time zone g.timezone)::date) between s and e end;
 end if;
 if unlimited then
   select count(*)+1 into next_log from public.quest_completions c join public.guilds g on g.id=c.guild_id
   where c.quest_id=p_q.id
     and ((p_q.owner_type not in ('individual','personal_daily') and coalesce(r->>'completion_scope','household')<>'player') or coalesce(c.subject_user_id,c.completed_by)=p_uid)
     and coalesce(c.effective_date,(c.completed_at at time zone g.timezone)::date)=p_today;
   k:=k||':log:'||next_log;
 elsif target>1 then k:=k||':step:'||least(target,n+1);end if;
 return jsonb_build_object('quest_id',p_q.id,'date',p_today,'occurrence_key',k,'complete',not unlimited and n>=target,'active',active,'count',n,'target',case when unlimited then null else target end,'unlimited',unlimited,'due',due,'available',active and (unlimited or n<target) and (t<>'interval' or r->>'anchor' is distinct from 'schedule' or p_today>=s),
   'slot',case when t='room_slots' then r->'slots'->least(target-1,n) else null end);
end $function$
$original$ then raise exception 'Function quest_cycle has changed; review before applying';end if;
end $guard$;
CREATE OR REPLACE FUNCTION game_private.quest_cycle(p_q quest_templates, p_uid uuid, p_today date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
 r jsonb:=p_q.recurrence; t text:=coalesce(r->>'type','once');
 s date; e date; last_date date; n integer:=0; target integer:=1;
 unlimited boolean:=t='repeatable' and coalesce((r->>'unlimited_per_day')::boolean,false); next_log integer;
 k text; due date; active boolean:=true; slot_day integer; span_days integer;
 reset_date date:=case when r->>'dawnward_housekeeping_reset'='2027-01-01' then date '2027-01-01' else null end;
 reset_waiting boolean:=false; reset_applied boolean:=false;
begin
 if t='once' then s:='0001-01-01';e:='9999-12-31';k:='once';
 elsif t in ('daily','repeatable') then
   s:=p_today;e:=p_today;k:=case when t='daily' then p_today::text else 'repeatable:'||p_today::text end;
   if t='daily' then target:=greatest(1,coalesce((r->>'count_target')::integer,1));end if;
 elsif t in ('weekly','room_slots') then
   s:=p_today-(extract(isodow from p_today)::integer-1);e:=s+6;k:='week:'||s;
   if t='room_slots' then target:=greatest(1,jsonb_array_length(coalesce(r->'slots','[]'::jsonb)));k:='room_slots:'||s;end if;
 elsif t='monthly_dates' then
   select max(value::integer) into slot_day from jsonb_array_elements_text(r->'days') where value::integer<=extract(day from p_today);
   s:=date_trunc('month',p_today)::date;
   if slot_day is null then
     s:=(s-interval '1 month')::date;
     select max(value::integer) into slot_day from jsonb_array_elements_text(r->'days');
   end if;
   s:=s+least(coalesce(slot_day,1),extract(day from (s+interval '1 month -1 day'))::integer)-1;
   select min(value::integer) into slot_day from jsonb_array_elements_text(r->'days') where value::integer>extract(day from p_today);
   e:=case when slot_day is null then (date_trunc('month',p_today)+interval '1 month -1 day')::date else date_trunc('month',p_today)::date+slot_day-2 end;
   k:='monthly_dates:'||s;due:=s;
 elsif t in ('monthly_fixed','frequency') then
   s:=date_trunc(case when t='monthly_fixed' then 'month' else coalesce(r->>'period','month') end,p_today)::date;
   e:=(s+case when r->>'period'='quarter' then interval '3 months' when r->>'period'='year' then interval '1 year' when r->>'period'='week' then interval '1 week' else interval '1 month' end-interval '1 day')::date;
   k:=t||':'||s;
   if t='frequency' then target:=greatest(1,coalesce((r->>'target')::integer,1));due:=e;
   else due:=s+least(coalesce((r->>'day')::integer,1),extract(day from e)::integer)-1;end if;
 elsif t='interval' then
  if r->>'anchor'='schedule' then
   span_days:=greatest(1,coalesce((r->>'count')::integer,1))*case when r->>'unit'='weeks' then 7 when r->>'unit'='days' then 1 else 0 end;
   if span_days<1 or r->>'start_date' is null then raise exception 'Scheduled intervals require a start date and days or weeks';end if;
   s:=(r->>'start_date')::date;
   if p_today>=s then s:=s+((p_today-s)/span_days)*span_days;end if;
   e:=s+span_days-1;due:=s;k:='interval:scheduled:'||s;
  else
   select max(coalesce(c.effective_date,(c.completed_at at time zone g.timezone)::date)) into last_date
   from public.quest_completions c join public.guilds g on g.id=c.guild_id
   where c.quest_id=p_q.id and c.reversed_at is null
     and ((p_q.owner_type not in ('individual','personal_daily') and coalesce(p_q.recurrence->>'completion_scope','household')<>'player') or coalesce(c.subject_user_id,c.completed_by)=p_uid)
     and coalesce(c.effective_date,(c.completed_at at time zone g.timezone)::date)<=p_today;
   due:=(coalesce(last_date,(p_q.created_at at time zone (select timezone from public.guilds where id=p_q.guild_id))::date)
     + make_interval(days=>case when r->>'unit'='days' then coalesce((r->>'count')::int,1) when r->>'unit'='weeks' then 7*coalesce((r->>'count')::int,1) else 0 end,
       months=>case when r->>'unit'='months' then coalesce((r->>'count')::int,1) when r->>'unit'='quarters' then 3*coalesce((r->>'count')::int,1) else 0 end,
       years=>case when r->>'unit'='years' then coalesce((r->>'count')::int,1) else 0 end))::date;
   -- A first reminder may be staggered; later reminders follow real completion dates.
   if last_date is null and r->>'first_due_date' is not null then due:=(r->>'first_due_date')::date;end if;
   n:=case when last_date is not null and p_today<due then 1 else 0 end;
   k:='interval:after:'||coalesce(last_date::text,'first');
   -- A new-year schedule anchor is not a completion. Real post-reset completions take precedence.
   if reset_date is not null and p_today>=reset_date and due<reset_date
      and (last_date is null or last_date<reset_date) then
     reset_applied:=true;
     due:=(reset_date+make_interval(
       days=>case when r->>'unit'='days' then coalesce((r->>'count')::int,1) when r->>'unit'='weeks' then 7*coalesce((r->>'count')::int,1) else 0 end,
       months=>case when r->>'unit'='months' then coalesce((r->>'count')::int,1) when r->>'unit'='quarters' then 3*coalesce((r->>'count')::int,1) else 0 end,
       years=>case when r->>'unit'='years' then coalesce((r->>'count')::int,1) else 0 end))::date;
     n:=0;
     k:='interval:reset:'||reset_date;
     reset_waiting:=p_today<due;
     if reset_waiting then active:=false;end if;
   end if;
  end if;
 elsif t='seasonal' then
   active:=extract(month from p_today)::integer=coalesce((r->>'month')::integer,0);
   s:=date_trunc('month',p_today)::date;e:=(s+interval '1 month -1 day')::date;k:='seasonal:'||s;due:=e;
 elsif t='seasonal_wildcard' then
   -- Meteorological seasons: winter is December through February, across years.
   s:=(date_trunc('quarter',p_today+interval '1 month')-interval '1 month')::date;
   e:=(s+interval '3 months -1 day')::date;k:='seasonal_wildcard:'||s;due:=e;
 else raise exception 'Unsupported recurrence type: %',t;
 end if;
 if t<>'interval' or r->>'anchor'='schedule' then
   select count(*) into n from public.quest_completions c join public.guilds g on g.id=c.guild_id
   where c.quest_id=p_q.id and c.reversed_at is null
     and ((p_q.owner_type not in ('individual','personal_daily') and coalesce(p_q.recurrence->>'completion_scope','household')<>'player') or coalesce(c.subject_user_id,c.completed_by)=p_uid)
     and case when t='interval' and r->>'anchor'='schedule' then
       -- The recorded occurrence owns the completion, even when done early.
       (c.occurrence_key=k or
        (coalesce(c.occurrence_key,'') not like 'interval:scheduled:%' and coalesce(c.effective_date,(c.completed_at at time zone g.timezone)::date) between s and e))
       and coalesce(c.effective_date,(c.completed_at at time zone g.timezone)::date)<=p_today
     else coalesce(c.effective_date,(c.completed_at at time zone g.timezone)::date) between s and e end;
 end if;
 -- Leave the last December bathroom rotation unfinished, without inventing completed slots.
 -- The next regular Monday starts a clean weekly rotation.
 if t='room_slots' and reset_date is not null and p_today>=reset_date and s<reset_date and n<target then
   reset_applied:=true;reset_waiting:=true;active:=false;due:=e+1;
 end if;
 if unlimited then
   select count(*)+1 into next_log from public.quest_completions c join public.guilds g on g.id=c.guild_id
   where c.quest_id=p_q.id
     and ((p_q.owner_type not in ('individual','personal_daily') and coalesce(r->>'completion_scope','household')<>'player') or coalesce(c.subject_user_id,c.completed_by)=p_uid)
     and coalesce(c.effective_date,(c.completed_at at time zone g.timezone)::date)=p_today;
   k:=k||':log:'||next_log;
 elsif target>1 then k:=k||':step:'||least(target,n+1);end if;
 return jsonb_build_object('quest_id',p_q.id,'date',p_today,'occurrence_key',k,'complete',not unlimited and n>=target,'active',active,'count',n,'target',case when unlimited then null else target end,'unlimited',unlimited,'due',due,'available',active and (unlimited or n<target) and (t<>'interval' or r->>'anchor' is distinct from 'schedule' or p_today>=s),
   'slot',case when t='room_slots' then r->'slots'->least(target-1,n) else null end)||case when reset_applied then jsonb_build_object('reset_applied',true,'reset_waiting',reset_waiting) else '{}'::jsonb end;
end $function$
;

-- Exact-definition guard prevents overwriting changes made since review.
do $guard$
begin
 if pg_get_functiondef('public.quest_watch_reminder_state()'::regprocedure) is distinct from $original$CREATE OR REPLACE FUNCTION public.quest_watch_reminder_state()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid();gid uuid;
begin
 if uid is null then raise exception 'Authentication required';end if;
 select guild_id into gid from public.guild_members where user_id=uid order by joined_at limit 1;
 if gid is null then raise exception 'Guild membership required';end if;
 return jsonb_build_object('eligible',coalesce((select jsonb_agg(q.id) from public.quest_templates q where q.guild_id=gid and q.active and game_private.can_move_cleaning_reminder(q) and public.can_view_quest(q.id)),'[]'::jsonb),
 'reminders',coalesce((select jsonb_agg(jsonb_build_object('quest_id',r.quest_id,'date',r.reminder_date,'version',r.updated_at)) from game_private.quest_watch_reminders r join public.quest_templates q on q.id=r.quest_id where r.guild_id=gid and q.active and game_private.can_move_cleaning_reminder(q) and public.can_view_quest(q.id)
 and not exists(select 1 from public.quest_completions c where c.quest_id=q.id and c.reversed_at is null and c.completed_at>=r.updated_at)),'[]'::jsonb));
end $function$
$original$ then raise exception 'Function quest_watch_reminder_state has changed; review before applying';end if;
end $guard$;
CREATE OR REPLACE FUNCTION public.quest_watch_reminder_state()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid();gid uuid;
begin
 if uid is null then raise exception 'Authentication required';end if;
 select guild_id into gid from public.guild_members where user_id=uid order by joined_at limit 1;
 if gid is null then raise exception 'Guild membership required';end if;
 return jsonb_build_object('eligible',coalesce((select jsonb_agg(q.id) from public.quest_templates q where q.guild_id=gid and q.active and game_private.can_move_cleaning_reminder(q) and public.can_view_quest(q.id)),'[]'::jsonb),
 'reminders',coalesce((select jsonb_agg(jsonb_build_object('quest_id',r.quest_id,'date',r.reminder_date,'version',r.updated_at)) from game_private.quest_watch_reminders r join public.quest_templates q on q.id=r.quest_id where r.guild_id=gid and q.active and game_private.can_move_cleaning_reminder(q) and public.can_view_quest(q.id)
 and not (coalesce(q.recurrence->>'dawnward_housekeeping_reset','')='2027-01-01' and public.qb_effective_date(gid)>=date '2027-01-01' and r.updated_at < (timestamp '2027-01-01 00:00:00' at time zone (select coalesce(g.timezone,'America/Chicago') from public.guilds g where g.id=q.guild_id)))
 and not exists(select 1 from public.quest_completions c where c.quest_id=q.id and c.reversed_at is null and c.completed_at>=r.updated_at)),'[]'::jsonb));
end $function$
;

-- Exact-definition guard prevents overwriting changes made since review.
do $guard$
begin
 if pg_get_functiondef('public.move_cleaning_reminder(uuid,date,timestamptz)'::regprocedure) is distinct from $original$CREATE OR REPLACE FUNCTION public.move_cleaning_reminder(p_quest_id uuid, p_reminder_date date DEFAULT NULL::date, p_expected_version timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid();gid uuid;today date;q public.quest_templates;r game_private.quest_watch_reminders;current_version timestamptz;
begin
 if uid is null then raise exception 'Authentication required';end if;
 select guild_id into gid from public.guild_members where user_id=uid order by joined_at limit 1;
 if gid is null then raise exception 'Guild membership required';end if;
 select * into q from public.quest_templates where id=p_quest_id and guild_id=gid and active for update;
 if not found or not public.can_view_quest(q.id) or not game_private.can_move_cleaning_reminder(q) then raise exception 'Bills, care reminders, and important deadlines cannot be postponed';end if;
 if q.owner_type='individual' and q.assigned_user_id is distinct from uid and not (q.assigned_user_id is null and exists(select 1 from public.guild_members gm where gm.guild_id=gid and gm.user_id=uid and lower(gm.player_key)=lower(q.assignee_key))) then raise exception 'This quest belongs to another player';end if;
 today:=public.qb_effective_date(gid);
 if p_reminder_date is not null and (p_reminder_date<=today or p_reminder_date>today+365) then raise exception 'Choose a future reminder date within the next year';end if;
 select * into r from game_private.quest_watch_reminders where guild_id=gid and quest_id=q.id for update;
 if found and not exists(select 1 from public.quest_completions c where c.quest_id=q.id and c.reversed_at is null and c.completed_at>=r.updated_at) then current_version:=r.updated_at;end if;
 if p_expected_version is distinct from current_version then raise exception 'This reminder changed. Refresh before moving it again.';end if;
 if p_reminder_date is null then delete from game_private.quest_watch_reminders where guild_id=gid and quest_id=q.id;
 else insert into game_private.quest_watch_reminders(guild_id,quest_id,reminder_date,updated_by) values(gid,q.id,p_reminder_date,uid)
 on conflict(guild_id,quest_id) do update set reminder_date=excluded.reminder_date,updated_by=excluded.updated_by,updated_at=clock_timestamp();end if;
 insert into public.activity_events(guild_id,actor_user_id,event_type,message,visibility,metadata) values(gid,uid,'quest_reminder',case when p_reminder_date is null then 'Restored the regular reminder for ' else 'Moved the reminder for ' end||q.title||case when p_reminder_date is null then '' else ' to '||p_reminder_date::text end,'guild',jsonb_build_object('quest_id',q.id,'reminder_date',p_reminder_date,'no_completion_or_reward',true));
 return public.quest_watch_reminder_state();
end $function$
$original$ then raise exception 'Function move_cleaning_reminder has changed; review before applying';end if;
end $guard$;
CREATE OR REPLACE FUNCTION public.move_cleaning_reminder(p_quest_id uuid, p_reminder_date date DEFAULT NULL::date, p_expected_version timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid();gid uuid;today date;q public.quest_templates;r game_private.quest_watch_reminders;current_version timestamptz;
begin
 if uid is null then raise exception 'Authentication required';end if;
 select guild_id into gid from public.guild_members where user_id=uid order by joined_at limit 1;
 if gid is null then raise exception 'Guild membership required';end if;
 select * into q from public.quest_templates where id=p_quest_id and guild_id=gid and active for update;
 if not found or not public.can_view_quest(q.id) or not game_private.can_move_cleaning_reminder(q) then raise exception 'Bills, care reminders, and important deadlines cannot be postponed';end if;
 if q.owner_type='individual' and q.assigned_user_id is distinct from uid and not (q.assigned_user_id is null and exists(select 1 from public.guild_members gm where gm.guild_id=gid and gm.user_id=uid and lower(gm.player_key)=lower(q.assignee_key))) then raise exception 'This quest belongs to another player';end if;
 today:=public.qb_effective_date(gid);
 if p_reminder_date is not null and (p_reminder_date<=today or p_reminder_date>today+365) then raise exception 'Choose a future reminder date within the next year';end if;
 select * into r from game_private.quest_watch_reminders where guild_id=gid and quest_id=q.id for update;
 if found and not (coalesce(q.recurrence->>'dawnward_housekeeping_reset','')='2027-01-01' and today>=date '2027-01-01' and r.updated_at < (timestamp '2027-01-01 00:00:00' at time zone (select coalesce(g.timezone,'America/Chicago') from public.guilds g where g.id=q.guild_id))) and not exists(select 1 from public.quest_completions c where c.quest_id=q.id and c.reversed_at is null and c.completed_at>=r.updated_at) then current_version:=r.updated_at;end if;
 if p_expected_version is distinct from current_version then raise exception 'This reminder changed. Refresh before moving it again.';end if;
 if p_reminder_date is null then delete from game_private.quest_watch_reminders where guild_id=gid and quest_id=q.id;
 else insert into game_private.quest_watch_reminders(guild_id,quest_id,reminder_date,updated_by) values(gid,q.id,p_reminder_date,uid)
 on conflict(guild_id,quest_id) do update set reminder_date=excluded.reminder_date,updated_by=excluded.updated_by,updated_at=clock_timestamp();end if;
 insert into public.activity_events(guild_id,actor_user_id,event_type,message,visibility,metadata) values(gid,uid,'quest_reminder',case when p_reminder_date is null then 'Restored the regular reminder for ' else 'Moved the reminder for ' end||q.title||case when p_reminder_date is null then '' else ' to '||p_reminder_date::text end,'guild',jsonb_build_object('quest_id',q.id,'reminder_date',p_reminder_date,'no_completion_or_reward',true));
 return public.quest_watch_reminder_state();
end $function$
;

-- Date marker only. No completion, reward, history, streak or XP rows are written.
update public.quest_templates q
set recurrence=jsonb_set(q.recurrence,'{dawnward_housekeeping_reset}','"2027-01-01"'::jsonb,true)
where q.guild_id=(select id from public.guilds) and q.active and lower(q.category)='home' and q.owner_type='shared' and game_private.can_move_cleaning_reminder(q) and q.key in ('change-sheets','clean-baseboards','clean-out-the-freezer','clean-out-the-fridge','clean-windows','dust-blinds','dust-living-room','dust-the-bedroom','dust-window-sills','purge-mail-basket','vacuum-ceiling-fan-blades','vacuum-crown-molding-ceiling-corners','wash-bathroom-rugs','wash-couch-covers','wipe-down-appliances','wipe-down-cabinet-faces','clean-one-bathroom');
-- Compare all Home cycles before the new year and all non-selected Home cycles after it.
do $verify$
declare v record; after_cycle jsonb; expected_due date; reset_day constant date:=date '2027-01-01';
begin
 for v in select b.*, q as quest, gm.user_id from dawnward_reset_before b join public.quest_templates q on q.id=b.id cross join lateral(select user_id from public.guild_members where guild_id=q.guild_id order by joined_at,user_id limit 1) gm loop
  after_cycle:=game_private.quest_cycle(v.quest,v.user_id,v.day);
  if v.day<reset_day or v.key not in ('change-sheets','clean-baseboards','clean-out-the-freezer','clean-out-the-fridge','clean-windows','dust-blinds','dust-living-room','dust-the-bedroom','dust-window-sills','purge-mail-basket','vacuum-ceiling-fan-blades','vacuum-crown-molding-ceiling-corners','wash-bathroom-rugs','wash-couch-covers','wipe-down-appliances','wipe-down-cabinet-faces','clean-one-bathroom') then
   if after_cycle is distinct from v.cycle then raise exception 'Unexpected cycle change for % on %',v.key,v.day;end if;
  elsif v.recurrence->>'type'='interval' and (v.cycle->>'due')::date<reset_day then
   expected_due:=(reset_day+make_interval(
    days=>case when v.recurrence->>'unit'='days' then (v.recurrence->>'count')::int when v.recurrence->>'unit'='weeks' then 7*(v.recurrence->>'count')::int else 0 end,
    months=>case when v.recurrence->>'unit'='months' then (v.recurrence->>'count')::int when v.recurrence->>'unit'='quarters' then 3*(v.recurrence->>'count')::int else 0 end,
    years=>case when v.recurrence->>'unit'='years' then (v.recurrence->>'count')::int else 0 end))::date;
   if (after_cycle->>'due')::date is distinct from expected_due or (after_cycle->>'complete')::boolean or (after_cycle->>'count')::int<>0 or (v.day<expected_due and (after_cycle->>'available')::boolean) then raise exception 'Incorrect fresh interval for % on %',v.key,v.day;end if;
  elsif v.recurrence->>'type'='room_slots' and v.day=reset_day and not (v.cycle->>'complete')::boolean then
   if (after_cycle->>'due')::date is distinct from date '2027-01-04' or (after_cycle->>'count')::int is distinct from (v.cycle->>'count')::int or (after_cycle->>'complete')::boolean or (after_cycle->>'available')::boolean then raise exception 'Incorrect bathroom reset';end if;
  else
   if after_cycle is distinct from v.cycle then raise exception 'Unexpected already-current cycle change for % on %',v.key,v.day;end if;
  end if;
 end loop;
end $verify$;
commit;
-- To preview the transaction without persisting it, change the last commit to rollback in a reviewed test copy.
