-- 麺部マップ：LINEのアカウントごとに、使ったお名前をすべて残す（名前が違っても同じ人としてまとめるため）
-- 追加だけの変更。既存の行は names が空のまま始まり、次にLINEから開いたときに入る。
-- 戻し方: 下の関数を 20261222_menbu_line_links.sql の版に戻し、alter table public.menbu_line_links drop column names;
alter table public.menbu_line_links add column if not exists names text[] not null default '{}';

create or replace function public.menbu_line_link(p_key text, p_dev text, p_name text)
returns void
language plpgsql
set search_path to 'public'
as $function$
declare n text := nullif(left(btrim(coalesce(p_name,'')),20),'');
begin
  if p_key !~ '^[0-9a-f]{24}$' then return; end if;
  if p_dev is not null and p_dev !~ '^[0-9a-f]{24}$' then p_dev := null; end if;
  insert into public.menbu_line_links (line_key, name, devs, names)
    values (p_key, n, case when p_dev is null then '{}' else array[p_dev] end, case when n is null then '{}' else array[n] end)
  on conflict (line_key) do update set
    name = coalesce(n, menbu_line_links.name),
    devs = case when p_dev is null or p_dev = any(menbu_line_links.devs) then menbu_line_links.devs
                else (menbu_line_links.devs || p_dev)[greatest(1, cardinality(menbu_line_links.devs)-8):] end,
    names = case when n is null or n = any(menbu_line_links.names) then menbu_line_links.names
                 else (menbu_line_links.names || n)[greatest(1, cardinality(menbu_line_links.names)-8):] end,
    updated_at = now();
end; $function$;

revoke all on function public.menbu_line_link(text, text, text) from public, anon, authenticated;
grant execute on function public.menbu_line_link(text, text, text) to service_role;
