-- 麺部の日程調整（幹事AI・第1段階）。既存の表には触れない、追加だけの変更。
-- 戻し方: drop table public.menbu_poll_votes; drop table public.menbu_polls;
create table public.menbu_polls(
  id bigint generated always as identity primary key,
  title text not null check (char_length(title) between 1 and 40),
  note text not null default '' check (char_length(note) <= 200),
  days date[] not null check (cardinality(days) between 1 and 12),
  deadline date not null,
  admin_hash text not null check (admin_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'open' check (status in ('open','decided')),
  decided_day date,
  meetup_id bigint references public.menbu_meetups(id) on delete set null,
  ip_hash text not null default '',
  created_at timestamptz not null default now()
);
create table public.menbu_poll_votes(
  poll_id bigint not null references public.menbu_polls(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  marks jsonb not null,
  ip_hash text not null default '',
  updated_at timestamptz not null default now(),
  primary key (poll_id, name)
);
create index menbu_polls_ip_created on public.menbu_polls(ip_hash, created_at);
-- 受け口（service_role）だけが読み書きする。ページからは直接読めない
alter table public.menbu_polls enable row level security;
alter table public.menbu_poll_votes enable row level security;
revoke all on public.menbu_polls, public.menbu_poll_votes from anon, authenticated;
