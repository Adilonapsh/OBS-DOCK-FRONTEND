'use client';

import { Palette, Type, Clock, Monitor, Music, Shield, Gift, Crown } from 'lucide-react';
import { MUSIC_THEMES, MUSIC_FONTS, MUSIC_QUEUE_POS, MUSIC_QUEUE_ANIMS, SONG_ROLES, type MusicSettings } from '../config';
import { PositionPicker } from '../../_shared/components/PositionPicker';
import { VinylDiscSettingsSection } from '../../_shared/components/VinylDiscSettingsSection';
import { useDonationMap, DONATION_PLATFORMS } from '../../../hooks/useDonationMap';

type Props = {
  state: MusicSettings;
  update: (k: keyof MusicSettings, v: unknown) => void;
};

export function MusicSettingsForm({ state, update }: Props) {
  const { map: donationMap, updateEntry: updateDonationEntry } = useDonationMap();
  const priorityOnCount = DONATION_PLATFORMS.filter((p) => donationMap[p]?.songPriority).length;
  return (
    <>
      {/* Tema & Font */}
      <div className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Palette className="w-4 h-4 text-white" /> Tema & Font</h2>
        <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
          <label className="block">
            <span className="text-[11px] font-bold text-gray-300">Tema</span>
            <select value={state.theme} onChange={(e) => update('theme', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
              {MUSIC_THEMES.map((t) => <option key={t.value} value={t.value} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">{t.label}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] font-bold text-gray-300">Font Family</span>
            <input list="music-fonts" value={state.font} onChange={(e) => update('font', e.target.value)} placeholder="Type to search..." className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white" />
            <datalist id="music-fonts">{MUSIC_FONTS.map((f) => <option key={f} value={f} />)}</datalist>
          </label>
          <label className="block">
            <span className="text-[11px] font-bold text-gray-300">Font Size</span>
            <input type="number" min={10} max={32} value={state.fontSize} onChange={(e) => update('fontSize', parseInt(e.target.value) || 16)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white" />
          </label>
        </div>
      </div>

      {state.theme === 'wave' && (
        <div className="space-y-3">
          <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Music className="w-4 h-4 text-purple-400" /> Wave Settings</h2>
          <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
            <label className="block">
              <span className="text-[11px] font-bold text-gray-300">Wave Layout</span>
              <select value={(state as unknown as { waveLayout?: string }).waveLayout || 'horizontal'} onChange={(e) => update('waveLayout' as keyof MusicSettings, e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                <option value="horizontal" className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">Horizontal</option>
                <option value="vertical" className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">Vertical</option>
              </select>
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-gray-300">Wave Density</span>
              <input type="range" min={1} max={4} step={1} value={Number((state as unknown as { waveDensity?: number }).waveDensity ?? 2)} onChange={(e) => update('waveDensity' as keyof MusicSettings, parseInt(e.target.value) || 2)} className="mt-1 w-full accent-white cursor-pointer" />
              <div className="text-[10px] text-gray-500 mt-1">{Number((state as unknown as { waveDensity?: number }).waveDensity ?? 2)} layer</div>
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-gray-300">Wave Speed</span>
              <input type="range" min={0.6} max={2.2} step={0.1} value={Number((state as unknown as { waveSpeed?: number }).waveSpeed ?? 1)} onChange={(e) => update('waveSpeed' as keyof MusicSettings, Number(e.target.value) || 1)} className="mt-1 w-full accent-white cursor-pointer" />
              <div className="text-[10px] text-gray-500 mt-1">{Number((state as unknown as { waveSpeed?: number }).waveSpeed ?? 1).toFixed(1)}x</div>
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-gray-300">Marquee Speed</span>
              <input type="range" min={0.4} max={2.5} step={0.1} value={Number((state as unknown as { marqueeSpeed?: number }).marqueeSpeed ?? 1)} onChange={(e) => update('marqueeSpeed' as keyof MusicSettings, Number(e.target.value) || 1)} className="mt-1 w-full accent-white cursor-pointer" />
              <div className="text-[10px] text-gray-500 mt-1">{Number((state as unknown as { marqueeSpeed?: number }).marqueeSpeed ?? 1).toFixed(1)}x</div>
            </label>
          </div>
        </div>
      )}

      {/* Warna */}
      <div className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Type className="w-4 h-4 text-green-400" /> Warna</h2>
        <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
          <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5 cursor-pointer"><span className="text-[11px] font-bold text-white">Auto Color (dari thumbnail)</span><input type="checkbox" checked={(state as unknown as { autoColor?: boolean }).autoColor !== false} onChange={(e) => update('autoColor' as keyof MusicSettings, e.target.checked)} className="w-4 h-4 accent-white" /></label>
          <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5 cursor-pointer"><span className="text-[11px] font-bold text-white">Judul ikut warna aksen</span><input type="checkbox" checked={(state as unknown as { colorText?: boolean }).colorText !== false} onChange={(e) => update('colorText' as keyof MusicSettings, e.target.checked)} className="w-4 h-4 accent-white" /></label>
          <p className="text-[10px] text-gray-500">Ambil warna palette dari thumbnail YouTube / cover art.</p>
          {state.theme === 'color-palette' && (
            <>
              <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5 cursor-pointer"><span className="text-[11px] font-bold text-white">Label palette (nama + hex)</span><input type="checkbox" checked={(state as unknown as { paletteLabels?: boolean }).paletteLabels !== false} onChange={(e) => update('paletteLabels' as keyof MusicSettings, e.target.checked)} className="w-4 h-4 accent-white" /></label>
              <p className="text-[10px] text-gray-500">Tema Color Palette menampilkan 5 balok warna dari palette thumbnail (Vibrant, Muted, Dark Vibrant, Dark Muted, Light Vibrant); lebar tiap balok mengikuti progress lagu. Matikan label agar tampilan OBS bersih.</p>
            </>
          )}
          <label className="block"><span className="text-[11px] font-bold text-gray-300">Aksen (dipakai bila Auto Color mati)</span>
            <span className="mt-1 flex gap-2">
              <input type="color" value={state.accent} onChange={(e) => update('accent', e.target.value)} className="w-9 h-9 rounded-lg bg-black/40 border border-white/10 cursor-pointer shrink-0" />
              <input type="text" value={state.accent} onChange={(e) => update('accent', e.target.value)} className="w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white font-mono" />
            </span>
          </label>
        </div>
      </div>

      {/* Tampilan */}
      <div className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Clock className="w-4 h-4 text-cyan-400" /> Tampilan</h2>
        <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5 cursor-pointer"><span className="text-[11px] font-bold text-white">Queue</span><input type="checkbox" checked={state.showQueue} onChange={(e) => update('showQueue', e.target.checked)} className="w-4 h-4 accent-white" /></label>
            <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5 cursor-pointer"><span className="text-[11px] font-bold text-white">Progress Bar</span><input type="checkbox" checked={state.showProgress} onChange={(e) => update('showProgress', e.target.checked)} className="w-4 h-4 accent-white" /></label>
          </div>
          <label className="block"><span className="text-[11px] font-bold text-gray-300">Max Queue ({state.maxQueue})</span><input type="range" min={1} max={10} step={1} value={state.maxQueue} onChange={(e) => update('maxQueue', parseInt(e.target.value) || 5)} className="mt-1 w-full accent-white cursor-pointer" /></label>
          <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5 cursor-pointer"><span className="text-[11px] font-bold text-white">Tampilkan Semua Antrean</span><input type="checkbox" checked={state.queueShowAll === true} onChange={(e) => update('queueShowAll', e.target.checked)} className="w-4 h-4 accent-white" /></label>
          {state.queueShowAll && (
            <label className="block">
              <span className="text-[11px] font-bold text-gray-300">Lipat otomatis setelah ({state.queueCollapseSec ?? 10} dtk)</span>
              <input type="range" min={0} max={60} step={1} value={state.queueCollapseSec ?? 10} onChange={(e) => update('queueCollapseSec', parseInt(e.target.value) || 0)} className="mt-1 w-full accent-white cursor-pointer" />
              <span className="block text-[10px] text-gray-500 mt-1 leading-relaxed">Saat antrean berubah atau lagu berganti, daftar lengkap tampil dengan nomor urut dan penanda lagu yang sedang diputar, lalu melipat lagi ke tampilan bergilir. Isi 0 agar daftar tetap terbuka.</span>
            </label>
          )}
          {state.queueShowAll && (state.queueCollapseSec ?? 10) > 0 && (
            <label className="block">
              <span className="text-[11px] font-bold text-gray-300">Muncul lagi setelah ({state.queueReopenSec ?? 20} dtk)</span>
              <input type="range" min={0} max={120} step={1} value={state.queueReopenSec ?? 20} onChange={(e) => update('queueReopenSec', parseInt(e.target.value) || 0)} className="mt-1 w-full accent-white cursor-pointer" />
              <span className="block text-[10px] text-gray-500 mt-1 leading-relaxed">Setelah melipat, daftar penuh muncul lagi otomatis setelah waktu ini, lalu melipat lagi, dan seterusnya. Isi 0 agar hanya muncul saat antrean berubah atau lagu berganti.</span>
            </label>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="text-[11px] font-bold text-gray-300">Posisi Queue</span>
              <select value={(state as unknown as { queuePos: string }).queuePos || 'bottom'} onChange={(e) => update('queuePos' as keyof MusicSettings, e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                {MUSIC_QUEUE_POS.map((q) => <option key={q.value} value={q.value} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">{q.label}</option>)}
              </select>
            </label>
            <label className="block"><span className="text-[11px] font-bold text-gray-300">Animasi Queue</span>
              <select value={(state as unknown as { queueAnim?: string }).queueAnim || 'slide-from-bottom'} onChange={(e) => update('queueAnim' as keyof MusicSettings, e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                {MUSIC_QUEUE_ANIMS.map((a) => <option key={a.value} value={a.value} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">{a.label}</option>)}
              </select>
            </label>
          </div>
          <span className="block text-[10px] text-gray-500 leading-relaxed">Animasi dipakai saat panel antrean muncul, saat daftar lengkap terbuka, dan saat melipat kembali ke tampilan bergilir. Penonton juga bisa mengetik <b className="text-white">!queue</b> di chat untuk membuka daftar antrean sementara (lalu melipat lagi setelah durasi Lipat otomatis, atau 10 detik bila diset 0).</span>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5 cursor-pointer"><span className="text-[11px] font-bold text-white">Auto Hide</span><input type="checkbox" checked={!!(state as unknown as { autoHide: boolean }).autoHide} onChange={(e) => update('autoHide' as keyof MusicSettings, e.target.checked)} className="w-4 h-4 accent-white" /></label>
            <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5 cursor-pointer"><span className="text-[11px] font-bold text-white">Tampil saat Pause</span><input type="checkbox" checked={(state as unknown as { showWhilePaused: boolean }).showWhilePaused !== false} onChange={(e) => update('showWhilePaused' as keyof MusicSettings, e.target.checked)} className="w-4 h-4 accent-white" /></label>
          </div>
          <label className="block"><span className="text-[11px] font-bold text-gray-300">Durasi Tampil ({(state as unknown as { displayDuration: number }).displayDuration ?? 5}s)</span><input type="range" min={2} max={30} step={1} value={(state as unknown as { displayDuration: number }).displayDuration ?? 5} onChange={(e) => update('displayDuration' as keyof MusicSettings, parseInt(e.target.value) || 5)} className="mt-1 w-full accent-white cursor-pointer" /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="text-[11px] font-bold text-gray-300">Animasi Masuk</span>
              <select value={(state as unknown as { showAnimation: string }).showAnimation || 'slide-in-from-bottom'} onChange={(e) => update('showAnimation' as keyof MusicSettings, e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                {['slide-in-from-bottom', 'slide-in-from-top', 'slide-in-from-left', 'slide-in-from-right', 'fade-in'].map((a) => <option key={a} value={a} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">{a}</option>)}
              </select>
            </label>
            <label className="block"><span className="text-[11px] font-bold text-gray-300">Animasi Keluar</span>
              <select value={(state as unknown as { hideAnimation: string }).hideAnimation || 'slide-out-bottom'} onChange={(e) => update('hideAnimation' as keyof MusicSettings, e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                {['slide-out-bottom', 'slide-out-top', 'slide-out-left', 'slide-out-right', 'fade-out'].map((a) => <option key={a} value={a} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">{a}</option>)}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5 cursor-pointer"><span className="text-[11px] font-bold text-white">Judul</span><input type="checkbox" checked={(state as unknown as { showPrimary: boolean }).showPrimary !== false} onChange={(e) => update('showPrimary' as keyof MusicSettings, e.target.checked)} className="w-4 h-4 accent-white" /></label>
            <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5 cursor-pointer"><span className="text-[11px] font-bold text-white">Peminta</span><input type="checkbox" checked={(state as unknown as { showSecondary: boolean }).showSecondary !== false} onChange={(e) => update('showSecondary' as keyof MusicSettings, e.target.checked)} className="w-4 h-4 accent-white" /></label>
          </div>
          <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5 cursor-pointer"><span className="text-[11px] font-bold text-white">Tukar Judul/Peminta</span><input type="checkbox" checked={!!(state as unknown as { swapArtistTrack: boolean }).swapArtistTrack} onChange={(e) => update('swapArtistTrack' as keyof MusicSettings, e.target.checked)} className="w-4 h-4 accent-white" /></label>
          <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5 cursor-pointer"><span className="text-[11px] font-bold text-white">Fade-out saat queue habis</span><input type="checkbox" checked={(state as unknown as { fadeOut?: boolean }).fadeOut !== false} onChange={(e) => update('fadeOut' as keyof MusicSettings, e.target.checked)} className="w-4 h-4 accent-white" /></label>
          <label className="block"><span className="text-[11px] font-bold text-gray-300">Durasi Fade-out ({(state as unknown as { fadeOutMs?: number }).fadeOutMs ?? 800}ms)</span><input type="range" min={200} max={3000} step={100} value={(state as unknown as { fadeOutMs?: number }).fadeOutMs ?? 800} onChange={(e) => update('fadeOutMs' as keyof MusicSettings, parseInt(e.target.value) || 800)} className="mt-1 w-full accent-white cursor-pointer" /></label>
        </div>
      </div>

      {state.theme === 'vinyl-disc' && <VinylDiscSettingsSection state={state as unknown as Record<string, unknown>} update={update as unknown as (k: string, v: unknown) => void} />}

      {/* Warna Kustom */}
      <div className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Type className="w-4 h-4 text-violet-400" /> Warna Kustom</h2>
        <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
          <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5 cursor-pointer"><span className="text-[11px] font-bold text-white">Aktifkan</span><input type="checkbox" checked={!!(state as unknown as { useCustomColors: boolean }).useCustomColors} onChange={(e) => update('useCustomColors' as keyof MusicSettings, e.target.checked)} className="w-4 h-4 accent-white" /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="text-[11px] font-bold text-gray-300">Teks/Aksen</span>
              <span className="mt-1 flex gap-2">
                <input type="color" value={(state as unknown as { color1: string }).color1 || '#ffffff'} onChange={(e) => update('color1' as keyof MusicSettings, e.target.value)} className="w-9 h-9 rounded-lg bg-black/40 border border-white/10 cursor-pointer shrink-0" />
                <input type="text" value={(state as unknown as { color1: string }).color1 || '#ffffff'} onChange={(e) => update('color1' as keyof MusicSettings, e.target.value)} className="w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white font-mono" />
              </span>
            </label>
            <label className="block"><span className="text-[11px] font-bold text-gray-300">Background</span>
              <span className="mt-1 flex gap-2">
                <input type="color" value={(state as unknown as { color2: string }).color2 || '#1d1d1d'} onChange={(e) => update('color2' as keyof MusicSettings, e.target.value)} className="w-9 h-9 rounded-lg bg-black/40 border border-white/10 cursor-pointer shrink-0" />
                <input type="text" value={(state as unknown as { color2: string }).color2 || '#1d1d1d'} onChange={(e) => update('color2' as keyof MusicSettings, e.target.value)} className="w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white font-mono" />
              </span>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="text-[11px] font-bold text-gray-300">Lebar Maks (px, 0 = penuh)</span><input type="number" min={0} max={1200} step={10} value={(state as unknown as { maxWidth: number }).maxWidth ?? 500} onChange={(e) => update('maxWidth' as keyof MusicSettings, parseInt(e.target.value) || 0)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white" /></label>
            <label className="block"><span className="text-[11px] font-bold text-gray-300">Rata Teks</span>
              <select value={(state as unknown as { textAlignment: string }).textAlignment || 'left'} onChange={(e) => update('textAlignment' as keyof MusicSettings, e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                {['left', 'center', 'right'].map((a) => <option key={a} value={a} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">{a}</option>)}
              </select>
            </label>
          </div>
          <label className="block"><span className="text-[11px] font-bold text-gray-300">Rata Vertikal</span>
            <select value={(state as unknown as { verticalAlignment: string }).verticalAlignment || 'align-to-center'} onChange={(e) => update('verticalAlignment' as keyof MusicSettings, e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
              {['align-to-top', 'align-to-center', 'align-to-bottom'].map((a) => <option key={a} value={a} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">{a}</option>)}
            </select>
          </label>
        </div>
      </div>

      {/* Song Request */}
      <div className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Clock className="w-4 h-4 text-green-400" /> Song Request</h2>
        <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
          <label className="block"><span className="text-[11px] font-bold text-gray-300">Command Chat</span><input type="text" value={state.command} onChange={(e) => update('command', e.target.value)} placeholder="!song" className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white font-mono" /></label>
          <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5 cursor-pointer"><span className="text-[11px] font-bold text-white">Filter NSFW</span><input type="checkbox" checked={state.nsfwFilter} onChange={(e) => update('nsfwFilter', e.target.checked)} className="w-4 h-4 accent-white" /></label>
          <label className="block"><span className="text-[11px] font-bold text-gray-300">Blacklist Lagu (1 baris 1 kata)</span><textarea value={state.songBlacklist} onChange={(e) => update('songBlacklist', e.target.value)} rows={3} placeholder={"contoh:\ndj remix\nparodi"} className="mt-1 w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm text-white font-mono" /></label>
          <p className="text-[10px] text-gray-500">Tersimpan ke server (per room). Lagu yang cocok filter/blacklist ditolak otomatis.</p>
        </div>
      </div>

      {/* Role Izin Request */}
      <div className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Shield className="w-4 h-4 text-amber-400" /> Izin Request Lagu</h2>
        <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
          <p className="text-[10px] text-gray-500">Pilih role yang boleh request. Pilih <b className="text-white">Semua User</b> untuk bebaskan semua, atau pilih spesifik (mod, follower, dll).</p>
          <div className="space-y-1.5">
            {SONG_ROLES.map((r) => {
              const allowed = ((state as unknown as { songAllowedRoles?: string[] }).songAllowedRoles || ['all']) as string[];
              const isAll = allowed.includes('all');
              const checked = r.value === 'all' ? isAll : !isAll && allowed.includes(r.value);
              const disabled = r.value !== 'all' && isAll;
              return (
                <label
                  key={r.value}
                  className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition-colors ${checked ? 'bg-white text-black border-white' : 'bg-black/30 border-white/5 text-white hover:bg-black/40'} ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  <span className={`text-[11px] font-bold ${checked ? 'text-black' : 'text-white'}`}>{r.label}</span>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={(e) => {
                      let next: string[] = [...allowed];
                      if (r.value === 'all') {
                        if (e.target.checked) {
                          next = ['all'];
                        } else {
                          next = [];
                        }
                      } else {
                        if (e.target.checked) {
                          next = next.filter((v) => v !== 'all');
                          if (!next.includes(r.value)) next.push(r.value);
                        } else {
                          next = next.filter((v) => v !== r.value);
                          if (next.length === 0) next = ['all'];
                        }
                      }
                      update('songAllowedRoles' as unknown as keyof MusicSettings, next);
                    }}
                    className="w-4 h-4 accent-white"
                  />
                </label>
              );
            })}
          </div>
          <p className="text-[10px] text-gray-500">Jika <b className="text-white">Semua User</b> aktif, role lain diabaikan. Jika hanya <b className="text-white">Follower</b> dicentang, hanya follower yang bisa <span className="font-mono text-white">!song</span>.</p>
        </div>
      </div>

      {/* Prioritas Donatur */}
      <div className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Crown className="w-4 h-4 text-amber-400" /> Prioritas Donatur</h2>
        <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
          <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5 cursor-pointer">
            <span className="text-[11px] font-bold text-white flex items-center gap-1.5"><Gift className="w-3 h-3 text-amber-400" /> Request donatur jadi prioritas <span className="text-[9px] font-normal text-gray-400 block">Lagu donatur (link di pesan donasi) langsung selip jadi antrean berikutnya{priorityOnCount > 0 && priorityOnCount < DONATION_PLATFORMS.length ? ` (${priorityOnCount}/${DONATION_PLATFORMS.length} platform)` : ''}</span></span>
            <input type="checkbox" checked={priorityOnCount > 0} onChange={(e) => { DONATION_PLATFORMS.forEach((p) => updateDonationEntry(p, { songPriority: e.target.checked })); }} className="w-4 h-4 accent-white shrink-0" />
          </label>
          <p className="text-[10px] text-gray-500">Berlaku untuk semua platform donasi. Filter NSFW & blacklist tetap jalan.</p>
        </div>
      </div>

      {/* Posisi */}
      <div className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Monitor className="w-4 h-4 text-emerald-400" /> Posisi - Global</h2>
        <div className="bg-white/5 border border-white/10 rounded-2xl p-3">
          <PositionPicker value={(state as unknown as { pos: string }).pos || 'bl'} onChange={(v) => update('pos', v)} />
        </div>
      </div>

      {/* Info */}
      <div className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Music className="w-4 h-4 text-gray-400" /> Song Request</h2>
        <div className="bg-white/5 border border-white/10 rounded-2xl p-3">
          <p className="text-[11px] text-gray-500 leading-relaxed">Tambah lagu via chat <span className="text-white font-mono font-bold">!song &lt;url&gt;</span> (YouTube atau MP3 langsung). Kontrol play/pause/next dari dock. Penonton bisa mengetik <span className="text-white font-mono font-bold">!queue</span> untuk melihat seluruh antrean sebentar.</p>
        </div>
      </div>
    </>
  );
}
