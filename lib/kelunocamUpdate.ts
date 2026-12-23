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

export function isValidVersionName(value: string): boolean {
  return /^\d+(\.\d+)*$/.test(value) && value.length <= 64;
}

/**
 * Bentuk JSON yang dibaca aplikasi. Field mengikuti AppUpdateManager:
 * versionCode, versionName, apkUrl, releaseNotes, sha256, apkSizeBytes, releaseUrl.
 */
export function buildKelunocamManifest(
  row: KelunocamUpdateRow,
  supabaseUrl: string
): KelunocamUpdateManifest {
  const manifest: KelunocamUpdateManifest = {
    enabled: row.enabled === true,
    versionCode: Number(row.version_code),
    versionName: row.version_name.trim(),
    releaseNotes: row.release_notes ?? '',
    releaseUrl: row.release_url?.trim() || KELUNOCAM_DEFAULT_RELEASE_URL,
  };

  const apkPath = row.apk_path?.trim();
  const baseUrl = supabaseUrl.replace(/\/$/, '');
  if (apkPath && baseUrl && isSafeApkObjectPath(apkPath)) {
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
