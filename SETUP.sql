-- =====================================================
-- SETUP de Supabase para "pichi" — trivia en vivo
-- Correr en: Supabase Dashboard > SQL Editor > New Query
-- Idempotente.
-- =====================================================

-- ===== 1) PROFILES (hosts) =====
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  email text,
  created_at timestamptz default now()
);

alter table profiles enable row level security;

drop policy if exists "profiles readable by authenticated" on profiles;
create policy "profiles readable by authenticated" on profiles
  for select to authenticated using (true);

drop policy if exists "users update own profile" on profiles;
create policy "users update own profile" on profiles
  for update to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);

-- Auto-crear profile al registrarse
create or replace function handle_new_user() returns trigger as $$
begin
  insert into public.profiles (id, display_name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    new.email
  )
  on conflict (id) do nothing;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ===== 2) QUIZZES (plantillas reutilizables) =====
create table if not exists quizzes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete cascade not null,
  title text not null,
  description text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table quizzes enable row level security;

drop policy if exists "owner read quizzes" on quizzes;
create policy "owner read quizzes" on quizzes
  for select to authenticated using (owner_id = auth.uid());

drop policy if exists "owner insert quizzes" on quizzes;
create policy "owner insert quizzes" on quizzes
  for insert to authenticated with check (owner_id = auth.uid());

drop policy if exists "owner update quizzes" on quizzes;
create policy "owner update quizzes" on quizzes
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "owner delete quizzes" on quizzes;
create policy "owner delete quizzes" on quizzes
  for delete to authenticated using (owner_id = auth.uid());

-- ===== 3) QUESTIONS =====
create table if not exists questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid references quizzes(id) on delete cascade not null,
  order_index int not null,
  prompt text not null,
  options jsonb not null,            -- array de strings, ej ["A","B","C","D"]
  correct_index int not null,
  time_seconds int default 20,
  created_at timestamptz default now()
);

create index if not exists questions_quiz_idx on questions(quiz_id, order_index);

alter table questions enable row level security;

drop policy if exists "owner manages questions" on questions;
create policy "owner manages questions" on questions
  for all to authenticated
  using (exists (select 1 from quizzes q where q.id = quiz_id and q.owner_id = auth.uid()))
  with check (exists (select 1 from quizzes q where q.id = quiz_id and q.owner_id = auth.uid()));

-- Las preguntas son visibles cuando hay una partida activa con ese quiz
-- (los players las leen via RPC, no directamente — ver sección 8).

-- ===== 4) GAMES (sesiones en vivo) =====
create table if not exists games (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid references quizzes(id) on delete cascade not null,
  host_id uuid references auth.users(id) on delete cascade not null,
  pin text not null unique,
  status text not null default 'lobby' check (status in ('lobby','question','reveal','finished')),
  mode text not null default 'classic' check (mode in ('classic','self')),
  current_index int default -1,
  question_started_at timestamptz,
  created_at timestamptz default now()
);

create index if not exists games_pin_idx on games(pin) where status != 'finished';

alter table games enable row level security;

-- Cualquiera puede leer un game por PIN (necesario para joins anónimos)
drop policy if exists "public read games" on games;
create policy "public read games" on games
  for select to anon, authenticated using (true);

drop policy if exists "host insert games" on games;
create policy "host insert games" on games
  for insert to authenticated with check (host_id = auth.uid());

drop policy if exists "host update games" on games;
create policy "host update games" on games
  for update to authenticated using (host_id = auth.uid()) with check (host_id = auth.uid());

drop policy if exists "host delete games" on games;
create policy "host delete games" on games
  for delete to authenticated using (host_id = auth.uid());

-- ===== 5) PLAYERS (jugadores anónimos por sesión) =====
create table if not exists players (
  id uuid primary key default gen_random_uuid(),
  game_id uuid references games(id) on delete cascade not null,
  nickname text not null,
  client_token text not null,        -- uuid en localStorage para reidentificar
  score int default 0,
  joined_at timestamptz default now(),
  unique (game_id, nickname)
);

create index if not exists players_game_idx on players(game_id);

alter table players enable row level security;

drop policy if exists "public read players" on players;
create policy "public read players" on players
  for select to anon, authenticated using (true);

-- Las inserciones van por RPC (join_game) para validar status='lobby' y nickname libre.

-- ===== 6) ANSWERS =====
create table if not exists answers (
  id uuid primary key default gen_random_uuid(),
  game_id uuid references games(id) on delete cascade not null,
  question_id uuid references questions(id) on delete cascade not null,
  player_id uuid references players(id) on delete cascade not null,
  choice_index int not null,
  ms_taken int,
  points int default 0,
  answered_at timestamptz default now(),
  unique (game_id, question_id, player_id)
);

create index if not exists answers_game_q_idx on answers(game_id, question_id);

alter table answers enable row level security;

drop policy if exists "public read answers" on answers;
create policy "public read answers" on answers
  for select to anon, authenticated using (true);

-- Las inserciones van por RPC (submit_answer) para validar tiempo y calcular puntos.

-- ===== 7) REALTIME =====
-- Habilitar realtime para games, players, answers
alter publication supabase_realtime add table games;
alter publication supabase_realtime add table players;
alter publication supabase_realtime add table answers;

-- ===== 8) RPC: join_game =====
-- Permite a un anónimo unirse a una partida en lobby con nickname + token.
create or replace function join_game(p_pin text, p_nickname text, p_token text)
returns players
language plpgsql
security definer
as $$
declare
  v_game games;
  v_player players;
begin
  select * into v_game from games where pin = p_pin and status = 'lobby' limit 1;
  if v_game is null then raise exception 'PIN inválido o partida ya empezó'; end if;

  -- Si ya existe player con ese token, devuelvo el mismo (rejoin)
  select * into v_player from players where game_id = v_game.id and client_token = p_token limit 1;
  if v_player is not null then return v_player; end if;

  -- nickname único por partida
  if exists (select 1 from players where game_id = v_game.id and lower(nickname) = lower(p_nickname)) then
    raise exception 'Ese nombre ya está en uso';
  end if;

  insert into players (game_id, nickname, client_token)
  values (v_game.id, p_nickname, p_token)
  returning * into v_player;

  return v_player;
end;
$$;

grant execute on function join_game(text, text, text) to anon, authenticated;

-- ===== 9) RPC: submit_answer =====
-- Calcula puntos en función de velocidad y si la respuesta es correcta.
create or replace function submit_answer(
  p_game_id uuid,
  p_question_id uuid,
  p_player_token text,
  p_choice_index int
) returns answers
language plpgsql
security definer
as $$
declare
  v_game games;
  v_q questions;
  v_player players;
  v_ms int;
  v_correct boolean;
  v_points int := 0;
  v_max_points int := 1000;
  v_ans answers;
begin
  select * into v_game from games where id = p_game_id;
  if v_game is null or v_game.status != 'question' then
    raise exception 'Partida no está en pregunta';
  end if;

  select * into v_q from questions where id = p_question_id and quiz_id = v_game.quiz_id;
  if v_q is null then raise exception 'Pregunta inválida'; end if;

  select * into v_player from players where game_id = p_game_id and client_token = p_player_token;
  if v_player is null then raise exception 'Player no encontrado'; end if;

  v_ms := greatest(0, extract(epoch from (now() - v_game.question_started_at)) * 1000)::int;
  v_correct := (p_choice_index = v_q.correct_index);

  -- Puntos: si es correcta, 500 fijo + hasta 500 por velocidad
  if v_correct then
    v_points := 500 + greatest(0, floor(500 * (1 - least(1, v_ms::float / (v_q.time_seconds * 1000)))))::int;
  end if;

  insert into answers (game_id, question_id, player_id, choice_index, ms_taken, points)
  values (p_game_id, p_question_id, v_player.id, p_choice_index, v_ms, v_points)
  on conflict (game_id, question_id, player_id) do nothing
  returning * into v_ans;

  -- Sumar al score acumulado
  if v_ans is not null then
    update players set score = score + v_points where id = v_player.id;
  end if;

  return v_ans;
end;
$$;

grant execute on function submit_answer(uuid, uuid, text, int) to anon, authenticated;

-- ===== 10) RPC: generate_pin =====
-- Genera un PIN de 6 dígitos único entre partidas no terminadas.
create or replace function generate_pin() returns text
language plpgsql as $$
declare
  v_pin text;
begin
  loop
    v_pin := lpad(floor(random() * 1000000)::text, 6, '0');
    exit when not exists (select 1 from games where pin = v_pin and status != 'finished');
  end loop;
  return v_pin;
end;
$$;

grant execute on function generate_pin() to authenticated;
