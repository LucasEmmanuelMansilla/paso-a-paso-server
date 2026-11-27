-- Asistente que conversa antes de pausar el bloqueo (spec de la app,
-- docs/features/agent). Sin cuentas: cada fila se asocia a un id aleatorio
-- de la instalación. Solo se guardan mensajes y resultado (D-20); el
-- contexto (pasos, minutos, apps, horario) no tiene columnas a propósito.
-- Las tablas solo las usa el servidor con la service role.

create table public.pause_chat_conversations (
  id uuid primary key,
  installation_id uuid not null,
  created_at timestamptz not null default now(),
  -- null = abandonada o sin resultado informado.
  outcome text check (
    outcome is null
    or outcome in (
      'urgent',
      'pause_anyway',
      'alternative_minutes',
      'alternative_walk',
      'short_pause_5',
      'short_pause_10'
    )
  )
);

create index pause_chat_conversations_installation_idx
  on public.pause_chat_conversations (installation_id);

create table public.pause_chat_messages (
  id uuid primary key,
  seq bigint generated always as identity,
  conversation_id uuid not null
    references public.pause_chat_conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  text text not null,
  created_at timestamptz not null default now(),
  reported boolean not null default false,
  reported_at timestamptz
);

create index pause_chat_messages_conversation_idx
  on public.pause_chat_messages (conversation_id, seq);
create index pause_chat_messages_reported_idx
  on public.pause_chat_messages (reported) where reported;

-- Contadores de límites por ventana de una hora. La clave de IP va resumida (sha256).
create table public.pause_chat_rate_limits (
  key text not null,
  window_start bigint not null,
  count integer not null,
  primary key (key, window_start)
);

-- Con RLS activo y sin políticas, anon y authenticated no ven nada.
alter table public.pause_chat_conversations enable row level security;
alter table public.pause_chat_messages enable row level security;
alter table public.pause_chat_rate_limits enable row level security;

revoke all on table public.pause_chat_conversations from anon, authenticated;
revoke all on table public.pause_chat_messages from anon, authenticated;
revoke all on table public.pause_chat_rate_limits from anon, authenticated;

-- Guarda un turno: crea la conversación si no existe y los dos mensajes, en
-- una sola transacción. Devuelve el id de la respuesta del agente.
create or replace function public.pause_chat_save_turn(
  p_conversation_id uuid,
  p_installation_id uuid,
  p_user_text text,
  p_reply text,
  p_now timestamptz
) returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_reply_id uuid := gen_random_uuid();
begin
  insert into pause_chat_conversations (id, installation_id, created_at)
  values (p_conversation_id, p_installation_id, p_now)
  on conflict (id) do nothing;

  if not exists (
    select 1 from pause_chat_conversations
    where id = p_conversation_id and installation_id = p_installation_id
  ) then
    raise exception 'conversation belongs to another installation';
  end if;

  insert into pause_chat_messages (id, conversation_id, role, text, created_at)
  values (gen_random_uuid(), p_conversation_id, 'user', p_user_text, p_now);
  insert into pause_chat_messages (id, conversation_id, role, text, created_at)
  values (v_reply_id, p_conversation_id, 'assistant', p_reply, p_now);

  return v_reply_id;
end;
$$;

-- Marca para revisión una respuesta del agente de esa instalación (RF-14).
create or replace function public.pause_chat_report_message(
  p_installation_id uuid,
  p_message_id uuid,
  p_now timestamptz
) returns boolean
language plpgsql
set search_path = public
as $$
declare
  v_count integer;
begin
  update pause_chat_messages m
  set reported = true, reported_at = p_now
  from pause_chat_conversations c
  where m.id = p_message_id
    and m.role = 'assistant'
    and c.id = m.conversation_id
    and c.installation_id = p_installation_id;
  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$$;

-- Suma uno al contador y limpia ventanas de más de 24 horas.
create or replace function public.pause_chat_hit_rate(
  p_key text,
  p_window_start bigint
) returns integer
language plpgsql
set search_path = public
as $$
declare
  v_count integer;
begin
  insert into pause_chat_rate_limits (key, window_start, count)
  values (p_key, p_window_start, 1)
  on conflict (key, window_start)
  do update set count = pause_chat_rate_limits.count + 1
  returning count into v_count;

  delete from pause_chat_rate_limits where window_start < p_window_start - 24;
  return v_count;
end;
$$;

revoke all on function public.pause_chat_save_turn(uuid, uuid, text, text, timestamptz)
  from public, anon, authenticated;
revoke all on function public.pause_chat_report_message(uuid, uuid, timestamptz)
  from public, anon, authenticated;
revoke all on function public.pause_chat_hit_rate(text, bigint)
  from public, anon, authenticated;
grant execute on function public.pause_chat_save_turn(uuid, uuid, text, text, timestamptz)
  to service_role;
grant execute on function public.pause_chat_report_message(uuid, uuid, timestamptz)
  to service_role;
grant execute on function public.pause_chat_hit_rate(text, bigint)
  to service_role;

-- Que PostgREST vea las funciones nuevas sin esperar a que recargue solo.
notify pgrst, 'reload schema';
