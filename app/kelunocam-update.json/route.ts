import { createClient } from '@supabase/supabase-js';
import {
  buildKelunocamManifest,
  isSafeApkObjectPath,
  KELUNOCAM_UPDATE_BUCKET,
  KELUNOCAM_UPDATE_ROW_ID,
  normalizeExternalApkUrl,
  type KelunocamUpdateRow,
} from '@/lib/kelunocamUpdate';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
  'Access-Control-Allow-Origin': '*',
};

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: NO_STORE_HEADERS });
}

type ApkStorageClient = {
  storage: {
    from: (bucket: string) => {
      exists: (path: string) => Promise<{ data: boolean | null }>;
    };
  };
};

/**
 * Cek apakah file APK benar-benar ada di bucket. Jika sudah dihapus / belum ter-upload,
 * manifest tidak menyertakan apkUrl sehingga aplikasi memakai releaseUrl.
 */
async function isApkUploaded(
  supabase: ApkStorageClient,
  apkPath: string | null | undefined
): Promise<boolean> {
  const path = apkPath?.trim();
  if (!path || !isSafeApkObjectPath(path)) return false;
  try {
    const { data } = await supabase.storage.from(KELUNOCAM_UPDATE_BUCKET).exists(path);
    return data === true;
  } catch (error) {
    // Error tak terduga (bukan 404): pertahankan apkUrl yang tercatat di database.
    console.warn('[kelunocam-update] gagal memeriksa file APK di storage', error);
    return true;
  }
}

/**
 * GET /kelunocam-update.json
 *
 * Manifest auto update untuk aplikasi Android KelunoCam. Publik (tanpa login),
 * selalu fresh (no-store) supaya rilis baru langsung terdeteksi.
 */
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return json({ error: 'Supabase belum dikonfigurasi di server' }, 500);
  }

  const supabase = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data, error } = await supabase
    .from('kelunocam_update')
    .select('*')
    .eq('id', KELUNOCAM_UPDATE_ROW_ID)
    .maybeSingle();

  if (error) {
    const missingTable =
      error.code === '42P01' ||
      error.code === 'PGRST205' ||
      /does not exist|schema cache/i.test(error.message);
    return json(
      {
        error: missingTable
          ? 'Tabel kelunocam_update belum dibuat (jalankan migration 031)'
          : 'Gagal membaca data update',
      },
      503
    );
  }

  if (!data) {
    return json({ error: 'Belum ada update KelunoCam yang dipublikasikan' }, 404);
  }

  const row = data as KelunocamUpdateRow;
  const apkAvailable = normalizeExternalApkUrl(row.apk_url)
    ? true
    : row.apk_path
      ? await isApkUploaded(supabase, row.apk_path)
      : false;
  return json(buildKelunocamManifest(row, url, { apkAvailable }));
}
