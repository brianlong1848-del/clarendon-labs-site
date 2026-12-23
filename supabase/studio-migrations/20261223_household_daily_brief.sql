-- Household advisor: a brief every weekday (clarendon-studio). APPLY BEFORE the
-- deploy that ships it, or the daily run fails its insert.
--   advisor_runs.kind       + 'daily'
--   advisor_actions.status  + 'superseded': an open action replaced by a newer
--                             brief's list. Not a decision, so the advisor is
--                             free to suggest it again.
-- Additive: every existing row stays valid.
alter table public.advisor_runs drop constraint if exists advisor_runs_kind_check;
alter table public.advisor_runs add constraint advisor_runs_kind_check check (kind in ('daily','weekly','on_demand','question'));
alter table public.advisor_actions drop constraint if exists advisor_actions_status_check;
alter table public.advisor_actions add constraint advisor_actions_status_check check (status in ('open','done','dismissed','superseded'));
