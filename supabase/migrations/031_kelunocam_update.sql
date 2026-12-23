-- ============================================
-- Migration: 031_kelunocam_update
-- Manifest auto update KelunoCam (Android) + hosting APK di Supabase Storage.
--
-- - GET /kelunocam-update.json dibaca publik (anon) oleh aplikasi Android.
-- - Hanya admin yang boleh mengubah metadata & upload APK.
-- - APK disimpan di bucket public `kelunocam`, dibatasi 200 MB.
--
-- Jalankan di Supabase Dashboard -> SQL Editor.
-- ============================================

create table if not exists public.kelunocam_update (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default true,
  version_code bigint not null check (version_code between 1 and 2147483647),
  version_name text not null check (char_length(btrim(version_name)) between 1 and 64),
  release_notes text not null default '' check (char_length(release_notes) <= 4000),
  apk_path text,
  apk_size_bytes bigint check (apk_size_bytes is null or apk_size_bytes > 0),
  sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  release_url text check (release_url is null or char_length(release_url) <= 500),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

drop trigger if exists trg_kelunocam_update_updated on public.kelunocam_update;
create trigger trg_kelunocam_update_updated
  before update on public.kelunocam_update
  for each row execute procedure public.set_updated_at();

alter table public.kelunocam_update enable row level security;

-- 1. Manifest publik: siapa pun (termasuk anon) boleh membaca baris update.
drop policy if exists "kelunocam_update_public_read" on public.kelunocam_update;
create policy "kelunocam_update_public_read" on public.kelunocam_update
  for select
  to anon, authenticated
  using (true);

-- 2. Hanya admin aktif yang boleh insert/update/delete.
drop policy if exists "kelunocam_update_admin_write" on public.kelunocam_update;
create policy "kelunocam_update_admin_write" on public.kelunocam_update
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

revoke all on table public.kelunocam_update from public;
grant select on table public.kelunocam_update to anon, authenticated;
grant insert, update, delete on table public.kelunocam_update to authenticated;

-- ============================================
-- Storage bucket: kelunocam (public read, admin write)
-- ============================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'kelunocam',
  'kelunocam',
  true,
  209715200,
  array['application/vnd.android.package-archive', 'application/octet-stream', 'application/zip']
)
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "kelunocam_storage_public_read" on storage.objects;
create policy "kelunocam_storage_public_read" on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'kelunocam');

drop policy if exists "kelunocam_storage_admin_insert" on storage.objects;
create policy "kelunocam_storage_admin_insert" on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'kelunocam' and public.is_admin());

drop policy if exists "kelunocam_storage_admin_update" on storage.objects;
create policy "kelunocam_storage_admin_update" on storage.objects
  for update
  to authenticated
  using (bucket_id = 'kelunocam' and public.is_admin())
  with check (bucket_id = 'kelunocam' and public.is_admin());

drop policy if exists "kelunocam_storage_admin_delete" on storage.objects;
create policy "kelunocam_storage_admin_delete" on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'kelunocam' and public.is_admin());
