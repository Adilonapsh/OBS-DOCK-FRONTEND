import {
  PINNED_ANIMS,
  PINNED_BORDER_FX,
  PINNED_DEFAULTS,
  PINNED_FONTS,
  PINNED_KB_CAPS,
  PINNED_KB_THEMES,
  PINNED_THEMES,
  buildPinnedUrl,
} from '../pinned/config';

// Widget Donation Alert = kartu notifikasi donasi webhook (Saweria/TipTap/
// Trakteer/dll) yang tampil seperti Pinned Chat, terpisah dari Goals.
// Semua opsi visual memakai tema Pinned supaya konsisten & tidak duplikat.
export const DONATION_THEMES = PINNED_THEMES;
export const DONATION_FONTS = PINNED_FONTS;
export const DONATION_ANIMS = PINNED_ANIMS;
export const DONATION_BORDER_FX = PINNED_BORDER_FX;
export const DONATION_KB_THEMES = PINNED_KB_THEMES;
export const DONATION_KB_CAPS = PINNED_KB_CAPS;

// Suara donasi default (sama dengan suara Gift di widget Event).
export const DONATION_SOUND_DEFAULT = 'https://cdn.pixabay.com/download/audio/2021/08/04/audio_0625c8ad9c.mp3';

export const DONATION_DEFAULTS = {
  ...PINNED_DEFAULTS,
  // Durasi kartu tampil sebelum auto-hide (0 = tetap sampai donasi berikutnya).
  holdSec: 8,
  // Abaikan donasi di bawah nominal ini (0 = tampilkan semua).
  minAmount: 0,
  // Badge kartu. Nominal otomatis ditempel di belakang bila showAmount aktif.
  badgeText: 'Donasi',
  // Dipakai saat donatur tidak menulis pesan.
  fallbackMessage: 'Terima kasih atas dukungannya!',
  showAmount: true,
  // Efek suara saat donasi masuk (link / upload / cloud seperti widget Event).
  soundEnabled: true,
  soundUrl: DONATION_SOUND_DEFAULT,
  soundVolume: 80,
};

export type DonationSettings = typeof DONATION_DEFAULTS;

export function buildDonationUrl(base: string, s: DonationSettings): string {
  // buildPinnedUrl menangani semua opsi visual (tema, font, warna, dsb).
  const url = buildPinnedUrl(base, s);
  const p = new URLSearchParams(url.includes('?') ? url.slice(url.indexOf('?') + 1) : '');
  p.set('holdSec', String(s.holdSec));
  p.set('minAmount', String(s.minAmount));
  p.set('badgeText', s.badgeText || 'Donasi');
  p.set('fallbackMessage', s.fallbackMessage || '');
  p.set('showAmount', s.showAmount ? '1' : '0');
  p.set('soundEnabled', s.soundEnabled ? '1' : '0');
  if (s.soundUrl) p.set('soundUrl', s.soundUrl);
  p.set('soundVolume', String(s.soundVolume ?? 80));
  const q = p.toString();
  const route = url.split('?')[0];
  return q ? `${route}?${q}` : route;
}
