-- 麺部マップ：記録をLINEのアカウントにまとめる土台（2026-12-22・下書き。プライバシーポリシーの改定と同時に入れる）
-- line_key：LINEの利用者ID（sub）を受け口で元に戻せない値にしたもの。IDそのもの・トークンは残さない。
-- devs：その人が使った端末の番号（menbu_devices と同じ伏せ字）。name：最後に使ったお名前。
create table if not exists public.menbu_line_links (
  line_key text primary key,
  name text,
  devs text[] not null default '{}',
  first_seen timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.menbu_line_links enable row level security; -- 方針なし＝公開の鍵からは読めない（受け口の service_role だけ）

create or replace function public.menbu_line_link(p_key text, p_dev text, p_name text)
returns void
language plpgsql
set search_path to 'public'
as $function$
begin
  if p_key !~ '^[0-9a-f]{24}$' then return; end if;
  if p_dev is not null and p_dev !~ '^[0-9a-f]{24}$' then p_dev := null; end if;
  insert into public.menbu_line_links (line_key, name, devs)
    values (p_key, nullif(left(coalesce(p_name,''),20),''), case when p_dev is null then '{}' else array[p_dev] end)
  on conflict (line_key) do update set
    name = coalesce(nullif(left(coalesce(excluded.name,''),20),''), menbu_line_links.name),
    devs = case when p_dev is null or p_dev = any(menbu_line_links.devs) then menbu_line_links.devs
                else (menbu_line_links.devs || p_dev)[greatest(1, cardinality(menbu_line_links.devs)-8):] end,
    updated_at = now();
end; $function$;

revoke all on function public.menbu_line_link(text, text, text) from public, anon, authenticated;
grant execute on function public.menbu_line_link(text, text, text) to service_role;
