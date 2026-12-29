'use client';

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Download,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import ConfirmModal from "./ConfirmModal";

type SettingsRow = {
  user_id: string;
  payload: Record<string, unknown> | null;
  schema_version: number | null;
  app_version: string | null;
  device_name: string | null;
  destination_count: number | null;
  updated_at: string | null;
  created_at: string | null;
};

type Props = {
  userId?: string | null;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function formatDate(value?: string | null): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function encoderSummary(payload: Record<string, unknown>): string {
  const encoder = asRecord(payload.encoder);
  const parts: string[] = [];
  if (typeof encoder.resolution === "string") parts.push(encoder.resolution.replace(/_/g, " "));
  if (typeof encoder.orientation === "string") parts.push(encoder.orientation.toLowerCase());
  if (typeof encoder.fps === "number") parts.push(`${encoder.fps} fps`);
  if (typeof encoder.videoBitrateKbps === "number") parts.push(`${encoder.videoBitrateKbps} kbps`);
  if (encoder.useHevc === true) parts.push("HEVC");
  else if (encoder.useHevc === false) parts.push("H.264");
  return parts.join(" · ") || "-";
}

function overlayCount(payload: Record<string, unknown>): number {
  const list = payload.customOverlays;
  return Array.isArray(list) ? list.length : 0;
}

function destinationNames(payload: Record<string, unknown>): string[] {
  const list = payload.destinations;
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => {
      const row = asRecord(item);
      return typeof row.name === "string" && row.name.trim() ? row.name.trim() : "Target";
    })
    .filter(Boolean);
}

function downloadStamp(): string {
  const iso = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "");
  return `${iso.slice(0, 8)}-${iso.slice(8, 14)}`;
}

type CloudLoadResult =
  | { kind: "row"; row: SettingsRow | null }
  | { kind: "missing" }
  | { kind: "error"; message: string };

async function fetchCloudSettings(userId: string): Promise<CloudLoadResult> {
  const supabase = createClient();
  const { data, error: queryError } = await supabase
    .from("kelunocam_settings")
    .select("user_id, payload, schema_version, app_version, device_name, destination_count, updated_at, created_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (!queryError) {
    return { kind: "row", row: (data as SettingsRow | null) ?? null };
  }

  const code = String((queryError as { code?: string }).code || "");
  const message = queryError.message || "Gagal memuat pengaturan.";
  const missing =
    code === "42P01" ||
    code === "PGRST205" ||
    (/kelunocam_settings/i.test(message) && /(does not exist|could not find|schema cache)/i.test(message));
  return missing ? { kind: "missing" } : { kind: "error", message };
}

export default function KelunocamSettingsCard({ userId }: Props) {
  const [row, setRow] = useState<SettingsRow | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missingMigration, setMissingMigration] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const loading = Boolean(userId) && loadedFor !== userId;

  const applyLoadResult = (targetUserId: string, result: CloudLoadResult) => {
    if (result.kind === "missing") {
      setMissingMigration(true);
      setRow(null);
    } else if (result.kind === "error") {
      setError(result.message);
      setRow(null);
    } else {
      setRow(result.row);
    }
    setLoadedFor(targetUserId);
  };

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void fetchCloudSettings(userId).then((result) => {
      if (!active) return;
      applyLoadResult(userId, result);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  const handleReload = async () => {
    if (!userId) return;
    setError(null);
    setMissingMigration(false);
    setNotice(null);
    setLoadedFor(null);
    const result = await fetchCloudSettings(userId);
    applyLoadResult(userId, result);
  };

  const handleDownload = () => {
    if (!row?.payload) return;
    const blob = new Blob([JSON.stringify(row.payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `kelunocam-settings-${downloadStamp()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setNotice("File backup pengaturan diunduh. Impor lewat Settings → Import Settings di KelunoCam.");
  };

  const handleDelete = async () => {
    if (!userId || deleting) return;
    setDeleting(true);
    setError(null);
    setNotice(null);
    const supabase = createClient();
    const { error: deleteError } = await supabase
      .from("kelunocam_settings")
      .delete()
      .eq("user_id", userId);
    setDeleting(false);
    setConfirmDelete(false);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    setRow(null);
    setNotice("Backup pengaturan cloud berhasil dihapus.");
  };

  const payload = row?.payload ?? {};
  const destinationList = destinationNames(payload);
  const destinationTotal = row?.destination_count ?? destinationList.length;
  const encoderText = encoderSummary(payload);
  const overlays = overlayCount(payload);

  return (
    <div className="bg-[#161616] border border-white/10 rounded-2xl overflow-hidden">
      <div className="px-5 py-4 border-b border-white/5 flex items-center justify-between bg-blue-600/10">
        <h3 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2">
          <Cloud className="w-3.5 h-3.5 text-blue-400" /> KelunoCam Settings Sync
        </h3>
        <span className="text-[9px] font-bold text-gray-500">Cloud</span>
      </div>

      <div className="p-5 space-y-4">
        {notice && (
          <div className="border px-3 py-2 rounded-xl text-[10px] font-bold flex items-start gap-2 bg-emerald-500/10 border-emerald-500/20 text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div className="border px-3 py-2 rounded-xl text-[10px] font-bold flex items-start gap-2 bg-red-500/10 border-red-500/20 text-red-400">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center gap-2 text-[11px] text-gray-400 py-2">
            <span className="w-3.5 h-3.5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
            Memuat pengaturan cloud...
          </div>
        ) : missingMigration ? (
          <div className="border px-3 py-3 rounded-xl text-[10px] leading-relaxed bg-amber-500/10 border-amber-500/20 text-amber-300">
            Tabel <code className="bg-white/10 px-1 rounded">kelunocam_settings</code> belum tersedia.
            Jalankan migrasi <code className="bg-white/10 px-1 rounded">033_kelunocam_settings.sql</code>{" "}
            di Supabase SQL Editor agar sinkronisasi pengaturan KelunoCam aktif.
          </div>
        ) : !row ? (
          <div className="border border-dashed border-white/10 rounded-xl px-4 py-5 text-center space-y-1.5">
            <p className="text-[11px] font-bold text-gray-300">Belum ada backup pengaturan cloud.</p>
            <p className="text-[10px] text-gray-500 leading-relaxed">
              Buka aplikasi KelunoCam → Settings → <span className="text-gray-300 font-bold">Upload to Keluno Cloud</span>{" "}
              untuk mencadangkan encoder, overlay, HUD, automation, dan stream target ke akun ini.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-black/30 border border-white/10 rounded-xl p-3">
                <span className="block text-[8px] font-black tracking-widest uppercase text-gray-500 mb-1">Diperbarui</span>
                <span className="text-[11px] font-bold text-white">{formatDate(row.updated_at)}</span>
              </div>
              <div className="bg-black/30 border border-white/10 rounded-xl p-3">
                <span className="block text-[8px] font-black tracking-widest uppercase text-gray-500 mb-1">Perangkat</span>
                <span className="text-[11px] font-bold text-white break-words">
                  {row.device_name || "-"}
                  {row.app_version ? <span className="text-gray-500 font-bold"> · v{row.app_version}</span> : null}
                </span>
              </div>
              <div className="bg-black/30 border border-white/10 rounded-xl p-3">
                <span className="block text-[8px] font-black tracking-widest uppercase text-gray-500 mb-1">Encoder</span>
                <span className="text-[11px] font-bold text-white">{encoderText}</span>
              </div>
              <div className="bg-black/30 border border-white/10 rounded-xl p-3">
                <span className="block text-[8px] font-black tracking-widest uppercase text-gray-500 mb-1">Isi Backup</span>
                <span className="text-[11px] font-bold text-white">
                  {destinationTotal} stream target · {overlays} custom overlay
                </span>
              </div>
            </div>

            {destinationList.length > 0 && (
              <div>
                <span className="block text-[8px] font-black tracking-widest uppercase text-gray-500 mb-1.5">Stream Target</span>
                <div className="flex flex-wrap gap-1.5">
                  {destinationList.slice(0, 6).map((name, index) => (
                    <span
                      key={`${name}-${index}`}
                      className="px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-[10px] font-bold text-gray-300"
                    >
                      {name}
                    </span>
                  ))}
                  {destinationList.length > 6 && (
                    <span className="px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-[10px] font-bold text-gray-500">
                      +{destinationList.length - 6} lainnya
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[9px] leading-relaxed text-amber-200/80">
              Backup disimpan privat di akun Keluno dan hanya bisa diakses dengan login atau private key.
              Isinya termasuk stream key & passphrase SRT dalam teks biasa — jangan bagikan file hasil unduhan.
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownload}
                className="h-9 px-4 rounded-xl btn-primary text-white text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Download JSON
              </button>
              <button
                type="button"
                onClick={() => void handleReload()}
                disabled={loading}
                className="h-9 px-4 rounded-xl btn-secondary border text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 disabled:opacity-60"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Muat Ulang
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                disabled={deleting}
                className="h-9 px-4 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-400 text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" /> Hapus Cloud
              </button>
            </div>
          </>
        )}
      </div>

      <ConfirmModal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => void handleDelete()}
        title="Hapus Backup Pengaturan Cloud?"
        description="Pengaturan yang tersimpan di akun Keluno akan dihapus. Backup lokal di perangkat dan pengaturan aplikasi saat ini tidak berubah."
        confirmLabel="Hapus"
        cancelLabel="Batal"
        variant="danger"
      />
    </div>
  );
}
