'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Images,
  Monitor,
  Palette,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  STINGER_DIRECTIONS,
  STINGER_FONTS,
  STINGER_IMAGE_SOURCES,
  STINGER_MAX_UPLOADS,
  STINGER_SPEEDS,
  STINGER_THEMES,
  STINGER_TRIGGERS,
  parseStingerUploads,
  stingerTriggerAllowsManual,
  type StingerSettings,
} from '../config';
import { loadGoogleFont } from '../../_shared/utils/font';

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('read'));
    reader.readAsDataURL(file);
  });
}

// Kompres gambar upload agar URL OBS tetap ringkas. GIF kecil dipertahankan
// supaya tetap animasi; GIF besar dikonversi jadi frame statis.
async function resizeToDataUrl(file: File): Promise<string> {
  if (file.type === 'image/gif' && file.size <= 350_000) {
    return fileToDataUrl(file);
  }

  const raw = await fileToDataUrl(file);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const max = 256;
      const iw = img.naturalWidth || img.width || 1;
      const ih = img.naturalHeight || img.height || 1;
      const scale = Math.min(1, max / Math.max(iw, ih));
      const w = Math.max(1, Math.round(iw * scale));
      const h = Math.max(1, Math.round(ih * scale));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(raw);
        return;
      }

      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      let out = '';
      try {
        out = canvas.toDataURL('image/webp', 0.82);
      } catch {}
      if (!out || !out.startsWith('data:image/webp')) {
        try {
          out = canvas.toDataURL('image/png');
        } catch {}
      }
      resolve(out || raw);
    };
    img.onerror = () => reject(new Error('invalid image'));
    img.src = raw;
  });
}

function densityLabel(value: number): string {
  if (value < 260) return 'Rapat';
  if (value < 340) return 'Padat';
  if (value < 440) return 'Super Padat';
  return 'Ultra Padat';
}

export function StingerSettingsForm({
  state,
  update,
  reset,
  onCopy,
  onTriggerObs,
}: {
  state: StingerSettings;
  update: (k: keyof StingerSettings, v: unknown) => void;
  reset: () => void;
  onCopy: () => void;
  onTriggerObs: () => void;
}) {
  const uploads = parseStingerUploads(state.uploads);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [status, setStatus] = useState('');

  // Muat font pilihan agar pratinjau di panel ini langsung terlihat.
  useEffect(() => {
    loadGoogleFont(state.font, '400;600;800;900', 'stinger-font');
  }, [state.font]);

  const flashStatus = (message: string) => {
    setStatus(message);
    window.setTimeout(() => setStatus(''), 3200);
  };

  const processFiles = async (files: File[]) => {
    if (!files.length) return;

    const room = STINGER_MAX_UPLOADS - uploads.length;
    if (room <= 0) {
      flashStatus(`Maksimal ${STINGER_MAX_UPLOADS} gambar upload.`);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploading(true);
    const results: string[] = [];
    for (const file of files.slice(0, room)) {
      try {
        results.push(await resizeToDataUrl(file));
      } catch {}
    }

    if (results.length) {
      const next = [...uploads, ...results].slice(0, STINGER_MAX_UPLOADS);
      update('uploads', JSON.stringify(next));
      flashStatus(`${results.length} gambar ditambahkan.`);
    } else {
      flashStatus('Gagal memproses gambar. Coba format PNG/JPG/WEBP/GIF.');
    }

    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    void processFiles(Array.from(e.target.files || []));
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files || []).filter((file) =>
      file.type.startsWith('image/'),
    );
    void processFiles(files);
  };

  const removeUpload = (index: number) => {
    update('uploads', JSON.stringify(uploads.filter((_, i) => i !== index)));
  };

  const resetUploads = () => {
    update('uploads', '[]');
    flashStatus('Gambar upload dihapus, memakai emote bawaan.');
  };

  const sourceHint =
    state.imageSource === 'default'
      ? 'Selalu memakai emote bawaan. Upload & avatar live tidak dipakai.'
      : state.imageSource === 'upload'
        ? 'Memakai gambar upload. Jika belum ada upload, otomatis memakai emote bawaan.'
        : 'Prioritas: avatar penonton live → gambar upload → emote bawaan.';

  return (
    <div className="space-y-5">
      {/* Sumber gambar */}
      <section className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2">
          <Images className="w-4 h-4 text-violet-400" /> Sumber Gambar
        </h2>

        <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
          <label className="block">
            <span className="text-[11px] font-bold text-gray-300">Mode gambar</span>
            <select
              value={state.imageSource}
              onChange={(e) => update('imageSource', e.target.value)}
              className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white"
            >
              {STINGER_IMAGE_SOURCES.map((s) => (
                <option key={s.value} value={s.value} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">
                  {s.label}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-[10px] text-gray-500">{sourceHint}</span>
          </label>

          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-gray-300">
              Gambar upload ({uploads.length}/{STINGER_MAX_UPLOADS})
            </span>
            <button
              type="button"
              onClick={resetUploads}
              disabled={!uploads.length}
              className="text-[10px] font-bold text-violet-400 hover:text-violet-300 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Reset upload
            </button>
          </div>

          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            className={`flex flex-col items-center justify-center w-full h-24 border-2 border-dashed rounded-xl cursor-pointer transition group text-center px-3 ${
              dragOver
                ? 'border-violet-400 bg-violet-500/10'
                : 'border-white/15 hover:border-violet-400/70 bg-black/20 hover:bg-black/30'
            }`}
          >
            <Upload className="w-6 h-6 text-gray-400 group-hover:text-violet-300 mb-1 transition" />
            <span className="text-[12px] font-bold text-gray-300">
              {uploading ? 'Memproses gambar…' : 'Klik atau seret gambar ke sini'}
            </span>
            <span className="text-[10px] text-gray-500 mt-0.5">
              PNG / JPG / WEBP / GIF • otomatis dikompres
            </span>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={handleFiles}
            />
          </label>

          {status && <div className="text-[10px] font-bold text-violet-300">{status}</div>}

          {uploads.length > 0 && (
            <div className="grid grid-cols-5 gap-2 max-h-44 overflow-y-auto p-1 custom-scrollbar">
              {uploads.map((src, index) => (
                <div
                  key={`${index}-${src.slice(0, 24)}`}
                  className="relative aspect-square rounded-lg border border-white/10 bg-black/40 p-1 group overflow-hidden"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`Upload ${index + 1}`} className="w-full h-full object-contain" />
                  <button
                    type="button"
                    onClick={() => removeUpload(index)}
                    title="Hapus gambar"
                    className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-rose-600 text-white opacity-0 group-hover:opacity-100 transition grid place-items-center"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-xl bg-violet-500/10 border border-violet-500/20 p-2.5 text-[10px] leading-relaxed text-gray-400">
            <span className="font-black text-violet-300">Default theme:</span> 7 emote SVG
            (maskot, hati, bintang, hantu, dll) langsung siap dipakai tanpa upload.
          </div>
        </div>
      </section>

      {/* Tema & Font */}
      <section className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2">
          <Palette className="w-4 h-4 text-fuchsia-400" /> Tema &amp; Font
        </h2>

        <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
          <label className="block">
            <span className="text-[11px] font-bold text-gray-300">Tema transisi</span>
            <select
              value={state.theme}
              onChange={(e) => update('theme', e.target.value)}
              className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white"
            >
              {STINGER_THEMES.map((t) => (
                <option key={t.value} value={t.value} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">
                  {t.label}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-[10px] text-gray-500">
              {STINGER_THEMES.find((t) => t.value === state.theme)?.hint ??
                'Tema visual animasi stinger.'}{' '}
              Tema baru akan otomatis muncul di daftar ini.
            </span>
          </label>

          <label className="block">
            <span className="text-[11px] font-bold text-gray-300">Font tema</span>
            <input
              list="stinger-fonts"
              value={state.font}
              onChange={(e) => update('font', e.target.value)}
              placeholder="Outfit"
              spellCheck={false}
              className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white placeholder:text-gray-600"
            />
            <datalist id="stinger-fonts">
              {STINGER_FONTS.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
            <span className="mt-1 block text-[10px] text-gray-500">
              Dipakai tema berbasis teks (mis. nama donatur / pesan gift). Font diambil dari Google Fonts.
            </span>
          </label>

          <div
            className="rounded-xl border border-fuchsia-500/20 bg-fuchsia-500/10 p-3 text-center"
            style={{ fontFamily: `'${state.font}', sans-serif` }}
          >
            <span className="text-[9px] font-black uppercase tracking-widest text-fuchsia-300">
              Pratinjau font
            </span>
            <p className="mt-1 text-lg font-black text-white">Stinger Transition</p>
            <p className="text-[11px] text-gray-400">Terima kasih sudah mampir! ✨</p>
          </div>
        </div>
      </section>

      {/* Pemicu */}
      <section className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2">
          <Users className="w-4 h-4 text-pink-400" /> Pemicu Transisi
        </h2>

        <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
          <label className="block">
            <span className="text-[11px] font-bold text-gray-300">Pemicu animasi</span>
            <select
              value={state.trigger}
              onChange={(e) => update('trigger', e.target.value)}
              className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white"
            >
              {STINGER_TRIGGERS.map((t) => (
                <option key={t.value} value={t.value} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">
                  {t.label}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-[10px] text-gray-500">
              Penonton join & chat tidak memicu animasi — avatar mereka hanya
              dikumpulkan. Setiap transisi menampilkan seluruh avatar yang sudah
              terkumpul, jadi keramaian makin bertambah.
            </span>
          </label>

          <button
            type="button"
            onClick={onTriggerObs}
            disabled={!stingerTriggerAllowsManual(state.trigger)}
            title={
              stingerTriggerAllowsManual(state.trigger)
                ? 'Putar stinger di OBS sekarang'
                : 'Pilih pemicu Manual atau Gift + Manual untuk memakai tombol ini'
            }
            className="w-full h-9 btn-primary rounded-xl font-black text-[11px] uppercase flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Play className="w-3.5 h-3.5" /> Trigger OBS Sekarang
          </button>
          <span className="-mt-1 block text-[10px] text-gray-500">
            Mengirim event <code className="bg-white/10 px-1 rounded text-white">stinger-play</code> ke
            semua Browser Source di room ini. Tombol aktif hanya saat pemicu
            mengizinkan Manual.
          </span>

          <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5 cursor-pointer">
            <span className="text-[11px] font-bold text-white">Bingkai avatar bulat</span>
            <input
              type="checkbox"
              checked={state.circleAvatar}
              onChange={(e) => update('circleAvatar', e.target.checked)}
              className="w-4 h-4 accent-violet-500 shrink-0"
            />
          </label>
          <span className="-mt-1 block text-[10px] text-gray-500">
            Hanya diterapkan ke avatar penonton live (emote/upload tetap bentuk asli).
          </span>
        </div>
      </section>

      {/* Animasi */}
      <section className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-cyan-400" /> Pengaturan Transisi
        </h2>

        <div className="space-y-4 bg-white/5 border border-white/10 rounded-2xl p-3">
          <label className="block">
            <span className="text-[11px] font-bold text-gray-300">Ukuran emote — {state.size}px</span>
            <input
              type="range"
              min={130}
              max={350}
              step={5}
              value={state.size}
              onChange={(e) => update('size', parseInt(e.target.value) || 230)}
              className="mt-1 w-full accent-violet-500"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-bold text-gray-300">
              Kepadatan tumpukan — {densityLabel(state.density)} ({state.density})
            </span>
            <input
              type="range"
              min={200}
              max={550}
              step={10}
              value={state.density}
              onChange={(e) => update('density', parseInt(e.target.value) || 360)}
              className="mt-1 w-full accent-violet-500"
            />
            <span className="text-[10px] text-gray-500">Makin tinggi makin rapat & penuh.</span>
          </label>

          <div className="grid grid-cols-1 gap-3">
            <label className="block">
              <span className="text-[11px] font-bold text-gray-300">Kecepatan animasi</span>
              <select
                value={state.speed}
                onChange={(e) => update('speed', e.target.value)}
                className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white"
              >
                {STINGER_SPEEDS.map((s) => (
                  <option key={s.value} value={s.value} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">
                    {s.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-[11px] font-bold text-gray-300">Arah muncul & keluar</span>
              <select
                value={state.direction}
                onChange={(e) => update('direction', e.target.value)}
                className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white"
              >
                {STINGER_DIRECTIONS.map((d) => (
                  <option key={d.value} value={d.value} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </section>

      {/* Info OBS */}
      <section className="space-y-3">
        <div className="bg-cyan-500/10 border border-cyan-500/20 rounded-2xl p-3">
          <div className="text-cyan-300 font-black uppercase text-[10px] flex items-center gap-1.5">
            <Monitor className="w-3.5 h-3.5" /> Cara Pakai di OBS
          </div>
          <div className="text-gray-400 text-[11px] leading-relaxed mt-1 space-y-1">
            <p>
              1. Copy URL di atas → OBS → <b className="text-gray-200">Browser Source</b> baru.
            </p>
            <p>
              2. Set <b className="text-gray-200">Width 1920</b> dan <b className="text-gray-200">Height 1080</b>.
            </p>
            <p>
              3. Centang <b className="text-gray-200">Shutdown when not visible</b>. Background otomatis transparan.
            </p>
            <p>
              4. <b className="text-gray-200">Refresh Browser Source</b> = stinger otomatis diputar. Avatar yang
              sudah terkumpul tetap tersimpan selama sesi browser/OBS.
            </p>
            <p>
              5. Scene transition OBS: gunakan titik tengah animasi (hold) ±0.9–1.6 dtk sesuai kecepatan.
            </p>
          </div>
        </div>
        <div className="bg-white/5 border border-white/10 rounded-2xl p-3 flex items-start gap-2">
          <Sparkles className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <p className="text-[10px] leading-relaxed text-gray-400">
            Avatar live dikumpulkan dari event{' '}
            <code className="bg-white/10 px-1 rounded text-white">tiktok-member</code>,{' '}
            <code className="bg-white/10 px-1 rounded text-white">tiktok-follow</code>,{' '}
            <code className="bg-white/10 px-1 rounded text-white">tiktok-chat</code>, dan{' '}
            <code className="bg-white/10 px-1 rounded text-white">tiktok-gift</code>. Gift/donasi
            atau tombol manual yang memutar transisi. Platform lain (Twitch/YouTube/Kick) masuk
            lewat Streamer.bot dan tetap memakai foto profilnya.
          </p>
        </div>
      </section>

      <div className="flex gap-2">
        <button
          onClick={reset}
          className="flex-1 h-9 btn-secondary border rounded-xl text-[11px] font-black uppercase flex items-center justify-center gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Reset
        </button>
        <button
          onClick={onCopy}
          className="flex-1 h-9 btn-primary rounded-xl font-black text-[11px] uppercase flex items-center justify-center gap-1.5 border"
        >
          <Copy className="w-3.5 h-3.5" /> Copy URL
        </button>
      </div>
    </div>
  );
}
