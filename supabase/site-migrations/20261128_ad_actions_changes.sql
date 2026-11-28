-- One row per ad object changed (src/lib/ads/control.ts, 2026-11-28): who,
-- level + object id, from → to. All nullable: older rows (one per Ad insights
-- button press) keep working, and those rows still have no level.
-- source is now web | studio | system (older rows say 'ios' for Studio).
alter table public.studio_ad_actions
  add column if not exists actor text,
  add column if not exists level text check (level is null or level in ('campaign', 'adset', 'adgroup', 'ad')),
  add column if not exists object_id text,
  add column if not exists from_value text,
  add column if not exists to_value text;
create index if not exists studio_ad_actions_object_idx on public.studio_ad_actions (platform, object_id, created_at desc) where object_id is not null;
comment on table public.studio_ad_actions is 'Ad actions from the console and Studio (FEAT-CLA-023), plus one row per object changed (level/object_id/from_value/to_value/actor, src/lib/ads/control.ts). Service role only — RLS on, no policies.';
