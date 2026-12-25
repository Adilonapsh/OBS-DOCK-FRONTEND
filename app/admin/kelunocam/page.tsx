import type { Metadata } from 'next';
import { createClient } from '@/utils/supabase/server';
import { requirePermission } from '@/lib/auth/server';
import { PERMISSIONS } from '@/lib/auth';
import {
  isSafeApkObjectPath,
  KELUNOCAM_UPDATE_BUCKET,
  KELUNOCAM_UPDATE_ROW_ID,
  normalizeExternalApkUrl,
  type KelunocamUpdateRow,
} from '@/lib/kelunocamUpdate';
import KelunocamUpdateClient from './KelunocamUpdateClient';

export const metadata: Metadata = { title: 'KelunoCam Update' };

// Manifest bisa berubah kapan saja dari panel admin, jangan di-cache.
export const dynamic = 'force-dynamic';

async function isApkAvailable(
  supabase: Awaited<ReturnType<typeof createClient>>,
  apkPath: string | null | undefined
): Promise<boolean> {
  const path = apkPath?.trim();
  if (!path || !isSafeApkObjectPath(path)) return false;
  try {
    const { data } = await supabase.storage.from(KELUNOCAM_UPDATE_BUCKET).exists(path);
    return data === true;
  } catch {
    // Gagal verifikasi (bukan 404): anggap APK masih tersedia.
    return true;
  }
}

export default async function AdminKelunocamPage() {
  const context = await requirePermission(PERMISSIONS.ADMIN_ACCESS, {
    next: '/admin/kelunocam',
  });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('kelunocam_update')
    .select('*')
    .eq('id', KELUNOCAM_UPDATE_ROW_ID)
    .maybeSingle();

  const row = (data as KelunocamUpdateRow | null) ?? null;

  return (
    <KelunocamUpdateClient
      user={context.user}
      initialRow={row}
      initialApkAvailable={
        row
          ? Boolean(normalizeExternalApkUrl(row.apk_url)) ||
            (await isApkAvailable(supabase, row.apk_path))
          : false
      }
      initialError={error ? error.message : null}
    />
  );
}
