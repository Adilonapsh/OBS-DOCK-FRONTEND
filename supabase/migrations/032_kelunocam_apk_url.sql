-- ============================================
-- Migration: 032_kelunocam_apk_url
-- URL APK eksternal (mis. aset GitHub Release) untuk APK yang melebihi
-- batas 200 MB Supabase Storage. Bila terisi, manifest memakai URL ini
-- sebagai apkUrl dan frontend tidak memerlukan file di bucket kelunocam.
--
-- Jalankan di Supabase Dashboard -> SQL Editor.
-- ============================================

alter table public.kelunocam_update
  add column if not exists apk_url text;

alter table public.kelunocam_update
  drop constraint if exists kelunocam_update_apk_url_check;

alter table public.kelunocam_update
  add constraint kelunocam_update_apk_url_check
  check (
    apk_url is null
    or (
      char_length(apk_url) between 1 and 2000
      and apk_url ~* '^https?://'
    )
  );
