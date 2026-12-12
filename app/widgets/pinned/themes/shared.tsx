'use client';

import type { CSSProperties, ReactNode } from 'react';
import type { PinnedCardItem, PinnedCardStatus } from './types';

type KbKey = { d: string; m?: string; sub?: string; w?: number; dark?: boolean };

export const KB60: KbKey[][] = [
  [{ d: 'Esc', dark: true }, ...'1234567890'.split('').map((c, i) => ({ d: c, m: c, sub: '!@#$%^&*()'[i] })), { d: '⌫', dark: true, w: 1.6 }],
  [{ d: 'Tab', w: 1.6 }, ...'QWERTYUIOP'.split('').map((c) => ({ d: c, m: c })), { d: 'Del', w: 1.4 }],
  [{ d: 'Caps', w: 1.8 }, ...'ASDFGHJKL'.split('').map((c) => ({ d: c, m: c })), { d: '⏎', dark: true, w: 1.8 }],
  [{ d: '⇧', w: 2 }, ...'ZXCVBNM'.split('').map((c) => ({ d: c, m: c })), { d: '⇧', w: 2 }],
  [{ d: 'Ctrl', w: 1.4 }, { d: 'Alt', dark: true, w: 1.4 }, { d: 'space', m: ' ', w: 6 }, { d: 'Alt', dark: true, w: 1.4 }, { d: 'Ctrl', w: 1.4 }],
];

export function platformLogo(p?: string): string {
  const v = (p || 'tiktok').toLowerCase();
  if (v.includes('tiktok')) return '/assets/logo/tik-tok.png';
  if (v.includes('youtube') || v === 'yt') return '/assets/logo/youtube.png';
  if (v.includes('twitch')) return '/assets/logo/twitch.png';
  if (v.includes('kick')) return '/assets/logo/sbot.png';
  // Platform donasi (dipakai widget Donation Alert, aman untuk Pinned juga).
  if (v.includes('saweria')) return '/assets/logo/saweria.png';
  if (v.includes('tiptap')) return '/assets/logo/tiptap.ico';
  if (v.includes('trakteer')) return '/assets/logo/trakteer.png';
  if (v.includes('bagibagi')) return '/assets/logo/bagibagi.png';
  if (v.includes('socialbuzz') || v.includes('sociabuzz')) return '/assets/logo/sociabuzz.png';
  if (v.includes('tako')) return '/assets/logo/tako.png';
  if (v.includes('sibagi')) return '/assets/logo/sibagi.webp';
  return '/assets/logo/tik-tok.png';
}

function youtubeId(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') return u.pathname.split('/').filter(Boolean)[0] || null;
    if (host.endsWith('youtube.com')) {
      if (u.pathname === '/watch') return u.searchParams.get('v');
      const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([^/?#]+)/);
      if (m) return m[1];
    }
  } catch { /* bukan URL valid */ }
  return null;
}

// Nominal donasi di setiap tema. Hanya muncul kalau item.amount diisi
// (Donation Alert); Pinned Chat biasa tidak terpengaruh.
export function PinnedAmount({ value, accent, className = '', style }: {
  value?: string;
  accent: string;
  className?: string;
  style?: CSSProperties;
}) {
  if (!value) return null;
  return (
    <span
      className={`pin-amount shrink-0 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${className}`}
      style={{ background: accent, color: '#000', ...style }}
    >
      {value}
    </span>
  );
}

// Lampiran media donasi: gambar tampil langsung, video/audio bisa diputar,
// link YouTube tampil sebagai kartu thumbnail.
export function PinnedMedia({ media, accent, maxHeight = 220, className = '' }: {
  media?: PinnedCardItem['media'];
  accent: string;
  maxHeight?: number;
  className?: string;
}) {
  if (!media?.url) return null;
  const type = String(media.type || 'link');
  const label = media.title || 'Lampiran dari donatur';

  if (type === 'image') {
    return (
      <a href={media.url} target="_blank" rel="noreferrer" className={`block mt-2 ${className}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={media.url} alt={label} loading="lazy" className="w-full object-cover rounded-xl border border-white/10 bg-black/30" style={{ maxHeight }} />
      </a>
    );
  }

  if (type === 'video') {
    return (
      <video
        src={media.url}
        poster={media.thumbnailUrl}
        controls
        playsInline
        preload="metadata"
        className={`w-full mt-2 rounded-xl border border-white/10 bg-black ${className}`}
        style={{ maxHeight }}
      />
    );
  }

  if (type === 'audio') {
    return (
      <div className={`mt-2 rounded-xl border border-white/10 bg-black/40 px-2 py-1.5 ${className}`}>
        <div className="text-[10px] font-bold text-white/70 truncate mb-1">{label}</div>
        <audio src={media.url} controls preload="metadata" className="w-full" />
      </div>
    );
  }

  const yt = type === 'youtube' ? youtubeId(media.url) : null;
  const thumb = media.thumbnailUrl || (yt ? `https://img.youtube.com/vi/${yt}/hqdefault.jpg` : undefined);
  return (
    <a
      href={media.url}
      target="_blank"
      rel="noreferrer"
      className={`mt-2 flex items-center gap-2 rounded-xl overflow-hidden border border-white/10 bg-black/40 hover:bg-black/60 transition-colors ${className}`}
    >
      {thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumb} alt="" loading="lazy" className="w-20 h-14 object-cover shrink-0" />
      ) : (
        <span className="w-10 h-10 m-2 grid place-items-center rounded-lg bg-white/10 text-white text-lg shrink-0">▶</span>
      )}
      <span className="min-w-0 py-2 pr-3">
        <span className="block text-[9px] font-black uppercase tracking-widest" style={{ color: accent }}>{type === 'youtube' ? 'Video donatur' : 'Lampiran'}</span>
        <span className="block text-[11px] font-bold text-white/80 truncate">{label}</span>
      </span>
    </a>
  );
}

export function pinnedBaseWidth(theme: string): number {
  if (theme === 'island') return 360;
  if (theme === 'minimal' || theme === 'plain') return 560;
  if (theme === 'gta6') return 500;
  if (theme === 'card') return 380;
  return 420;
}

// Bungkus bubble saja dengan outline berputar (bukan seluruh card)
export function SpinWrap({ active, accent, radius, solid, children }: {
  active: boolean;
  accent: string;
  radius: string;
  solid?: boolean;
  children: ReactNode;
}) {
  if (!active) return <>{children}</>;
  return (
    <div className="pin-fx-spin" style={{ '--pin-accent': accent, borderRadius: radius } as CSSProperties}>
      <div className={`pin-fx-inner${solid ? ' pin-fx-inner-solid' : ''}`} style={{ borderRadius: `calc(${radius} - 2px)` }}>
        {children}
      </div>
    </div>
  );
}

export function StatusBody({ status, text }: { status?: PinnedCardStatus; text: string }) {
  if (status === 'loading') {
    return <span className="pin-card-dots"><span /><span /><span /></span>;
  }
  if (status === 'error') {
    return <span className="pin-card-error">{text}</span>;
  }
  return null;
}

export function pinnedTypingState(
  item: PinnedCardItem,
  typing: boolean,
  typedCount: number | undefined,
  status: PinnedCardStatus | undefined,
) {
  const count = typedCount ?? item.comment.length;
  const visible = typing ? item.comment.slice(0, count) : item.comment;
  const showCursor = typing && !status && count < item.comment.length;
  return { count, visible, showCursor };
}
