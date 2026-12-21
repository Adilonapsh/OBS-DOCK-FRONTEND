-- ============================================
-- SQL verification checks untuk migration 030.
-- Jalankan di Supabase SQL Editor SETELAH 030.
-- ============================================

do $$
begin
  -- 1. Tabel default widget per role
  if to_regclass('public.role_widget_permissions') is null then
    raise exception 'FAIL: tabel public.role_widget_permissions belum ada';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'role_widget_permissions'
      and policyname = 'role_widget_permissions_select_own_role'
  ) then
    raise exception 'FAIL: policy role_widget_permissions_select_own_role belum ada';
  end if;

  -- 2. RPC admin
  if to_regprocedure('public.admin_get_role_widget_permissions()') is null then
    raise exception 'FAIL: admin_get_role_widget_permissions() belum ada';
  end if;

  if to_regprocedure(
    'public.admin_set_role_widget_permissions(text, jsonb)'
  ) is null then
    raise exception 'FAIL: admin_set_role_widget_permissions() belum ada';
  end if;

  if to_regprocedure(
    'public.admin_reset_role_widget_permissions(text)'
  ) is null then
    raise exception 'FAIL: admin_reset_role_widget_permissions() belum ada';
  end if;

  -- 3. Anon tidak boleh membaca tabel
  if has_table_privilege('anon', 'public.role_widget_permissions', 'select') then
    raise exception 'FAIL: anon punya akses SELECT ke role_widget_permissions';
  end if;

  if has_table_privilege(
    'authenticated', 'public.role_widget_permissions', 'insert'
  ) then
    raise exception 'FAIL: authenticated bisa INSERT langsung ke role_widget_permissions';
  end if;
end
$$;
