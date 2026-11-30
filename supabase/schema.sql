-- =====================================================================
--  나우리교육컨설팅(nowre.live) — Supabase 데이터베이스 설정
-- ---------------------------------------------------------------------
--  Supabase 대시보드 > 왼쪽 메뉴 [SQL Editor] > New query 에 이 파일 전체를
--  붙여넣고 [Run] 을 한 번 누르면 아래 테이블·보안정책·실시간 설정이 모두
--  만들어집니다. (여러 번 실행해도 안전하도록 작성되어 있습니다.)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) 교육 실적 (cases)
-- ---------------------------------------------------------------------
create table if not exists public.cases (
  id              text primary key,
  title           text not null,
  institution     text not null,
  category        text not null default 'FRESHMEN',
  image           text,
  satisfaction    numeric not null default 4.8,
  target          text,
  duration        text,
  highlights      jsonb not null default '[]'::jsonb,
  feedback        text,
  feedback_author text,
  schedule        jsonb not null default '[]'::jsonb,
  blog_url        text,
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2) 견적 문의 (inquiries)
-- ---------------------------------------------------------------------
create table if not exists public.inquiries (
  id                 text primary key,
  institution_name   text not null,
  applicant_name     text not null,
  phone              text,
  email              text,
  target             text,
  estimated_count    integer default 0,
  message            text,
  status             text not null default 'pending',
  assigned_consultant text,
  notes              text,
  created_at         timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3) 랜딩페이지 상단 통계 지표 (site_stats) — 단일 행
-- ---------------------------------------------------------------------
create table if not exists public.site_stats (
  id                text primary key default 'main',
  curriculum_count  text,
  career_years      text,
  partnership_count text,
  lecture_count     text,
  student_count     text,
  updated_at        timestamptz not null default now()
);

-- 기본 통계 값 1행 삽입(이미 있으면 그대로 둠)
insert into public.site_stats (id, curriculum_count, career_years, partnership_count, lecture_count, student_count)
values ('main', '14', '15+', '100+', '500+', '20,000+')
on conflict (id) do nothing;

-- =====================================================================
--  보안 정책 (RLS: Row Level Security)
--  - 실적/통계: 누구나 "읽기" 가능, "수정" 은 로그인한 관리자만
--  - 문의: 누구나 "접수(쓰기)" 가능, "열람/삭제" 는 로그인한 관리자만
-- =====================================================================
alter table public.cases       enable row level security;
alter table public.inquiries   enable row level security;
alter table public.site_stats  enable row level security;

-- --- cases ---
drop policy if exists "cases_public_read"  on public.cases;
drop policy if exists "cases_admin_write"  on public.cases;
create policy "cases_public_read" on public.cases
  for select using (true);
create policy "cases_admin_write" on public.cases
  for all to authenticated using (true) with check (true);

-- --- inquiries ---
drop policy if exists "inquiries_public_insert" on public.inquiries;
drop policy if exists "inquiries_admin_read"    on public.inquiries;
drop policy if exists "inquiries_admin_update"  on public.inquiries;
drop policy if exists "inquiries_admin_delete"  on public.inquiries;
create policy "inquiries_public_insert" on public.inquiries
  for insert to anon, authenticated with check (true);
create policy "inquiries_admin_read" on public.inquiries
  for select to authenticated using (true);
create policy "inquiries_admin_update" on public.inquiries
  for update to authenticated using (true) with check (true);
create policy "inquiries_admin_delete" on public.inquiries
  for delete to authenticated using (true);

-- --- site_stats ---
drop policy if exists "stats_public_read" on public.site_stats;
drop policy if exists "stats_admin_write" on public.site_stats;
create policy "stats_public_read" on public.site_stats
  for select using (true);
create policy "stats_admin_write" on public.site_stats
  for all to authenticated using (true) with check (true);

-- =====================================================================
--  실시간(Realtime) — cases / site_stats 변경을 방문자 화면에 즉시 반영
--  (이미 추가돼 있어도 오류 없이 넘어가도록 처리)
-- =====================================================================
do $$
begin
  begin
    alter publication supabase_realtime add table public.cases;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.site_stats;
  exception when duplicate_object then null;
  end;
end $$;
