'use client';

import { Banknote, Clock, Gift, MessageSquare, Play, Volume2 } from 'lucide-react';
import type { DonationSettings } from '../config';
import { PinnedSettingsForm } from '../../pinned/components/PinnedSettingsForm';
import { SfxPicker } from '../../_shared/components/SfxPicker';

type Props = {
  state: DonationSettings;
  update: (k: keyof DonationSettings, v: unknown) => void;
};

export function DonationSettingsForm({ state, update }: Props) {
  return (
    <>
      {/* Perilaku donasi */}
      <div className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Gift className="w-4 h-4 text-amber-400" /> Donation Alert</h2>
        <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-[11px] font-bold text-gray-300 flex items-center gap-1"><Clock className="w-3 h-3" /> Durasi tampil (detik)</span>
              <input type="number" min={0} max={120} value={state.holdSec} onChange={(e) => update('holdSec', Math.max(0, Math.min(120, parseInt(e.target.value) || 0)))} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white" />
              <span className="mt-1 block text-[10px] text-gray-500">0 = tetap sampai donasi berikutnya</span>
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-gray-300 flex items-center gap-1"><Banknote className="w-3 h-3" /> Minimal nominal (Rp)</span>
              <input type="number" min={0} step={1000} value={state.minAmount} onChange={(e) => update('minAmount', Math.max(0, parseInt(e.target.value) || 0))} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white" />
              <span className="mt-1 block text-[10px] text-gray-500">0 = tampilkan semua nominal</span>
            </label>
          </div>
          <label className="block">
            <span className="text-[11px] font-bold text-gray-300">Teks badge</span>
            <input value={state.badgeText} onChange={(e) => update('badgeText', e.target.value)} placeholder="Donasi" className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white" />
          </label>
          <label className="block">
            <span className="text-[11px] font-bold text-gray-300">Pesan pengganti (donasi tanpa pesan)</span>
            <input value={state.fallbackMessage} onChange={(e) => update('fallbackMessage', e.target.value)} placeholder="Terima kasih atas dukungannya!" className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white" />
          </label>
          <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5 cursor-pointer">
            <span className="text-[11px] font-bold text-white">Tampilkan nominal donasi (semua tema)</span>
            <input type="checkbox" checked={state.showAmount} onChange={(e) => update('showAmount', e.target.checked)} className="w-4 h-4 accent-white" />
          </label>

          <div className="border-t border-white/10 pt-3 space-y-2.5">
            <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5 cursor-pointer">
              <span className="text-[11px] font-bold text-white flex items-center gap-1.5"><Volume2 className="w-3.5 h-3.5 text-cyan-400" /> Efek suara donasi</span>
              <input type="checkbox" checked={state.soundEnabled} onChange={(e) => update('soundEnabled', e.target.checked)} className="w-4 h-4 accent-white" />
            </label>
            {state.soundEnabled && (
              <>
                <label className="block">
                  <span className="text-[10px] font-bold text-gray-300">Sumber Suara</span>
                  <div className="mt-1"><SfxPicker value={state.soundUrl || ''} onChange={(v) => update('soundUrl', v)} placeholder="https://.../donation.mp3" /></div>
                </label>
                <label className="block">
                  <span className="text-[10px] font-bold text-gray-300">Volume - {state.soundVolume}%</span>
                  <input type="range" min={0} max={100} value={state.soundVolume} onChange={(e) => update('soundVolume', Math.max(0, Math.min(100, parseInt(e.target.value) || 0)))} className="mt-1 w-full accent-white" />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    if (!state.soundUrl) return;
                    const a = new Audio(state.soundUrl);
                    a.volume = (state.soundVolume ?? 80) / 100;
                    a.play().catch(() => {});
                  }}
                  className="w-full h-8 btn-secondary border rounded-xl text-[10px] font-black uppercase flex items-center justify-center gap-1.5"
                >
                  <Play className="w-3 h-3" /> Test Suara
                </button>
                <p className="text-[10px] leading-relaxed text-gray-500">
                  Sumber: Link URL, Upload file lokal, atau Cloud (di-cache di PC, tanpa delay). Di OBS Browser Source centang <b className="text-gray-300">Control audio via OBS</b> supaya suara ikut keluaran OBS.
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Semua opsi visual memakai form Pinned Chat (tema, font, warna, animasi). */}
      <PinnedSettingsForm state={state} update={update} showPinInfo={false} />

      <div className="space-y-3">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><MessageSquare className="w-4 h-4 text-gray-400" /> Info</h2>
        <div className="bg-white/5 border border-white/10 rounded-2xl p-3">
          <p className="text-[11px] text-gray-500 leading-relaxed">
            Kartu muncul otomatis dari webhook donasi (Saweria, TipTap, Trakteer, BagiBagi, SocialBuzz, Tako, SiBagi) beserta lampiran media (gambar/video/audio/link YouTube) bila dikirim donatur.
            Atur token webhook di halaman <span className="text-gray-300 font-bold">Donations</span>, lalu pasang URL OBS di atas.
            Widget ini terpisah dari Goals - donasi tetap bisa menambah goal lewat pengaturan Donations.
          </p>
        </div>
      </div>
    </>
  );
}
