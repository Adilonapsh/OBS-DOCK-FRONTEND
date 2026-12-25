/**
 * Manifest auto update KelunoCam (Android).
 *
 * Endpoint publik: GET /kelunocam-update.json
 * Dibaca oleh AppUpdateManager di aplikasi Android KelunoCam.
 */

export const KELUNOCAM_UPDATE_BUCKET = 'kelunocam';
export const KELUNOCAM_UPDATE_ROW_ID = 1;
export const KELUNOCAM_UPDATE_MANIFEST_PATH = '/kelunocam-update.json';
export const KELUNOCAM_MAX_APK_BYTES = 200 * 1024 * 1024;
export const KELUNOCAM_MAX_APK_URL_LENGTH = 2000;
export const KELUNOCAM_DEFAULT_RELEASE_URL = 'https://keluno.chrono.web.id';

export type KelunocamUpdateRow = {
  id: number;
  enabled: boolean;
  version_code: number;
  version_name: string;
  release_notes: string;
  apk_path: string | null;
  apk_size_bytes: number | null;
  sha256: string | null;
  /** URL APK eksternal (mis. GitHub Release), dipakai saat APK tidak di-upload ke Supabase. */
  apk_url?: string | null;
  release_url: string | null;
  updated_at: string | null;
  updated_by: string | null;
};

export type KelunocamUpdateManifest = {
  enabled: boolean;
  versionCode: number;
  versionName: string;
  releaseNotes: string;
  apkUrl?: string;
  apkSizeBytes?: number;
  sha256?: string;
  releaseUrl?: string;
};

/** Nama file APK di bucket, mis. `kelunocam-1.3.0-5.apk`. */
export function apkObjectPath(versionName: string, versionCode: number): string {
  const safe =
    versionName
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^[-.]+|[-.]+$/g, '')
      .slice(0, 40) || 'release';
  return `kelunocam-${safe}-${versionCode}.apk`;
}

export function isSafeApkObjectPath(path: string): boolean {
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]*\.apk$/.test(path) && !path.includes('..');
}

/** URL APK eksternal yang valid (http/https, maks 2000 karakter), atau null. */
export function normalizeExternalApkUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  if (!trimmed || trimmed.length > KELUNOCAM_MAX_APK_URL_LENGTH) return null;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'http:' || url.protocol === 'https:' ? trimmed : null;
  } catch {
    return null;
  }
}

export function isValidVersionName(value: string): boolean {
  return /^\d+(\.\d+)*$/.test(value) && value.length <= 64;
}

export type KelunocamManifestOptions = {
  /**
   * False jika object APK sudah tidak ada di Storage (mis. dihapus manual). Manifest tidak
   * menyertakan apkUrl sehingga aplikasi & frontend memakai releaseUrl sebagai fallback.
   */
  apkAvailable?: boolean;
};

export type KelunocamDownloadTarget =
  | { kind: 'apk'; url: string }
  | { kind: 'release'; url: string };

/**
 * Bentuk JSON yang dibaca aplikasi. Field mengikuti AppUpdateManager:
 * versionCode, versionName, apkUrl, releaseNotes, sha256, apkSizeBytes, releaseUrl.
 */
export function buildKelunocamManifest(
  row: KelunocamUpdateRow,
  supabaseUrl: string,
  options: KelunocamManifestOptions = {}
): KelunocamUpdateManifest {
  const releaseUrl = row.release_url?.trim() || KELUNOCAM_DEFAULT_RELEASE_URL;
  const manifest: KelunocamUpdateManifest = {
    enabled: row.enabled === true,
    versionCode: Number(row.version_code),
    versionName: row.version_name.trim(),
    releaseNotes: row.release_notes ?? '',
    releaseUrl,
  };

  // URL APK eksternal (mis. GitHub Release) diprioritaskan di atas file Supabase Storage.
  const externalApkUrl = normalizeExternalApkUrl(row.apk_url);
  if (externalApkUrl) {
    manifest.apkUrl = externalApkUrl;
    return manifest;
  }

  const apkPath = row.apk_path?.trim();
  const baseUrl = supabaseUrl.replace(/\/$/, '');
  if (
    options.apkAvailable !== false &&
    apkPath &&
    baseUrl &&
    isSafeApkObjectPath(apkPath)
  ) {
    manifest.apkUrl = `${baseUrl}/storage/v1/object/public/${KELUNOCAM_UPDATE_BUCKET}/${encodeURIComponent(apkPath)}`;
    if (row.apk_size_bytes && row.apk_size_bytes > 0) {
      manifest.apkSizeBytes = Number(row.apk_size_bytes);
    }
    if (row.sha256) {
      manifest.sha256 = row.sha256;
    }
  }

  return manifest;
}

/**
 * Tujuan link download di frontend: APK bila tersedia, kalau tidak fallback ke releaseUrl.
 */
export function resolveKelunocamDownload(
  row: KelunocamUpdateRow,
  supabaseUrl: string,
  options: KelunocamManifestOptions = {}
): KelunocamDownloadTarget {
  const manifest = buildKelunocamManifest(row, supabaseUrl, options);
  if (manifest.apkUrl) return { kind: 'apk', url: manifest.apkUrl };
  return { kind: 'release', url: manifest.releaseUrl || KELUNOCAM_DEFAULT_RELEASE_URL };
}
