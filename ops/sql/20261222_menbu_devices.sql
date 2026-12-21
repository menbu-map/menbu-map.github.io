-- 麺部マップ：週に何人が使っているかを数える（2026-12-22）
-- ページが送る無作為の番号を、受け口で伏せ字にした値（dev）を1日1件だけ残す。名前・場所・接続元は残さない。
-- 56日（8週間）より前の行は、記録のたびに消す。
create table if not exists public.menbu_devices (
  day date not null,
  dev text not null,
  primary key (day, dev)
);
alter table public.menbu_devices enable row level security; -- 方針なし＝公開の鍵からは読めない（受け口の service_role だけ）

create or replace function public.menbu_device_hit(p_dev text)
returns void
language plpgsql
set search_path to 'public'
as $function$
declare d date := (now() at time zone 'Asia/Tokyo')::date;
begin
  if p_dev !~ '^[0-9a-f]{24}$' then return; end if;
  insert into public.menbu_devices (day, dev) values (d, p_dev) on conflict do nothing;
  delete from public.menbu_devices where day < d - 56;
end; $function$;

revoke all on function public.menbu_device_hit(text) from public, anon, authenticated;
grant execute on function public.menbu_device_hit(text) to service_role;
