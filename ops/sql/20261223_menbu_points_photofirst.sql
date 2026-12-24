-- 麺部マップ：その店の最初の1枚の上乗せ2ポイント（source='photofirst'）を記録できるようにし、過去の分を足す（2026-12-23 適用済み）
-- 戻し方: delete from public.menbu_points where source='photofirst'; のあと、決まりを rsvp・visit・photo だけに戻す
alter table public.menbu_points drop constraint menbu_points_source_check;
alter table public.menbu_points add constraint menbu_points_source_check check (source = any (array['rsvp'::text, 'visit'::text, 'photo'::text, 'photofirst'::text]));
insert into public.menbu_points (name, source, ref, points, created_at)
select f.name, 'photofirst', f.shop_key, 2, f.created_at
from (select distinct on (shop_key) shop_key, name, created_at from public.menbu_photos order by shop_key, id) f
on conflict (name, source, ref) do nothing;
