-- ============================================
-- Migration: 033_kelunocam_settings
-- Sinkronisasi pengaturan aplikasi KelunoCam ke akun Keluno.
-- Satu baris per user (keyed by user_id), berisi snapshot JSON
-- SettingsBackup dari aplikasi (encoder, overlay, HUD, custom overlay,
-- automation, dan stream target).
--
-- Akses:
--   - Web (login Supabase): RLS auth.uid() = user_id
--   - Aplikasi Android: RPC private-key (tanpa login Supabase)
--
-- CATATAN KEAMANAN:
-- Payload berisi stream key & passphrase SRT dalam teks biasa.
-- Tabel ini hanya bisa dibaca oleh pemilik akun / pemegang private key.
--
-- Jalankan di Supabase Dashboard -> SQL Editor -> Paste & Run.
-- ============================================

create table if not exists public.kelunocam_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  schema_version integer not null default 1,
  app_version text not null default '',
  device_name text not null default '',
  destination_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.kelunocam_settings enable row level security;

drop policy if exists "kelunocam_settings_owner" on public.kelunocam_settings;
create policy "kelunocam_settings_owner" on public.kelunocam_settings
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

revoke all on public.kelunocam_settings from anon;
grant select, insert, update, delete on public.kelunocam_settings to authenticated;

drop trigger if exists trg_kelunocam_settings_updated on public.kelunocam_settings;
create trigger trg_kelunocam_settings_updated
  before update on public.kelunocam_settings
  for each row execute procedure public.set_updated_at();

-- Upsert via private_key (dipakai backend / aplikasi Android, tanpa login)
create or replace function public.upsert_kelunocam_settings_by_private_key(
  p_key text,
  p_payload jsonb,
  p_schema_version integer default 1,
  p_app_version text default '',
  p_device_name text default ''
) returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.get_user_id_by_private_key(p_key);
  v_updated_at timestamptz;
  v_destinations integer := 0;
begin
  if uid is null then
    raise exception 'Private key tidak valid';
  end if;

  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Payload pengaturan tidak valid';
  end if;

  if pg_column_size(p_payload) > 524288 then
    raise exception 'Payload pengaturan terlalu besar (maks 512 KB)';
  end if;

  if jsonb_typeof(p_payload->'destinations') = 'array' then
    v_destinations := jsonb_array_length(p_payload->'destinations');
  end if;

  insert into public.kelunocam_settings (
    user_id, payload, schema_version, app_version, device_name, destination_count, updated_at
  )
  values (
    uid,
    p_payload,
    greatest(1, least(coalesce(p_schema_version, 1), 100)),
    left(coalesce(p_app_version, ''), 64),
    left(coalesce(p_device_name, ''), 64),
    least(v_destinations, 1000),
    now()
  )
  on conflict (user_id) do update set
    payload = excluded.payload,
    schema_version = excluded.schema_version,
    app_version = excluded.app_version,
    device_name = excluded.device_name,
    destination_count = excluded.destination_count,
    updated_at = now()
  returning updated_at into v_updated_at;

  return json_build_object('ok', true, 'updated_at', v_updated_at);
end;
$$;

revoke all on function public.upsert_kelunocam_settings_by_private_key(text, jsonb, integer, text, text) from public;
grant execute on function public.upsert_kelunocam_settings_by_private_key(text, jsonb, integer, text, text) to anon, authenticated;

-- Ambil pengaturan milik pemilik private key
create or replace function public.get_kelunocam_settings_by_private_key(p_key text)
returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.get_user_id_by_private_key(p_key);
  result json;
begin
  if uid is null then
    raise exception 'Private key tidak valid';
  end if;

  select json_build_object(
    'user_id', s.user_id,
    'payload', s.payload,
    'schema_version', s.schema_version,
    'app_version', s.app_version,
    'device_name', s.device_name,
    'destination_count', s.destination_count,
    'created_at', s.created_at,
    'updated_at', s.updated_at
  )
  into result
  from public.kelunocam_settings s
  where s.user_id = uid;

  return result;
end;
$$;

revoke all on function public.get_kelunocam_settings_by_private_key(text) from public;
grant execute on function public.get_kelunocam_settings_by_private_key(text) to anon, authenticated;

-- Hapus pengaturan cloud milik pemilik private key
create or replace function public.delete_kelunocam_settings_by_private_key(p_key text)
returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.get_user_id_by_private_key(p_key);
begin
  if uid is null then
    raise exception 'Private key tidak valid';
  end if;

  delete from public.kelunocam_settings where user_id = uid;
  return json_build_object('ok', true);
end;
$$;

revoke all on function public.delete_kelunocam_settings_by_private_key(text) from public;
grant execute on function public.delete_kelunocam_settings_by_private_key(text) to anon, authenticated;
