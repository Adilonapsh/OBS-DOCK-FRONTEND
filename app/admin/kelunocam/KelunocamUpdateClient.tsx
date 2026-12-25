'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import type { User } from '@supabase/supabase-js';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  Menu,
  RefreshCw,
  Shield,
  Smartphone,
  Upload,
} from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
import Sidebar from '../../components/Sidebar';
import ThemeToggle from '../../components/ThemeToggle';
import { publishKelunocamUpdateAction } from '../../actions/kelunocamUpdate';
import {
  apkObjectPath,
  buildKelunocamManifest,
  isSafeApkObjectPath,
  isValidVersionName,
  KELUNOCAM_MAX_APK_BYTES,
  KELUNOCAM_MAX_APK_URL_LENGTH,
  KELUNOCAM_UPDATE_BUCKET,
  KELUNOCAM_UPDATE_MANIFEST_PATH,
  normalizeExternalApkUrl,
  resolveKelunocamDownload,
  type KelunocamUpdateRow,
} from '@/lib/kelunocamUpdate';

type Notice = { type: 'success' | 'error'; text: string } | null;

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '-';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}

export default function KelunocamUpdateClient({
  user,
  initialRow,
  initialApkAvailable,
  initialError,
}: {
  user: User;
  initialRow: KelunocamUpdateRow | null;
  initialApkAvailable: boolean;
  initialError: string | null;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [row, setRow] = useState<KelunocamUpdateRow | null>(initialRow);
  const [apkState, setApkState] = useState<{ path: string | null; available: boolean }>({
    path: initialRow?.apk_path?.trim() ?? null,
    available: initialApkAvailable,
  });
  const [enabled, setEnabled] = useState(initialRow?.enabled ?? true);
  const [versionCode, setVersionCode] = useState(initialRow ? String(initialRow.version_code) : '');
  const [versionName, setVersionName] = useState(initialRow?.version_name ?? '');
  const [releaseNotes, setReleaseNotes] = useState(initialRow?.release_notes ?? '');
  const [releaseUrl, setReleaseUrl] = useState(initialRow?.release_url ?? '');
  const [apkUrl, setApkUrl] = useState(initialRow?.apk_url ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [notice, setNotice] = useState<Notice>(
    initialError ? { type: 'error', text: initialError } : null
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (normalizeExternalApkUrl(row?.apk_url)) return;
    const apkPath = row?.apk_path?.trim();
    if (!apkPath || !isSafeApkObjectPath(apkPath)) return;
    let cancelled = false;
    createClient()
      .storage.from(KELUNOCAM_UPDATE_BUCKET)
      .exists(apkPath)
      .then(({ data }) => {
        if (!cancelled) setApkState({ path: apkPath, available: data === true });
      })
      .catch(() => {
        if (!cancelled) setApkState({ path: apkPath, available: true });
      });
    return () => {
      cancelled = true;
    };
  }, [row?.apk_path, row?.apk_url]);

  const apkAvailable = useMemo(() => {
    if (normalizeExternalApkUrl(row?.apk_url)) return true;
    const apkPath = row?.apk_path?.trim();
    if (!apkPath || !isSafeApkObjectPath(apkPath)) return false;
    return apkState.path === apkPath ? apkState.available : true;
  }, [row?.apk_path, row?.apk_url, apkState]);
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const manifest = useMemo(
    () => (row ? buildKelunocamManifest(row, supabaseUrl, { apkAvailable }) : null),
    [row, supabaseUrl, apkAvailable]
  );
  const download = useMemo(
    () => (row ? resolveKelunocamDownload(row, supabaseUrl, { apkAvailable }) : null),
    [row, supabaseUrl, apkAvailable]
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setNotice(null);

    const code = Number.parseInt(versionCode.trim(), 10);
    if (!Number.isInteger(code) || code < 1 || code > 2147483647) {
      setNotice({ type: 'error', text: 'versionCode harus bilangan bulat 1 sampai 2147483647.' });
      return;
    }
    const name = versionName.trim();
    if (!isValidVersionName(name)) {
      setNotice({ type: 'error', text: 'versionName harus berupa angka versi, contoh 1.3.0.' });
      return;
    }
    const externalApkUrl = apkUrl.trim();
    if (
      externalApkUrl &&
      (externalApkUrl.length > KELUNOCAM_MAX_APK_URL_LENGTH ||
        !normalizeExternalApkUrl(externalApkUrl))
    ) {
      setNotice({
        type: 'error',
        text: `APK URL harus diawali http:// atau https:// (maks ${KELUNOCAM_MAX_APK_URL_LENGTH} karakter).`,
      });
      return;
    }
    if (file && externalApkUrl) {
      setNotice({
        type: 'error',
        text: 'Pilih salah satu: upload file APK ke storage atau isi APK URL eksternal.',
      });
      return;
    }
    if (file) {
      if (!file.name.toLowerCase().endsWith('.apk')) {
        setNotice({ type: 'error', text: 'File harus berekstensi .apk.' });
        return;
      }
      if (file.size <= 0) {
        setNotice({ type: 'error', text: 'File APK kosong.' });
        return;
      }
      if (file.size > KELUNOCAM_MAX_APK_BYTES) {
        setNotice({ type: 'error', text: 'Ukuran APK melebihi batas 200 MB.' });
        return;
      }
    }
    if (enabled && !file && !row?.apk_path && !externalApkUrl) {
      setNotice({
        type: 'error',
        text: 'Upload APK atau isi APK URL eksternal terlebih dahulu sebelum mengaktifkan update.',
      });
      return;
    }

    setBusy(true);
    try {
      let uploadedPath: string | null = null;
      if (file) {
        uploadedPath = apkObjectPath(name, code);
        setStatus('Mengunggah APK ke storage...');
        const supabase = createClient();
        const { error: uploadError } = await supabase.storage
          .from(KELUNOCAM_UPDATE_BUCKET)
          .upload(uploadedPath, file, {
            contentType: 'application/vnd.android.package-archive',
            cacheControl: '3600',
            upsert: true,
          });
        if (uploadError) {
          throw new Error(`Upload APK gagal: ${uploadError.message}`);
        }
      }

      setStatus('Memverifikasi APK & menyimpan update...');
      const result = await publishKelunocamUpdateAction({
        enabled,
        versionCode: code,
        versionName: name,
        releaseNotes,
        releaseUrl,
        apkPath: uploadedPath,
        apkUrl: externalApkUrl,
      });
      if (!result.ok) {
        setNotice({ type: 'error', text: result.error });
        return;
      }

      setRow(result.data);
      setEnforcedFromRow(result.data);
      if (file) {
        setApkState({ path: result.data.apk_path?.trim() ?? null, available: true });
      }
      setNotice({
        type: 'success',
        text: `Update ${result.data.version_name} (code ${result.data.version_code}) berhasil dipublikasikan.`,
      });
    } catch (error) {
      setNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'Terjadi kesalahan saat mempublikasikan update.',
      });
    } finally {
      setBusy(false);
      setStatus('');
    }
  }

  function setEnforcedFromRow(saved: KelunocamUpdateRow) {
    setEnabled(saved.enabled);
    setVersionCode(String(saved.version_code));
    setVersionName(saved.version_name);
    setReleaseNotes(saved.release_notes ?? '');
    setReleaseUrl(saved.release_url ?? '');
    setApkUrl(saved.apk_url ?? '');
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  const inputClass =
    'w-full h-10 px-3 bg-white/5 border border-white/10 rounded-lg text-[12px] font-bold text-white placeholder:text-gray-600 focus:outline-none focus:border-[#005ea6] disabled:opacity-60';
  const labelClass = 'block text-[9px] font-black uppercase tracking-wider text-gray-400 mb-1.5';

  return (
    <div className="min-h-screen bg-[#0a0a0a] flex">
      <Sidebar active="admin-kelunocam" open={sidebarOpen} onClose={() => setSidebarOpen(false)} user={user} />

      <div className="flex-1 flex flex-col min-w-0 lg:pl-[240px]">
        <header className="h-14 bg-[#121212] border-b border-white/5 flex items-center justify-between px-4 md:px-6 shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 text-gray-400 hover:text-white"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="inline-flex items-center gap-1.5 px-2 py-1 bg-amber-500/10 border border-amber-500/30 rounded text-[8px] font-black tracking-widest text-amber-300">
              <Shield className="w-3 h-3" /> ADMIN
            </span>
            <span className="hidden md:inline text-[10px] text-gray-500 font-bold">{user.email}</span>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link
              href="/admin"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 btn-secondary border rounded-lg text-[10px] font-black uppercase"
            >
              <ArrowLeft className="w-3 h-3" /> Admin
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 w-full max-w-[1040px] mx-auto space-y-4">
          <div>
            <h1 className="text-xl font-black tracking-tight flex items-center gap-2">
              <Smartphone className="w-5 h-5 text-emerald-400" /> KelunoCam Update
            </h1>
            <p className="text-[11px] text-gray-500 mt-1 leading-relaxed">
              Publikasikan rilis APK KelunoCam. Aplikasi Android mengecek manifest ini otomatis saat dibuka
              dan menawarkan update ke user.
            </p>
          </div>

          {notice && (
            <div
              className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-[11px] font-bold ${
                notice.type === 'error'
                  ? 'bg-red-500/10 border border-red-500/20 text-red-300'
                  : 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-300'
              }`}
            >
              {notice.type === 'error' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-px" />
              )}
              <span className="break-words">{notice.text}</span>
            </div>
          )}

          {/* Status terpublikasi */}
          <section className="bg-[#161616] border border-white/10 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-[13px] font-black text-white flex items-center gap-2">
                  Status Terpublikasi
                  {row ? (
                    <span
                      className={`px-2 py-0.5 rounded border text-[8px] font-black uppercase tracking-wider ${
                        row.enabled
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : 'bg-white/5 border-white/10 text-gray-400'
                      }`}
                    >
                      {row.enabled ? 'Aktif' : 'Nonaktif'}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded border bg-white/5 border-white/10 text-[8px] font-black uppercase tracking-wider text-gray-400">
                      Belum ada
                    </span>
                  )}
                </h2>
                <p className="text-[10px] text-gray-500 mt-1">
                  Manifest publik:{' '}
                  <a
                    href={KELUNOCAM_UPDATE_MANIFEST_PATH}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#4da3ff] hover:underline inline-flex items-center gap-1"
                  >
                    https://keluno.chrono.web.id{KELUNOCAM_UPDATE_MANIFEST_PATH}
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </p>
              </div>
            </div>

            {row ? (
              <>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-2.5">
                    <p className="text-[8px] font-black uppercase tracking-wider text-gray-500">Versi</p>
                    <p className="text-[14px] font-black text-white mt-0.5">{row.version_name}</p>
                  </div>
                  <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-2.5">
                    <p className="text-[8px] font-black uppercase tracking-wider text-gray-500">Version Code</p>
                    <p className="text-[14px] font-black text-white mt-0.5">{row.version_code}</p>
                  </div>
                  <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-2.5">
                    <p className="text-[8px] font-black uppercase tracking-wider text-gray-500">Ukuran APK</p>
                    <p className="text-[14px] font-black text-white mt-0.5">{formatBytes(row.apk_size_bytes)}</p>
                  </div>
                  <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-2.5">
                    <p className="text-[8px] font-black uppercase tracking-wider text-gray-500">Diperbarui</p>
                    <p className="text-[11px] font-bold text-white mt-1">{formatDate(row.updated_at)}</p>
                  </div>
                </div>

                {row.release_notes.trim() && (
                  <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-2.5">
                    <p className="text-[8px] font-black uppercase tracking-wider text-gray-500 mb-1">
                      Catatan Rilis
                    </p>
                    <p className="text-[11px] font-medium text-gray-300 whitespace-pre-line leading-relaxed">
                      {row.release_notes}
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[10px] text-gray-400">
                  {download && (
                    <a
                      href={download.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-[#4da3ff] hover:underline font-bold"
                    >
                      <Download className="w-3 h-3" />
                      {download.kind === 'apk' ? (
                        <>Unduh APK{row.apk_path ? ` (${row.apk_path})` : ' (URL eksternal)'}</>
                      ) : (
                        <>
                          Buka Halaman Rilis <ExternalLink className="w-3 h-3" />
                        </>
                      )}
                    </a>
                  )}
                  {download?.kind === 'release' && (
                    <span className="text-gray-500">
                      {row.apk_path
                        ? `File APK ${row.apk_path} tidak ditemukan di storage — memakai release URL.`
                        : 'APK belum di-upload — memakai release URL.'}
                    </span>
                  )}
                  {row.sha256 && (
                    <span className="font-mono text-[9px] break-all text-gray-500">
                      SHA-256: {row.sha256}
                    </span>
                  )}
                </div>
              </>
            ) : (
              <p className="text-[11px] text-gray-500">
                Belum ada manifest yang dipublikasikan. Endpoint akan mengembalikan 404 sampai form di bawah
                disimpan.
              </p>
            )}
          </section>

          {/* Form publikasi */}
          <form onSubmit={handleSubmit} className="bg-[#161616] border border-white/10 rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-[13px] font-black text-white">Publikasikan Update</h2>
              <p className="text-[10px] text-gray-500 mt-1 leading-relaxed">
                APK harus di-sign dengan upload key yang sama dengan aplikasi yang terpasang. Android akan
                menolak install jika signature berbeda.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="kelunocam-version-code" className={labelClass}>
                  Version Code (naik tiap rilis)
                </label>
                <input
                  id="kelunocam-version-code"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={2147483647}
                  step={1}
                  required
                  disabled={busy}
                  value={versionCode}
                  onChange={(e) => setVersionCode(e.target.value)}
                  placeholder="5"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="kelunocam-version-name" className={labelClass}>
                  Version Name
                </label>
                <input
                  id="kelunocam-version-name"
                  type="text"
                  required
                  disabled={busy}
                  value={versionName}
                  onChange={(e) => setVersionName(e.target.value)}
                  placeholder="1.3.0"
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label htmlFor="kelunocam-release-notes" className={labelClass}>
                Catatan Rilis
              </label>
              <textarea
                id="kelunocam-release-notes"
                rows={5}
                disabled={busy}
                value={releaseNotes}
                onChange={(e) => setReleaseNotes(e.target.value)}
                placeholder={'- Fitur baru\n- Perbaikan bug'}
                className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-[12px] font-medium text-white placeholder:text-gray-600 focus:outline-none focus:border-[#005ea6] disabled:opacity-60"
              />
              <p className="text-[9px] text-gray-500 mt-1">
                Ditampilkan di dialog update aplikasi. Pisahkan tiap poin dengan baris baru.
              </p>
            </div>

            <div>
              <label htmlFor="kelunocam-release-url" className={labelClass}>
                Release URL (opsional)
              </label>
              <input
                id="kelunocam-release-url"
                type="url"
                disabled={busy}
                value={releaseUrl}
                onChange={(e) => setReleaseUrl(e.target.value)}
                placeholder="https://keluno.chrono.web.id"
                className={inputClass}
              />
              <p className="text-[9px] text-gray-500 mt-1">
                Dibuka jika manifest tidak punya APK. Kosongkan untuk default https://keluno.chrono.web.id.
              </p>
            </div>

            <div>
              <label htmlFor="kelunocam-apk-file" className={labelClass}>
                File APK {row?.apk_path ? '(kosongkan jika tidak mengganti APK)' : ''}
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  ref={fileInputRef}
                  id="kelunocam-apk-file"
                  type="file"
                  accept=".apk,application/vnd.android.package-archive"
                  disabled={busy}
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  className="flex-1 h-10 px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg text-[11px] font-bold text-gray-300 file:mr-3 file:px-3 file:py-1.5 file:rounded-md file:border-0 file:bg-[#005ea6] file:text-white file:text-[10px] file:font-black file:uppercase file:cursor-pointer disabled:opacity-60"
                />
                {file && (
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-emerald-300 sm:max-w-[220px]">
                    <Upload className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      {file.name} · {formatBytes(file.size)}
                    </span>
                  </span>
                )}
              </div>
              <p className="text-[9px] text-gray-500 mt-1">
                Maksimal 200 MB. Di-upload ke Supabase Storage (bucket kelunocam); server memverifikasi
                signature ZIP dan menghitung SHA-256 otomatis.
              </p>
              {row?.apk_path && !file && (
                <p className="text-[9px] text-amber-300/80 mt-1">
                  APK aktif saat ini: {row.apk_path} ({formatBytes(row.apk_size_bytes)}). Upload file baru
                  hanya jika ingin menggantinya.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="kelunocam-apk-url" className={labelClass}>
                APK URL eksternal (opsional — GitHub Release / host lain)
              </label>
              <input
                id="kelunocam-apk-url"
                type="url"
                inputMode="url"
                disabled={busy}
                value={apkUrl}
                onChange={(e) => setApkUrl(e.target.value)}
                placeholder="https://github.com/<user>/<repo>/releases/download/v1.3.0/kelunocam.apk"
                className={inputClass}
              />
              <p className="text-[9px] text-gray-500 mt-1">
                Tempel direct download URL APK (mis. asset GitHub Release) jika APK melebihi batas 200 MB
                Supabase. Jika diisi, URL ini dipakai sebagai <span className="font-mono">apkUrl</span>{' '}
                di manifest dan menggantikan upload file APK. Jangan upload file dan isi URL sekaligus.
              </p>
              {row?.apk_url && !file && (
                <p className="text-[9px] text-amber-300/80 mt-1 break-all">
                  APK aktif saat ini via URL eksternal: {row.apk_url}
                </p>
              )}
            </div>

            <label className="flex items-start gap-3 bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={enabled}
                disabled={busy}
                onChange={(e) => setEnabled(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#005ea6] cursor-pointer"
              />
              <span>
                <span className="block text-[11px] font-black text-white">Aktifkan update</span>
                <span className="block text-[10px] text-gray-500 mt-0.5">
                  Jika dimatikan, manifest mengembalikan enabled: false dan aplikasi menganggap sudah versi
                  terbaru.
                </span>
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-[10px] font-bold text-gray-400 min-h-[16px]">
                {status || (manifest ? `Manifest aktif: versi ${row?.version_name} (code ${row?.version_code})` : '')}
              </p>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-4 py-2.5 btn-primary rounded-lg text-[10px] font-black uppercase tracking-wider disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {busy ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                {busy ? 'Memproses...' : 'Publikasikan Update'}
              </button>
            </div>
          </form>
        </main>
      </div>
    </div>
  );
}
