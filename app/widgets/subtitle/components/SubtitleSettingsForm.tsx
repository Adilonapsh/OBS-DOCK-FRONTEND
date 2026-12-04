'use client';

import { Bot, Captions, Copy, Languages, Mic, Monitor, Palette } from 'lucide-react';
import {
  SUBTITLE_ALIGNMENTS,
  SUBTITLE_AVATARS,
  SUBTITLE_AVATAR_POSITIONS,
  SUBTITLE_LANGUAGES,
  SUBTITLE_MODES,
  SUBTITLE_THEMES,
  SUBTITLE_THEME_PRESETS,
  SUBTITLE_TYPES,
  type SubtitleSettings,
} from '../config';
import { PositionPicker } from '../../_shared/components/PositionPicker';
import { BrutalistSettingsSection } from '../../_shared/components/BrutalistSettingsSection';

export function SubtitleSettingsForm({
  state,
  update,
  reset,
  onCopy,
}: {
  state: SubtitleSettings;
  update: (k: keyof SubtitleSettings, v: unknown) => void;
  reset: () => void;
  privateKey: string;
  onCopy: () => void;
}) {
  const preset = SUBTITLE_THEME_PRESETS[state.theme] || SUBTITLE_THEME_PRESETS.standard;

  const handleAvatar = (value: string) => {
    update('avatar', value);
    // Avatar cuma tampil di mode Per Kotak - otomatis pindah seperti versi HTML.
    if (value !== 'none' && state.mode !== 'box') update('mode', 'box');
  };

  return (
    <>
      {/* Tema & Mode */}
      <div className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Palette className="w-4 h-4 text-white" /> Tema & Tampilan</h2>
        <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-[11px] font-bold text-gray-300">Tipe Tampilan</span>
              <select value={state.type} onChange={(e) => update('type', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                {SUBTITLE_TYPES.map((t) => <option key={t.value} value={t.value} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">{t.label}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-gray-300">Gaya Bubble</span>
              <select value={state.theme} onChange={(e) => update('theme', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                {SUBTITLE_THEMES.map((t) => <option key={t.value} value={t.value} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">{t.label}</option>)}
              </select>
            </label>
          </div>
          <p className="text-[10px] text-gray-500 leading-relaxed">
            <span className="text-white font-bold">Standard</span> tampil di bawah layar, <span className="text-white font-bold">Ticker</span> satu baris berjalan, <span className="text-white font-bold">Fullscreen</span> bubble random di seluruh layar. Gaya bubble berlaku untuk ketiganya.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={`text-[11px] font-bold ${state.type === 'standard' ? 'text-gray-300' : 'text-gray-500'}`}>Mode Tampilan</span>
              <select value={state.mode} onChange={(e) => update('mode', e.target.value)} disabled={state.type !== 'standard'} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white disabled:opacity-40">
                {SUBTITLE_MODES.map((m) => <option key={m.value} value={m.value} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">{m.label}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-gray-300">Perataan Teks</span>
              <select value={state.align} onChange={(e) => update('align', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                {SUBTITLE_ALIGNMENTS.map((a) => <option key={a.value} value={a.value} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">{a.label}</option>)}
              </select>
            </label>
          </div>
          <label className="block"><span className="text-[11px] font-bold text-gray-300">Ukuran Teks - {state.fontSize}px</span><input type="range" min={20} max={72} value={state.fontSize} onChange={(e) => update('fontSize', parseInt(e.target.value) || 38)} className="mt-1 w-full accent-white" /></label>
          <label className="block"><span className="text-[11px] font-bold text-gray-300">Opasitas Kotak - {state.bgOpacity}%</span><input type="range" min={0} max={100} value={state.bgOpacity} onChange={(e) => update('bgOpacity', parseInt(e.target.value) || 0)} className="mt-1 w-full accent-white" /></label>
          <label className="block"><span className="text-[11px] font-bold text-gray-300">Padding Bubble - {state.paddingScale}%</span><input type="range" min={50} max={200} value={state.paddingScale} onChange={(e) => update('paddingScale', parseInt(e.target.value) || 100)} className="mt-1 w-full accent-white" /><span className="text-[10px] text-gray-500">Mengatur tebal tipis ruang di dalam bubble (berlaku untuk semua gaya & tipe).</span></label>
          <label className="block"><span className="text-[11px] font-bold text-gray-300">Hilang Otomatis - {state.timeout} dtk</span><input type="range" min={1} max={15} value={state.timeout} onChange={(e) => update('timeout', parseInt(e.target.value) || 4)} className="mt-1 w-full accent-white" /><span className="text-[10px] text-gray-500">Subtitle memudar setelah tidak ada suara selama durasi ini.</span></label>
          <label className="block"><span className="text-[11px] font-bold text-gray-300">Lebar Maksimal - {state.maxWidth}vw</span><input type="range" min={40} max={100} value={state.maxWidth} onChange={(e) => update('maxWidth', parseInt(e.target.value) || 88)} className="mt-1 w-full accent-white" /></label>
        </div>
      </div>

      {/* Audio & Bahasa */}
      <div className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Mic className="w-4 h-4 text-emerald-400" /> Speech-to-Text</h2>
        <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
          <label className="block">
            <span className="text-[11px] font-bold text-gray-300 flex items-center gap-1.5"><Languages className="w-3.5 h-3.5" /> Bahasa Pengenalan</span>
            <select value={state.lang} onChange={(e) => update('lang', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
              {SUBTITLE_LANGUAGES.map((l) => <option key={l.value} value={l.value} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">{l.label}</option>)}
            </select>
            <span className="mt-1 block text-[10px] text-gray-500 leading-relaxed">Auto mengikuti bahasa browser/OS. Web Speech API belum bisa mendeteksi bahasa dari suara secara otomatis.</span>
          </label>
          <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-2.5 text-[10px] leading-relaxed text-emerald-800 dark:text-emerald-100/80">
            Di <span className="font-bold">OBS</span>, mikrofon otomatis aktif begitu Browser Source dibuka - tidak perlu klik apa pun. Di halaman preview, klik <span className="font-bold">Mulai Mic</span> untuk tes suara asli.
          </div>
          <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-2.5 text-[10px] leading-relaxed text-amber-800 dark:text-amber-100/80">
            Web Speech API butuh <span className="font-bold">Chrome / Edge + internet aktif</span>. Kalau OBS memblokir akses mic, klik kanan Browser Source → <span className="font-bold">Interact</span> lalu klik sekali di dalam preview.
          </div>
        </div>
      </div>

      {/* Avatar */}
      <div className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Bot className="w-4 h-4 text-cyan-400" /> Avatar PNGTuber</h2>
        <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
          <label className="block">
            <span className="text-[11px] font-bold text-gray-300">Avatar</span>
            <select value={state.avatar} onChange={(e) => handleAvatar(e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
              {SUBTITLE_AVATARS.map((a) => <option key={a.value} value={a.value} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">{a.label}</option>)}
            </select>
          </label>
          <label className={`block ${state.avatar === 'none' ? 'opacity-40 pointer-events-none' : ''}`}>
            <span className="text-[11px] font-bold text-gray-300">Posisi Avatar</span>
            <select value={state.avatarPos} onChange={(e) => update('avatarPos', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
              {SUBTITLE_AVATAR_POSITIONS.map((p) => <option key={p.value} value={p.value} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">{p.label}</option>)}
            </select>
          </label>
          <p className="text-[10px] text-gray-500 leading-relaxed">Avatar hanya tampil di tipe <span className="text-white font-bold">Standard</span> + mode <span className="text-white font-bold">Per Kotak (Kalimat)</span>, dan mulutnya bergerak mengikuti volume mikrofon.</p>
        </div>
      </div>

      {/* Brutalist - Neo Brutalist (sama seperti widget Chat) */}
      {state.theme === 'brutalist' && (
        <BrutalistSettingsSection
          state={state as unknown as Record<string, unknown>}
          update={update as unknown as (k: string, v: unknown) => void}
          showBadge={false}
        />
      )}

      {/* Warna */}
      <div className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Captions className="w-4 h-4 text-violet-400" /> Warna</h2>
        <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
          <label className="block">
            <span className="text-[11px] font-bold text-gray-300">Accent (tema Standard / Brutalist / Neon)</span>
            <input type="color" value={state.accent} onChange={(e) => update('accent', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl p-1" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="text-[11px] font-bold text-gray-300">Teks</span>
              <div className="mt-1 flex gap-1">
                <input type="color" value={state.textColor || preset.text} onChange={(e) => update('textColor', e.target.value)} className="w-9 h-9 rounded-xl p-1 bg-black/40 border border-white/10" />
                <button type="button" onClick={() => update('textColor', '')} className={`flex-1 h-9 rounded-xl text-[10px] font-black uppercase border ${!state.textColor ? 'btn-primary ' : 'btn-secondary '}`}>Auto</button>
              </div>
            </div>
            <div>
              <span className="text-[11px] font-bold text-gray-300">Sedang Diproses</span>
              <div className="mt-1 flex gap-1">
                <input type="color" value={state.interimColor || preset.interim} onChange={(e) => update('interimColor', e.target.value)} className="w-9 h-9 rounded-xl p-1 bg-black/40 border border-white/10" />
                <button type="button" onClick={() => update('interimColor', '')} className={`flex-1 h-9 rounded-xl text-[10px] font-black uppercase border ${!state.interimColor ? 'btn-primary ' : 'btn-secondary '}`}>Auto</button>
              </div>
            </div>
          </div>
          <span className="text-[10px] text-gray-500">Auto = warna bawaan tiap tema.</span>
        </div>
      </div>

      {/* Posisi - Global */}
      <div className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Monitor className="w-4 h-4 text-emerald-400" /> Posisi - Global</h2>
        <div className="bg-white/5 border border-white/10 rounded-2xl p-3">
          <PositionPicker value={state.pos || 'b'} onChange={(v) => update('pos', v)} />
        </div>
      </div>

      {/* Info */}
      <div className="space-y-3">
        <div className="bg-cyan-500/10 border border-cyan-500/20 rounded-2xl p-3">
          <div className="text-cyan-700 dark:text-cyan-300 font-black uppercase text-[10px]">Cara Pakai di OBS</div>
          <div className="text-gray-400 text-[11px] leading-relaxed mt-1">
            Copy URL di atas → OBS → Browser Source (lebar 1920 / tinggi 1080, atau full screen). Latar transparan otomatis dengan <code className="bg-white/10 px-1 rounded text-white">?obs=1</code>. Mic langsung aktif otomatis di OBS - tanpa klik tombol.
          </div>
        </div>
      </div>

      <div className="flex gap-2">
        <button onClick={reset} className="flex-1 h-9 btn-secondary border rounded-xl text-[11px] font-black uppercase ">Reset</button>
        <button onClick={onCopy} className="flex-1 h-9 btn-primary rounded-xl font-black text-[11px] uppercase flex items-center justify-center gap-1.5 border "><Copy className="w-3.5 h-3.5" /> Copy URL</button>
      </div>
    </>
  );
}
