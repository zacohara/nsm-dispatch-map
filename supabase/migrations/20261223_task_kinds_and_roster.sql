-- What each calendar entry is, how long it runs, and who else is on it.
-- Additive only: the previous version of the app keeps working with these in place.
alter table dispatch_tasks add column if not exists kind text;
alter table dispatch_tasks add column if not exists end_date date;
alter table dispatch_tasks add column if not exists co_crew_ids text[] not null default '{}';
alter table dispatch_tasks add column if not exists is_non_dispatch boolean not null default false;

update dispatch_tasks set end_date = scheduled_date where end_date is null;
update dispatch_tasks set kind = case when is_blocker then 'hold' else 'visit' end where kind is null;

create index if not exists idx_dispatch_tasks_window on dispatch_tasks (scheduled_date, end_date);

-- Roster as of Dec 2026.
insert into dispatch_crews (id, name, jt_user_id, market, color, active, priority_tier) values
  ('rep-josh-schultz',     'Josh Schultz',     '22PczK6MqD2t', 'Chicago',   '#c27ba0', true, 2),
  ('rep-michael-marzullo', 'Michael Marzullo', '22PfSsGrxqvt', 'Chicago',   '#c9a227', true, 2),
  ('rep-ryan-ratajewski',  'Ryan Ratajewski',  '22PYXvJgj8Ds', 'Milwaukee', '#7f8fd1', true, 2)
on conflict (id) do nothing;

-- Wilmar's JobTread login changed.
update dispatch_crews set jt_user_id = '22PdMdPsPTXg' where id = 'rep-wilmar-hernandez';

-- Paul left in Aug 2026; Cortney books appointments but doesn't run them.
update dispatch_crews set active = false where id in ('rep-paul-boidanis', 'rep-cortney-campbell');
