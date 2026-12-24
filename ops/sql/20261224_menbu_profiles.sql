-- 麺部マップ：ランキングの名前から開くプロフィール（写真と質問の答え。どちらも本人が任意で入れる）
-- 追加だけの変更。今ある表と記録には触らない。
-- 戻し方: drop table public.menbu_profiles;（写真は公開バケット menbu-photos の profile/ の下。先に消す）
create table if not exists public.menbu_profiles (
  line_key text primary key check (line_key ~ '^[0-9a-f]{24}$'),       -- 持ち主。LINEの利用者IDを元に戻せない形にした値（menbu_line_links と同じ）
  name_key text not null unique check (char_length(name_key) between 1 and 60), -- 書き方をそろえたお名前。1つの名前に1人だけ
  photo text check (photo ~ '^profile/[0-9a-f-]{36}\.jpg$'),           -- バケットの中の場所。写真なしは null
  answers text[] not null default '{}' check (cardinality(answers) <= 6 and char_length(array_to_string(answers, '')) <= 240),
  hidden boolean not null default false,       -- 知らせがあって隠している。運営が戻すまで、写真と答えを出さない
  locked boolean not null default false,       -- 運営が編集を止めた
  reported_at timestamptz,
  reported_by text,                            -- 知らせた人（LINEの利用者IDを元に戻せない形にした値）
  cleared_at timestamptz,                      -- 運営が確かめて問題なしとした日時。そのあと変わっていなければ、知らせがあっても隠さない
  edit_day date,
  edits integer not null default 0,            -- その日に保存した回数（1日20回まで）
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists menbu_profiles_reported_by on public.menbu_profiles (reported_by, reported_at);
alter table public.menbu_profiles enable row level security; -- 方針なし＝公開の鍵からは読めない・書けない（受け口の service_role だけ）
revoke all on table public.menbu_profiles from public, anon, authenticated;
