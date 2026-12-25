'use server';

import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/utils/supabase/server';
import { getAuthContext } from '@/lib/auth/server';
import { PERMISSIONS } from '@/lib/auth';
import {
  isValidVersionName,
  isSafeApkObjectPath,
  KELUNOCAM_MAX_APK_BYTES,
  KELUNOCAM_MAX_APK_URL_LENGTH,
  KELUNOCAM_UPDATE_BUCKET,
  KELUNOCAM_UPDATE_ROW_ID,
  type KelunocamUpdateRow,
} from '@/lib/kelunocamUpdate';

export type PublishKelunocamUpdateInput = {
  enabled: boolean;
  versionCode: number;
  versionName: string;
  releaseNotes: string;
  releaseUrl: string;
  /** Object path APK yang baru di-upload dari browser; null = pakai APK yang sudah ada. */
  apkPath: string | null;
  /** URL APK eksternal (mis. GitHub Release); kosongkan jika memakai upload Supabase. */
  apkUrl: string;
};

export type PublishKelunocamUpdateResult =
  | { ok: true; data: KelunocamUpdateRow }
  | { ok: false; error: string };

function friendlyDbError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('apk_url')) {
    return 'Kolom apk_url belum ada di tabel kelunocam_update. Jalankan migration 032_kelunocam_apk_url.sql di Supabase.';
  }
  if (lower.includes('kelunocam_update') && (lower.includes('does not exist') || lower.includes('schema cache'))) {
    return 'Tabel kelunocam_update belum ada. Jalankan migration 031_kelunocam_update.sql di Supabase.';
  }
  if (lower.includes('row-level security') || lower.includes('permission denied')) {
    return 'Akses ditolak. Hanya admin aktif yang boleh mempublikasikan update.';
  }
  return message;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Publikasi manifest update KelunoCam.
 *
 * File APK sudah di-upload langsung dari browser ke Supabase Storage (bucket
 * `kelunocam`) supaya tidak melewati batas body Server Action. Di sini file
 * diverifikasi (ukuran, signature ZIP, SHA-256), lalu metadata disimpan.
 */
export async function publishKelunocamUpdateAction(
  input: PublishKelunocamUpdateInput
): Promise<PublishKelunocamUpdateResult> {
  const context = await getAuthContext();
  if (!context || !context.can(PERMISSIONS.ADMIN_ACCESS)) {
    return { ok: false, error: 'Akses ditolak. Hanya admin yang bisa mempublikasikan update.' };
  }

  const enabled = input?.enabled === true;
  const versionCode = Number(input?.versionCode);
  if (!Number.isInteger(versionCode) || versionCode < 1 || versionCode > 2147483647) {
    return { ok: false, error: 'versionCode harus bilangan bulat 1 sampai 2147483647.' };
  }

  const versionName = typeof input?.versionName === 'string' ? input.versionName.trim() : '';
  if (!isValidVersionName(versionName)) {
    return { ok: false, error: 'versionName harus berupa angka versi, contoh 1.3.0.' };
  }

  const releaseNotes = typeof input?.releaseNotes === 'string' ? input.releaseNotes.trim() : '';
  if (releaseNotes.length > 4000) {
    return { ok: false, error: 'Catatan rilis maksimal 4000 karakter.' };
  }

  const releaseUrl = typeof input?.releaseUrl === 'string' ? input.releaseUrl.trim() : '';
  if (releaseUrl.length > 500 || (releaseUrl && !isHttpUrl(releaseUrl))) {
    return { ok: false, error: 'Release URL harus diawali http:// atau https:// (maks 500 karakter).' };
  }

  const externalApkUrl = typeof input?.apkUrl === 'string' ? input.apkUrl.trim() : '';
  if (
    externalApkUrl.length > KELUNOCAM_MAX_APK_URL_LENGTH ||
    (externalApkUrl && !isHttpUrl(externalApkUrl))
  ) {
    return {
      ok: false,
      error: `APK URL harus diawali http:// atau https:// (maks ${KELUNOCAM_MAX_APK_URL_LENGTH} karakter).`,
    };
  }

  const uploadedPath = input?.apkPath ? input.apkPath.trim() : null;
  if (uploadedPath !== null && !isSafeApkObjectPath(uploadedPath)) {
    return { ok: false, error: 'Nama file APK tidak valid.' };
  }
  if (uploadedPath && externalApkUrl) {
    return {
      ok: false,
      error: 'Pilih salah satu: upload file APK ke storage atau isi APK URL eksternal.',
    };
  }

  const supabase = await createClient();

  const { data: existing, error: existingError } = await supabase
    .from('kelunocam_update')
    .select('*')
    .eq('id', KELUNOCAM_UPDATE_ROW_ID)
    .maybeSingle();

  if (existingError) {
    return { ok: false, error: friendlyDbError(existingError.message) };
  }
  const previous = (existing as KelunocamUpdateRow | null) ?? null;

  let apkPath = previous?.apk_path ?? null;
  let apkSizeBytes = previous?.apk_size_bytes ?? null;
  let sha256 = previous?.sha256 ?? null;
  let apkUrl: string | null = externalApkUrl || null;

  if (externalApkUrl) {
    // APK eksternal (mis. GitHub Release) menggantikan file di Supabase Storage.
    apkPath = null;
    apkSizeBytes = null;
    sha256 = null;
    apkUrl = externalApkUrl;
  } else if (uploadedPath) {
    const { data: blob, error: downloadError } = await supabase.storage
      .from(KELUNOCAM_UPDATE_BUCKET)
      .download(uploadedPath);
    if (downloadError || !blob) {
      return {
        ok: false,
        error: 'File APK yang di-upload tidak ditemukan di storage. Coba upload ulang.',
      };
    }
    if (blob.size <= 0) {
      return { ok: false, error: 'File APK kosong.' };
    }
    if (blob.size > KELUNOCAM_MAX_APK_BYTES) {
      return { ok: false, error: 'Ukuran APK melebihi batas 200 MB.' };
    }

    const bytes = Buffer.from(await blob.arrayBuffer());
    // APK adalah arsip ZIP; local file header diawali "PK\x03\x04".
    if (
      bytes.length < 4 ||
      bytes[0] !== 0x50 ||
      bytes[1] !== 0x4b ||
      bytes[2] !== 0x03 ||
      bytes[3] !== 0x04
    ) {
      return { ok: false, error: 'File yang di-upload bukan APK yang valid.' };
    }

    apkPath = uploadedPath;
    apkSizeBytes = bytes.length;
    sha256 = createHash('sha256').update(bytes).digest('hex');
    apkUrl = null;
  }

  if (enabled && !apkPath && !apkUrl) {
    return {
      ok: false,
      error: 'Upload APK atau isi APK URL eksternal terlebih dahulu sebelum mengaktifkan update.',
    };
  }

  const { data: saved, error: saveError } = await supabase
    .from('kelunocam_update')
    .upsert(
      {
        id: KELUNOCAM_UPDATE_ROW_ID,
        enabled,
        version_code: versionCode,
        version_name: versionName,
        release_notes: releaseNotes,
        apk_path: apkPath,
        apk_size_bytes: apkSizeBytes,
        sha256,
        apk_url: apkUrl,
        release_url: releaseUrl || null,
        updated_by: context.user.id,
      },
      { onConflict: 'id' }
    )
    .select('*')
    .single();

  if (saveError || !saved) {
    return { ok: false, error: friendlyDbError(saveError?.message ?? 'Gagal menyimpan update.') };
  }

  // Bersihkan APK lama setelah baris baru tersimpan (best-effort).
  const oldPath = previous?.apk_path ?? null;
  if (oldPath && oldPath !== apkPath) {
    await supabase.storage.from(KELUNOCAM_UPDATE_BUCKET).remove([oldPath]).catch(() => undefined);
  }

  revalidatePath('/admin/kelunocam');
  return { ok: true, data: saved as KelunocamUpdateRow };
}
