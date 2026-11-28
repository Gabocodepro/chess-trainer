-- ============================================================================
-- ChessRecall — Esquema SQL para Supabase (PostgreSQL + Row Level Security)
-- ============================================================================
-- Ejecuta este script completo en: Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

-- 1. Tabla de Cursos / Repertorios
create table if not exists public.courses (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  color text not null check (color in ('white', 'black')),
  chapter_ids jsonb not null default '[]'::jsonb,
  created_at bigint not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 2. Tabla de Capítulos (incluye árbol PGN estilo ChessBase y subvariantes sin SRS)
create table if not exists public.chapters (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id text not null,
  chapter_index integer not null default 0,
  title text not null,
  headers jsonb not null default '{}'::jsonb,
  start_fen text not null,
  intro_comment text not null default '',
  line_ids jsonb not null default '[]'::jsonb,
  sub_variations jsonb not null default '[]'::jsonb,
  move_tree jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, course_id) references public.courses(user_id, id) on delete cascade
);

-- 3. Tabla de Líneas Entrenables (Línea principal + Variantes con SRS independiente por color)
create table if not exists public.trainable_lines (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id text not null,
  chapter_id text not null,
  title text not null,
  branch_label text not null,
  is_main_line boolean not null default false,
  start_fen text not null,
  intro_comment text not null default '',
  moves jsonb not null default '[]'::jsonb,
  srs jsonb not null,
  srs_by_color jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, course_id) references public.courses(user_id, id) on delete cascade,
  foreign key (user_id, chapter_id) references public.chapters(user_id, id) on delete cascade
);

-- 4. Historial de Repasos y Aprendizaje
create table if not exists public.review_history (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  line_id text not null,
  course_id text not null,
  color text,
  reviewed_at bigint not null,
  mode text not null check (mode in ('learn', 'review')),
  mistakes integer not null default 0,
  used_reveal boolean not null default false,
  moves_played integer not null default 0,
  passed boolean not null default true,
  primary key (user_id, id)
);

-- 5. Preferencias del Usuario (tema, sonido, tamaño del tablero)
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  muted boolean not null default false,
  auto_reply_delay_ms integer not null default 420,
  board_theme text not null default 'slate',
  show_coordinates boolean not null default true,
  board_size_px integer not null default 540,
  updated_at timestamptz not null default now()
);

-- Índices para consultas rápidas por usuario y curso
create index if not exists idx_courses_user on public.courses (user_id);
create index if not exists idx_chapters_user_course on public.chapters (user_id, course_id);
create index if not exists idx_lines_user_course on public.trainable_lines (user_id, course_id);
create index if not exists idx_history_user_time on public.review_history (user_id, reviewed_at desc);

-- ============================================================================
-- Row Level Security (RLS): cada usuario solo puede ver/modificar sus datos
-- ============================================================================
alter table public.courses enable row level security;
alter table public.chapters enable row level security;
alter table public.trainable_lines enable row level security;
alter table public.review_history enable row level security;
alter table public.user_settings enable row level security;

drop policy if exists "courses_owner_all" on public.courses;
create policy "courses_owner_all" on public.courses
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "chapters_owner_all" on public.chapters;
create policy "chapters_owner_all" on public.chapters
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "lines_owner_all" on public.trainable_lines;
create policy "lines_owner_all" on public.trainable_lines
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "history_owner_all" on public.review_history;
create policy "history_owner_all" on public.review_history
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "settings_owner_all" on public.user_settings;
create policy "settings_owner_all" on public.user_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
