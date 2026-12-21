-- ============================================
-- Migration 030: Per-role widget permission defaults
--
-- Melengkapi RBAC widget (022) yang sebelumnya hanya punya default global
-- per role di kode (user: semua boleh, guest: tidak ada, admin: semua).
--
-- Dengan migration ini admin bisa mengatur DEFAULT widget per role:
-- - Tidak ada baris untuk (role, widget_key) = pakai fallback kode
--   DEFAULT_WIDGET_ACCESS_BY_ROLE (user/admin: true, guest: false).
-- - Override per user (public.user_widget_permissions) tetap menang atas
--   default role.
-- - Role admin selalu semua widget dan tidak bisa disimpan di sini
--   (mencegah lockout).
-- - Hanya admin yang bisa menulis, lewat RPC SECURITY DEFINER + audit log.
--
-- Katalog widget ada di FRONTEND/lib/auth/widgets.ts.
-- ============================================

-- 1. TABEL ------------------------------------------------------

create table if not exists public.role_widget_permissions (
  role public.app_role not null,
  widget_key text not null,
  allowed boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (role, widget_key),
  constraint role_widget_permissions_key_format
    check (widget_key ~ '^[a-z0-9][a-z0-9-]{0,39}$')
);

-- PK (role, widget_key) sudah meng-cover lookup per role.

-- 2. RLS --------------------------------------------------------
-- User hanya membaca default untuk role miliknya sendiri (dipakai client
-- RoleProvider & proxy untuk menyembunyikan/menolak widget).
-- Insert/update/delete hanya via RPC admin.

alter table public.role_widget_permissions enable row level security;

drop policy if exists "role_widget_permissions_select_own_role"
  on public.role_widget_permissions;
create policy "role_widget_permissions_select_own_role"
  on public.role_widget_permissions
  for select using (role = public.auth_role());

revoke all on table public.role_widget_permissions from anon;
revoke all on table public.role_widget_permissions from authenticated;
grant select on table public.role_widget_permissions to authenticated;
grant all on table public.role_widget_permissions to service_role;

-- 3. ADMIN RPC: BACA SEMUA DEFAULT ROLE -------------------------

create or replace function public.admin_get_role_widget_permissions()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_roles jsonb;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak: khusus admin' using errcode = '42501';
  end if;

  select coalesce(jsonb_object_agg(role_key, perms), '{}'::jsonb)
  into v_roles
  from (
    select role::text as role_key,
           jsonb_object_agg(widget_key, allowed) as perms
    from public.role_widget_permissions
    group by role
  ) t;

  return jsonb_build_object('roles', v_roles);
end;
$$;

revoke all on function public.admin_get_role_widget_permissions() from public;
grant execute on function public.admin_get_role_widget_permissions()
  to authenticated, service_role;

-- 4. ADMIN RPC: SIMPAN DEFAULT WIDGET SATU ROLE -----------------
-- Mengganti seluruh default role dengan p_permissions.
-- Frontend mengirim semua key katalog (true/false), jadi widget yang
-- "tidak boleh" tersimpan eksplisit sebagai allowed=false.

create or replace function public.admin_set_role_widget_permissions(
  p_role text,
  p_permissions jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.app_role;
  v_old jsonb;
  v_rec record;
  v_count int := 0;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak: khusus admin' using errcode = '42501';
  end if;

  if p_role is null or trim(p_role) = '' then
    raise exception 'Role wajib diisi';
  end if;

  v_role := lower(trim(p_role))::public.app_role;

  if v_role = 'admin'::public.app_role then
    raise exception 'Admin selalu punya akses semua widget';
  end if;

  if p_permissions is null or jsonb_typeof(p_permissions) <> 'object' then
    raise exception 'Format permission widget tidak valid';
  end if;

  for v_rec in select key, value from jsonb_each(p_permissions) loop
    if v_rec.key !~ '^[a-z0-9][a-z0-9-]{0,39}$' then
      raise exception 'Widget key tidak valid: %', v_rec.key;
    end if;
    if jsonb_typeof(v_rec.value) <> 'boolean' then
      raise exception 'Nilai permission widget harus boolean';
    end if;
  end loop;

  select coalesce(jsonb_object_agg(widget_key, allowed), '{}'::jsonb)
  into v_old
  from public.role_widget_permissions
  where role = v_role;

  delete from public.role_widget_permissions where role = v_role;

  for v_rec in select key, value from jsonb_each(p_permissions) loop
    insert into public.role_widget_permissions(
      role, widget_key, allowed, updated_by
    )
    values (
      v_role,
      v_rec.key,
      (v_rec.value #>> '{}')::boolean,
      auth.uid()
    );

    v_count := v_count + 1;
  end loop;

  perform public.log_admin_action(
    'role_widget.set',
    null,
    v_role::text,
    v_old,
    p_permissions,
    null,
    gen_random_uuid()
  );

  return jsonb_build_object('role', v_role::text, 'count', v_count);
end;
$$;

revoke all on function public.admin_set_role_widget_permissions(text, jsonb)
  from public;
grant execute on function public.admin_set_role_widget_permissions(text, jsonb)
  to authenticated, service_role;

-- 5. ADMIN RPC: RESET DEFAULT WIDGET SATU ROLE ------------------
-- Menghapus semua baris role tersebut sehingga kembali ke fallback kode.

create or replace function public.admin_reset_role_widget_permissions(
  p_role text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.app_role;
  v_old jsonb;
  v_deleted int := 0;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak: khusus admin' using errcode = '42501';
  end if;

  if p_role is null or trim(p_role) = '' then
    raise exception 'Role wajib diisi';
  end if;

  v_role := lower(trim(p_role))::public.app_role;

  if v_role = 'admin'::public.app_role then
    raise exception 'Admin selalu punya akses semua widget';
  end if;

  select coalesce(jsonb_object_agg(widget_key, allowed), '{}'::jsonb)
  into v_old
  from public.role_widget_permissions
  where role = v_role;

  delete from public.role_widget_permissions where role = v_role;
  get diagnostics v_deleted = row_count;

  perform public.log_admin_action(
    'role_widget.reset',
    null,
    v_role::text,
    v_old,
    '{}'::jsonb,
    null,
    gen_random_uuid()
  );

  return jsonb_build_object('role', v_role::text, 'deleted', v_deleted);
end;
$$;

revoke all on function public.admin_reset_role_widget_permissions(text)
  from public;
grant execute on function public.admin_reset_role_widget_permissions(text)
  to authenticated, service_role;
