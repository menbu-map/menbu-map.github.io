-- 毎週月曜の1行報告に使う数字（前の週：月曜〜日曜、日本時間）
with wk as (select ((now() at time zone 'Asia/Tokyo')::date - extract(isodow from (now() at time zone 'Asia/Tokyo'))::int - 6) as s)
select
  wk.s as week_start,
  (select count(distinct dev) from menbu_devices v where v.day between wk.s and wk.s+6) as users,          -- 週に1回以上開いたスマホの数
  (select round(count(*)::numeric / nullif(count(distinct dev),0), 1) from menbu_devices v where v.day between wk.s and wk.s+6) as days_per_user, -- 1人あたりの利用日数
  (select coalesce(sum(count),0) from menbu_events e where e.ev='visit' and e.day between wk.s and wk.s+6) as opens, -- 開いた回数
  (select count(*) from menbu_photos p where (p.created_at at time zone 'Asia/Tokyo')::date between wk.s and wk.s+6) as photos,
  (select count(*) from menbu_points p where p.source='visit' and (p.created_at at time zone 'Asia/Tokyo')::date between wk.s and wk.s+6) as named_visits,
  (select count(distinct name) from (select name, created_at from menbu_points union all select name, created_at from menbu_photos) x where (x.created_at at time zone 'Asia/Tokyo')::date between wk.s and wk.s+6) as posters
from wk;
