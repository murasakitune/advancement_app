create table if not exists public.user_achievement_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '[]'::jsonb check (jsonb_typeof(data) = 'array'),
  updated_at timestamptz not null default now()
);

alter table public.user_achievement_data enable row level security;
alter table public.user_achievement_data force row level security;

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.user_achievement_data to authenticated;
revoke all on public.user_achievement_data from anon;

drop policy if exists "Users can select own achievement data" on public.user_achievement_data;
create policy "Users can select own achievement data" on public.user_achievement_data for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users can insert own achievement data" on public.user_achievement_data;
create policy "Users can insert own achievement data" on public.user_achievement_data for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users can update own achievement data" on public.user_achievement_data;
create policy "Users can update own achievement data" on public.user_achievement_data for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Users can delete own achievement data" on public.user_achievement_data;
create policy "Users can delete own achievement data" on public.user_achievement_data for delete to authenticated using ((select auth.uid()) = user_id);

create or replace function public.set_updated_at()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_user_achievement_data_updated_at on public.user_achievement_data;
create trigger set_user_achievement_data_updated_at before update on public.user_achievement_data
for each row execute function public.set_updated_at();
