-- Household advisor: investment ideas (clarendon-studio). APPLY BEFORE the
-- deploy that ships it, or saving ideas fails.
--   advisor_runs.kind  + 'ideas'
-- Additive: every existing row stays valid.
alter table public.advisor_runs drop constraint if exists advisor_runs_kind_check;
alter table public.advisor_runs add constraint advisor_runs_kind_check check (kind in ('daily','weekly','on_demand','question','ideas'));
