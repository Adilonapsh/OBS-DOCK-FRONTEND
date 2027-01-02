'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  Gamepad2,
  Gift,
  HelpCircle,
  Info,
  Key,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  LifeBuoy,
  Lightbulb,
  ListChecks,
  ListMusic,
  LogIn,
  Megaphone,
  MessageSquare,
  Mic,
  Monitor,
  Music2,
  PieChart,
  Plug,
  QrCode,
  Rocket,
  Settings2,
  Share2,
  Smartphone,
  Sparkles,
  Target,
  Timer,
  Trophy,
  UserCog,
  UserPlus,
  Video,
  Wallet2,
  Wifi,
  Zap,
} from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
import { FAQ_ITEMS } from '../lib/faq';

const SECTIONS = [
  { id: 'login', label: 'Login & Daftar Akun' },
  { id: 'dashboard', label: 'Kenali Dashboard' },
  { id: 'widget-obs', label: 'Tambah Widget ke OBS' },
  { id: 'kontrol-widget', label: 'Kontrol Widget' },
  { id: 'obs-control', label: 'Hubungkan OBS (Dock)' },
  { id: 'integrasi', label: 'Integrasi Platform' },
  { id: 'daftar-widget', label: 'Widget & Fungsinya' },
  { id: 'troubleshooting', label: 'Tips & Troubleshooting' },
  { id: 'bantuan', label: 'Bantuan & Langkah Lanjut' },
] as const;

type SectionId = (typeof SECTIONS)[number]['id'];

const QUICK_STEPS: { id: SectionId; no: string; title: string; desc: string; icon: React.ElementType }[] = [
  { id: 'login', no: '01', title: 'Login', desc: 'Daftar & masuk ke akun Keluno', icon: LogIn },
  { id: 'widget-obs', no: '02', title: 'Tambah ke OBS', desc: 'Copy URL widget → Browser Source', icon: Layers },
  { id: 'kontrol-widget', no: '03', title: 'Kontrol Widget', desc: 'Atur dari Settings, Dock & HP', icon: Settings2 },
  { id: 'obs-control', no: '04', title: 'Dock Control', desc: 'Hubungkan OBS lewat WebSocket', icon: Monitor },
];

const DASHBOARD_MENUS: { name: string; desc: string; icon: React.ElementType }[] = [
  {
    name: 'Dashboard',
    desc: 'Ringkasan akun, kartu Private Key, dan tombol cepat ke fitur utama.',
    icon: LayoutDashboard,
  },
  {
    name: 'Donasi',
    desc: 'Riwayat donasi masuk dan top donatur. Webhook diatur di menu Connection → Donasi Webhook.',
    icon: Wallet2,
  },
  {
    name: 'Dock',
    desc: 'Pusat kontrol saat live: pindah scene OBS, transisi, mute/unmute audio, toggle source, chat, event, timer, poll, Music Request, dan automation.',
    icon: Monitor,
  },
  {
    name: 'Monitor',
    desc: 'Monitor multi-stream MediaMTX: cek status online/offline server dan stream, lihat preview, lalu buka fullscreen.',
    icon: Video,
  },
  {
    name: 'Widgets',
    desc: 'Katalog semua widget. Dari sini kamu bisa Preview, buka Settings, dan mengambil URL OBS.',
    icon: Layers,
  },
  {
    name: 'Songs',
    desc: 'Kelola lagu untuk Music Request: Liked Songs, Blacklist, dan riwayat lagu yang pernah diputar.',
    icon: Music2,
  },
  {
    name: 'Automation',
    desc: 'Aturan otomasi: pemicu dari subtitle (kata kunci) atau webhook yang menjalankan aksi OBS, Streamer.bot, HTTP, atau delay.',
    icon: Zap,
  },
  {
    name: 'Connection',
    desc: 'Pengaturan koneksi: OBS Studio, Streamer.bot, TikTok, Hyperate (heart rate), server MediaMTX, dan Donasi Webhook.',
    icon: Wifi,
  },
  {
    name: 'Streamer.bot',
    desc: 'Mapping event TikTok, donasi, dan widget ke action Streamer.bot (DoAction), lalu uji dengan tombol Tes.',
    icon: Plug,
  },
  {
    name: 'Account',
    desc: 'Profil akun (username, email, avatar, zona waktu), ganti password, dan hapus akun.',
    icon: UserCog,
  },
];

const WIDGET_LIST: { name: string; desc: string; tag: string; icon: React.ElementType }[] = [
  {
    name: 'Chat Overlay',
    desc: 'Chat live TikTok + Streamer.bot (Twitch/YouTube/Kick) dengan tema, avatar, dan logo platform.',
    tag: 'Interaktif',
    icon: MessageSquare,
  },
  {
    name: 'Donation Alert',
    desc: 'Kartu notifikasi donasi dari webhook Saweria, TipTap, Trakteer, BagiBagi, SocialBuzz, Tako, dan SiBagi.',
    tag: 'Donasi',
    icon: Wallet2,
  },
  {
    name: 'Event Overlay',
    desc: 'Animasi event Join, Gift, dan Like dari TikTok maupun Streamer.bot.',
    tag: 'Alert',
    icon: Gift,
  },
  {
    name: 'Follow Overlay',
    desc: 'Alert follow/member dengan suara kustom: TikTok atau Twitch/YouTube via Streamer.bot.',
    tag: 'Alert',
    icon: UserPlus,
  },
  {
    name: 'Timer',
    desc: 'Timer Pomodoro/subathon dengan beberapa tema yang sinkron dengan kontrol di Dock.',
    tag: 'Utilitas',
    icon: Timer,
  },
  {
    name: 'Task List',
    desc: 'Daftar tugas atau target live yang tampil di layar.',
    tag: 'Utilitas',
    icon: ListChecks,
  },
  {
    name: 'Poll Widget',
    desc: 'Polling interaktif 2–6 opsi; penonton memilih lewat chat (ketik 1–6).',
    tag: 'Interaktif',
    icon: PieChart,
  },
  {
    name: 'Games - Trivia',
    desc: 'Kuis trivia live dengan voting topik, jawaban lewat chat, dan leaderboard.',
    tag: 'Interaktif',
    icon: Gamepad2,
  },
  {
    name: 'Clock Widget',
    desc: 'Jam digital 3 baris dengan format bebas, zona waktu, dan warna per baris.',
    tag: 'Utilitas',
    icon: Clock,
  },
  {
    name: 'Media Player Widget',
    desc: 'Now Playing dari aplikasi di PC (Spotify/YouTube/VLC) via SMTC Bridge, dengan 11 tema.',
    tag: 'Media',
    icon: Music2,
  },
  {
    name: 'Lyrics Widget',
    desc: 'Lirik tersinkron ala karaoke dari LRCLIB; sumber lagu bisa SMTC, Music Request, atau Auto.',
    tag: 'Media',
    icon: ListMusic,
  },
  {
    name: 'Info Slides',
    desc: 'Slide sponsor atau aturan yang berputar otomatis dengan badge dan progress dots.',
    tag: 'Info',
    icon: LayoutGrid,
  },
  {
    name: 'Ticker',
    desc: 'Running text pengumuman/sponsor dengan kecepatan, jeda, dan arah yang bisa diatur.',
    tag: 'Info',
    icon: Megaphone,
  },
  {
    name: 'Realtime Subtitle',
    desc: 'Subtitle live hasil speech-to-text dari mikrofon dengan beberapa gaya bubble.',
    tag: 'Interaktif',
    icon: Monitor,
  },
  {
    name: 'Stinger Transition',
    desc: 'Transisi scene full-screen 1920×1080 dengan 6 tema: wipe, iris, curtain, flash, emote, dan spotlight.',
    tag: 'Transisi',
    icon: Sparkles,
  },
  {
    name: 'Social Rotator',
    desc: 'Rotasi handle Instagram, TikTok, YouTube, Twitch, dan Discord.',
    tag: 'Info',
    icon: Share2,
  },
  {
    name: 'Pinned Chat',
    desc: 'Menampilkan chat yang di-pin dari Dock dan sinkron secara real-time.',
    tag: 'Interaktif',
    icon: MessageSquare,
  },
  {
    name: 'Speak AI',
    desc: 'Pesan chat yang di-Speak dari Dock dibalas dengan AI/TTS dan ditampilkan di layar.',
    tag: 'Interaktif',
    icon: Mic,
  },
  {
    name: 'View Counter',
    desc: 'Total penonton gabungan TikTok, Twitch, YouTube, dan Kick.',
    tag: 'Info',
    icon: Eye,
  },
  {
    name: 'Goals',
    desc: 'Progress bar target Follow, Subs, Like, atau Donasi yang update real-time.',
    tag: 'Progress',
    icon: Target,
  },
  {
    name: 'Music Request',
    desc: 'Antrean lagu dari penonton via chat !song, lengkap dengan player yang dikontrol dari Dock.',
    tag: 'Media',
    icon: Music2,
  },
  {
    name: 'QR Code',
    desc: 'QR statis untuk donasi, link, atau sosial dengan logo dan tema custom.',
    tag: 'Utilitas',
    icon: QrCode,
  },
  {
    name: 'Heartrate',
    desc: 'Overlay detak jantung via Hyperate dengan beberapa tema dan threshold alert.',
    tag: 'Info',
    icon: Activity,
  },
  {
    name: 'Custom Overlay',
    desc: 'Gabungkan banyak widget dalam satu canvas, atur posisi/ukuran bebas, dan pakai satu URL OBS.',
    tag: 'Lanjutan',
    icon: Layers,
  },
  {
    name: 'Valorant Rank',
    desc: 'Kartu statistik ranked Valorant: RR, W/L, winrate, dan streak.',
    tag: 'Info',
    icon: Trophy,
  },
  {
    name: 'Donation Leaderboard',
    desc: 'Daftar top donatur dari donasi webhook dengan total nominal per donatur.',
    tag: 'Donasi',
    icon: BarChart3,
  },
  {
    name: 'Stream Bar',
    desc: 'Bar overlay lebar: rotasi activity/now playing, marquee welcome & rules, alert, dan goals.',
    tag: 'Info',
    icon: Video,
  },
];

const TROUBLESHOOTING: { q: string; a: React.ReactNode }[] = [
  {
    q: 'Widget tidak muncul atau layar hitam di OBS',
    a: (
      <>
        Pastikan URL yang ditempel adalah URL dari tombol <b>Copy URL</b> / <b>Copy OBS URL</b> di halaman
        Settings widget atau ikon copy di URL bar (bukan link Preview). URL OBS harus memuat{' '}
        <Code>key=PRIVATE_KEY</Code> dan <Code>obs=1</Code>. Cek juga Width dan Height di Browser Source tidak
        0, lalu klik kanan source → <b>Refresh</b>.
      </>
    ),
  },
  {
    q: 'Perubahan setting tidak terlihat di OBS',
    a: (
      <>
        Pengaturan tampilan widget (tema, teks, warna, font, durasi) tidak tersinkron otomatis ke OBS — semua
        nilainya dikirim lewat parameter URL. Setelah mengubah setting, klik <b>Copy URL</b> /{' '}
        <b>Copy OBS URL</b> (atau ikon copy di URL bar), ganti URL di Browser Source OBS, lalu klik kanan
        source → <b>Refresh</b>. Pengaturan berbasis data yang tersimpan di server (webhook donasi, pengaturan
        lagu Music Request, offset lirik) berlaku tanpa menyalin ulang URL. Pastikan juga koneksi internet
        stabil.
      </>
    ),
  },
  {
    q: 'Dock tidak bisa mengontrol OBS',
    a: (
      <>
        Buka OBS → <b>Tools → WebSocket Server Settings</b> dan pastikan <b>Enable WebSocket server</b>{' '}
        tercentang. Di Keluno, buka menu <b>Connection → OBS Studio</b>, isi Address <Code>127.0.0.1</Code>,
        Port <Code>4455</Code>, dan Password yang sama dengan OBS, lalu klik <b>Test</b>. Pastikan OBS Studio
        versi 28 atau lebih baru. Kalau Dock dibuka dari HP, isi Address dengan IP lokal komputer OBS.
      </>
    ),
  },
  {
    q: 'Suara alert tidak terdengar',
    a: (
      <>
        Di pengaturan Browser Source OBS, aktifkan opsi <b>Control audio via OBS</b>, lalu cek volume source
        tersebut di panel <b>Audio Mixer</b> OBS (pastikan tidak mute dan slider tidak di 0). Beberapa browser
        juga memblokir audio sebelum ada interaksi; refresh Browser Source setelah pengaturan disimpan.
      </>
    ),
  },
  {
    q: 'OBS terasa berat atau RAM terus naik',
    a: (
      <>
        Aktifkan <b>Shutdown source when not visible</b> dan/atau <b>Refresh browser when scene becomes
        active</b> pada Browser Source yang jarang tampil. Pisahkan widget berat ke scene tersendiri,
        perkecil ukuran Browser Source sesuai kebutuhan (tidak selalu 1920×1080), dan hindari membuka banyak
        URL Preview di browser.
      </>
    ),
  },
  {
    q: 'Private key bocor atau ingin ganti',
    a: (
      <>
        Buka <b>Dashboard</b>, klik <b>Regenerate</b> pada kartu Private Key lalu konfirmasi. Key lama akan
        tidak berlaku, jadi perbarui URL OBS di semua Browser Source dan akses Mobile Dock dengan key yang
        baru. Jangan pernah membagikan private key ke orang lain.
      </>
    ),
  },
  {
    q: 'Stinger tidak terputar otomatis di OBS',
    a: (
      <>
        Pastikan Browser Source memakai URL OBS stinger dengan ukuran <b>1920×1080</b>. Stinger diputar saat
        Browser Source di-refresh atau saat scene diaktifkan kembali. Di OBS, gunakan <b>Scene Transition</b>{' '}
        jenis <b>Stinger</b> dan atur titik tengah (hold) sekitar 0.9–1.6 detik sesuai kecepatan animasi di
        halaman Settings.
      </>
    ),
  },
  {
    q: 'Tidak bisa login atau lupa password',
    a: (
      <>
        Di halaman login, klik <b>Lupa password</b> lalu ikuti link reset yang dikirim ke email (cek folder
        spam). Jika akun mendaftar lewat Google, gunakan tombol <b>Masuk dengan Google</b>. Masih terkendala?
        Kirim laporan lewat halaman <Link href="/support" className="text-[#005ea6] font-bold hover:underline">Support</Link>.
      </>
    ),
  },
];

function Code({ children }: { children: React.ReactNode }) {
  return (
    <code className="px-1.5 py-0.5 rounded-md bg-[#f1f5f9] border border-[#e2e8f0] text-[11.5px] font-mono font-semibold text-[#005ea6] break-all">
      {children}
    </code>
  );
}

function Callout({
  tone = 'tip',
  title,
  children,
}: {
  tone?: 'tip' | 'info' | 'warn';
  title?: string;
  children: React.ReactNode;
}) {
  const styles =
    tone === 'warn'
      ? 'bg-amber-50 border-amber-200 text-amber-900'
      : tone === 'info'
        ? 'bg-white border-[#e2e8f0] text-[#475569]'
        : 'bg-[#f0f9ff] border-[#bae6fd] text-[#0c4a6e]';
  const Icon = tone === 'warn' ? AlertTriangle : tone === 'info' ? Info : Lightbulb;
  const iconColor = tone === 'warn' ? 'text-amber-600' : 'text-[#005ea6]';
  return (
    <div className={`flex items-start gap-3 rounded-2xl border p-4 ${styles}`}>
      <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`} />
      <div className="min-w-0 text-[12.5px] leading-relaxed">
        {title && <div className="font-extrabold text-[#0a0e1a] mb-0.5">{title}</div>}
        {children}
      </div>
    </div>
  );
}

function Step({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-4 bg-white border border-[#e2e8f0] rounded-2xl p-4 sm:p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
      <span className="w-7 h-7 rounded-lg bg-[#005ea6] text-white grid place-items-center text-[11px] font-black shrink-0">
        {n}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-[13.5px] font-extrabold text-[#0a0e1a] leading-snug">{title}</h3>
        <div className="mt-1.5 text-[12.5px] text-[#475569] leading-relaxed space-y-2">{children}</div>
      </div>
    </div>
  );
}

function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <Check className="w-3.5 h-3.5 text-[#005ea6] shrink-0 mt-[3px]" />
      <span className="min-w-0">{children}</span>
    </li>
  );
}

function GuideSection({
  id,
  step,
  title,
  lead,
  children,
}: {
  id: SectionId;
  step: number;
  title: string;
  lead?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24">
      <div className="flex items-start gap-3.5">
        <span className="hidden sm:grid w-9 h-9 rounded-xl bg-[#DDF1FF] border border-[#b9e0fb] text-[#005ea6] place-items-center text-[12px] font-black shrink-0 mt-0.5">
          {String(step).padStart(2, '0')}
        </span>
        <div className="min-w-0">
          <h2 className="text-[clamp(1.25rem,2.4vw,1.65rem)] font-extrabold tracking-[-0.02em] text-[#0a0e1a] leading-tight">
            {title}
          </h2>
          {lead && (
            <p className="mt-2 text-[13px] sm:text-[13.5px] text-[#64748b] leading-relaxed max-w-[680px]">
              {lead}
            </p>
          )}
        </div>
      </div>
      <div className="mt-5 space-y-3.5 sm:pl-[50px]">{children}</div>
    </section>
  );
}

function SubHeading({ icon: Icon, children }: { icon: React.ElementType; children: React.ReactNode }) {
  return (
    <h3 className="flex items-center gap-2 text-[12px] font-black uppercase tracking-widest text-[#0a0e1a] pt-1">
      <span className="w-6 h-6 rounded-lg bg-[#DDF1FF] text-[#005ea6] grid place-items-center shrink-0">
        <Icon className="w-3.5 h-3.5" />
      </span>
      {children}
    </h3>
  );
}

export default function HowToUsePage() {
  const [active, setActive] = useState<SectionId>('login');
  const [openTrouble, setOpenTrouble] = useState<number | null>(0);
  const [loggedIn, setLoggedIn] = useState(false);
  // Kunci scroll-spy selama smooth scroll dari klik daftar isi berlangsung,
  // supaya highlight tidak ikut berpindah lewat section di tengah jalan (flicker).
  const spyLockRef = useRef<SectionId | null>(null);
  const spySafetyTimerRef = useRef<number | null>(null);
  const spyReleaseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    try {
      const supabase = createClient();
      supabase.auth
        .getSession()
        .then(({ data }) => {
          if (alive) setLoggedIn(Boolean(data.session));
        })
        .catch(() => {});
    } catch {
      // env belum tersedia — tetap tampilkan CTA default
    }
    return () => {
      alive = false;
    };
  }, []);

  // Scroll-spy untuk daftar isi
  useEffect(() => {
    const releaseLock = () => {
      if (spyReleaseTimerRef.current !== null) {
        window.clearTimeout(spyReleaseTimerRef.current);
        spyReleaseTimerRef.current = null;
      }
      if (spySafetyTimerRef.current !== null) {
        window.clearTimeout(spySafetyTimerRef.current);
        spySafetyTimerRef.current = null;
      }
      spyLockRef.current = null;
    };
    const onScroll = () => {
      // Saat smooth scroll dari klik TOC masih berjalan, tahan highlight di target.
      // Lepas kunci setelah scroll berhenti (debounce), lalu spy aktif lagi untuk scroll manual.
      if (spyLockRef.current !== null) {
        if (spyReleaseTimerRef.current !== null) {
          window.clearTimeout(spyReleaseTimerRef.current);
        }
        spyReleaseTimerRef.current = window.setTimeout(releaseLock, 140);
        return;
      }
      const offset = 150;
      let current: SectionId = SECTIONS[0].id;
      for (const s of SECTIONS) {
        const el = document.getElementById(s.id);
        if (el && el.getBoundingClientRect().top <= offset) current = s.id;
      }
      setActive(current);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      releaseLock();
    };
  }, []);

  const goTo = useCallback((id: SectionId) => {
    const el = document.getElementById(id);
    if (!el) return;
    setActive(id);
    spyLockRef.current = id;
    if (spyReleaseTimerRef.current !== null) {
      window.clearTimeout(spyReleaseTimerRef.current);
      spyReleaseTimerRef.current = null;
    }
    if (spySafetyTimerRef.current !== null) {
      window.clearTimeout(spySafetyTimerRef.current);
    }
    // Fallback: kalau target sudah di posisi (tidak ada event scroll), kunci tetap dilepas.
    spySafetyTimerRef.current = window.setTimeout(() => {
      spyLockRef.current = null;
      spySafetyTimerRef.current = null;
    }, 2500);
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const popularFaq = useMemo(() => FAQ_ITEMS.slice(0, 4), []);
  const primaryHref = loggedIn ? '/dashboard' : '/register';
  const primaryLabel = loggedIn ? 'Buka Dashboard' : 'Mulai Gratis';
  const loginHref = loggedIn ? '/dashboard' : '/login';
  const loginLabel = loggedIn ? 'Ke Dashboard' : 'Masuk';

  return (
    <div className="min-h-screen bg-[#f8fafc] text-[#0f172a]">
      {/* ===== Header ===== */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur border-b border-[#e2e8f0]">
        <div className="max-w-[1120px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link href="/" className="inline-flex items-center shrink-0" aria-label="Keluno">
            <Image
              src="/assets/logo/Keluno_Wordmark.webp"
              alt="Keluno"
              width={200}
              height={81}
              className="h-9 w-auto object-contain"
              priority
            />
          </Link>

          <nav className="hidden md:flex items-center gap-0.5" aria-label="Navigasi utama">
            <Link
              href="/"
              className="px-3.5 py-2 rounded-full text-[13px] font-semibold text-[#334155] hover:text-[#0f172a] hover:bg-[#f1f5f9] transition-colors"
            >
              Beranda
            </Link>
            <Link
              href="/how-to-use"
              aria-current="page"
              className="px-3.5 py-2 rounded-full text-[13px] font-bold bg-[#DDF1FF] text-[#005ea6]"
            >
              Cara Pakai
            </Link>
            <Link
              href="/faq"
              className="px-3.5 py-2 rounded-full text-[13px] font-semibold text-[#334155] hover:text-[#0f172a] hover:bg-[#f1f5f9] transition-colors"
            >
              FAQ
            </Link>
            <Link
              href="/support"
              className="px-3.5 py-2 rounded-full text-[13px] font-semibold text-[#334155] hover:text-[#0f172a] hover:bg-[#f1f5f9] transition-colors"
            >
              Support
            </Link>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <Link
              href="/"
              className="sm:hidden inline-flex items-center justify-center w-9 h-9 rounded-full text-[#334155] hover:bg-[#f1f5f9] transition-colors"
              aria-label="Beranda"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <Link
              href={loginHref}
              className="hidden sm:inline-flex items-center h-9 px-3.5 rounded-full border border-[#e2e8f0] bg-white text-[12px] font-bold text-[#334155] hover:border-[#cbd5e1] hover:text-[#0f172a] transition-colors"
            >
              {loginLabel}
            </Link>
            <Link
              href={primaryHref}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-[#005ea6] hover:bg-[#004a8c] text-white text-[12px] font-bold transition-colors"
            >
              {primaryLabel} <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* ===== Hero ===== */}
      <section className="relative overflow-hidden border-b border-[#e2e8f0] bg-[#f8fafc]">
        <div
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            background:
              'radial-gradient(600px 260px at 12% 0%, rgba(142,203,245,0.35), transparent 70%), radial-gradient(520px 240px at 90% 20%, rgba(0,94,166,0.10), transparent 70%)',
          }}
          aria-hidden="true"
        />
        <div className="relative max-w-[1120px] mx-auto px-4 sm:px-6 pt-12 pb-10 sm:pt-16 sm:pb-12">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#DDF1FF] border border-[#b9e0fb] text-[10px] font-black uppercase tracking-widest text-[#005ea6]">
            <BookOpen className="w-3.5 h-3.5" /> Panduan Pengguna
          </span>
          <h1 className="mt-4 max-w-[760px] text-[clamp(1.9rem,5vw,3rem)] font-extrabold tracking-[-0.03em] text-[#0a0e1a] leading-[1.12]">
            Cara pakai Keluno dari login sampai live
          </h1>
          <p className="mt-3.5 max-w-[640px] text-[14px] sm:text-[15px] text-[#64748b] leading-relaxed">
            Ikuti langkah singkat di bawah untuk masuk ke akun, memasang widget sebagai Browser Source di
            OBS, mengontrol widget saat live, sampai mengatasi kendala yang sering muncul.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <Link
              href={primaryHref}
              className="inline-flex items-center gap-2 h-11 px-5 rounded-full bg-[#005ea6] hover:bg-[#004a8c] text-white text-[13px] font-bold shadow-[0_6px_18px_rgba(0,94,166,0.28)] transition-colors"
            >
              {loggedIn ? <LayoutDashboard className="w-4 h-4" /> : <Rocket className="w-4 h-4" />}
              {primaryLabel}
            </Link>
            <button
              type="button"
              onClick={() => goTo('widget-obs')}
              className="inline-flex items-center gap-2 h-11 px-5 rounded-full bg-white border border-[#e2e8f0] hover:border-[#cbd5e1] text-[13px] font-bold text-[#0f172a] transition-colors"
            >
              Langsung ke OBS <ArrowRight className="w-4 h-4 text-[#005ea6]" />
            </button>
            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-[#64748b] sm:ml-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#005ea6]" /> Gratis • Tanpa kartu kredit
            </span>
          </div>

          <div className="mt-8 grid grid-cols-2 lg:grid-cols-4 gap-3">
            {QUICK_STEPS.map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => goTo(q.id)}
                className="group text-left bg-white border border-[#e2e8f0] hover:border-[#8ecbf5] rounded-2xl p-4 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="w-9 h-9 rounded-xl bg-[#e0f2fe] border border-[#bae6fd] text-[#005ea6] grid place-items-center">
                    <q.icon className="w-4 h-4" />
                  </span>
                  <span className="text-[10px] font-black tracking-widest text-[#64748b]">{q.no}</span>
                </div>
                <div className="mt-3 text-[13px] font-extrabold text-[#0a0e1a]">{q.title}</div>
                <div className="mt-0.5 text-[11.5px] text-[#64748b] leading-snug">{q.desc}</div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* ===== Body ===== */}
      <main className="max-w-[1120px] mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <div className="grid lg:grid-cols-[236px_minmax(0,1fr)] gap-8 lg:gap-10">
          {/* TOC desktop */}
          <aside className="hidden lg:block">
            <div className="sticky top-24">
              <p className="text-[10px] font-black uppercase tracking-widest text-[#64748b] mb-3">
                Isi panduan
              </p>
              <nav className="space-y-1" aria-label="Isi panduan">
                {SECTIONS.map((s, i) => {
                  const isActive = active === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => goTo(s.id)}
                      aria-current={isActive ? 'true' : undefined}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-[12px] font-bold border transition-colors ${
                        isActive
                          ? 'bg-[#DDF1FF] text-[#005ea6] border-[#b9e0fb]'
                          : 'text-[#64748b] hover:bg-white hover:text-[#0f172a] border-transparent'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-md grid place-items-center text-[9px] font-black shrink-0 ${
                          isActive ? 'bg-[#005ea6] text-white' : 'bg-[#e2e8f0] text-[#475569]'
                        }`}
                      >
                        {i + 1}
                      </span>
                      <span className="min-w-0 leading-snug">{s.label}</span>
                    </button>
                  );
                })}
              </nav>
              <div className="mt-5 bg-white border border-[#e2e8f0] rounded-2xl p-4">
                <p className="text-[12.5px] font-extrabold text-[#0a0e1a]">Masih ada yang bingung?</p>
                <p className="text-[11.5px] text-[#64748b] mt-1 leading-relaxed">
                  Tim support siap bantu kalau ada langkah yang macet.
                </p>
                <Link
                  href="/support"
                  className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-[#005ea6] hover:text-[#004a8c]"
                >
                  Hubungi support <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </div>
          </aside>

          <div className="min-w-0 space-y-14">
            {/* TOC mobile */}
            <div className="lg:hidden -mt-2">
              <p className="text-[10px] font-black uppercase tracking-widest text-[#64748b] mb-2">
                Isi panduan
              </p>
              <div className="flex gap-2 overflow-x-auto pb-2 -mx-1 px-1">
                {SECTIONS.map((s, i) => {
                  const isActive = active === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => goTo(s.id)}
                      className={`shrink-0 inline-flex items-center gap-2 h-9 px-3.5 rounded-full text-[11.5px] font-bold border transition-colors ${
                        isActive
                          ? 'bg-[#005ea6] text-white border-[#005ea6]'
                          : 'bg-white text-[#475569] border-[#e2e8f0]'
                      }`}
                    >
                      <span className="font-black opacity-70">{i + 1}</span>
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 1. Login */}
            <GuideSection
              id="login"
              step={1}
              title="Login & daftar akun"
              lead="Satu akun Keluno dipakai untuk semua perangkat. Setelah login, kamu bisa mengakses Dock, katalog widget, private key, serta pengaturan koneksi dan integrasi dari satu akun."
            >
              <div className="space-y-3">
                <Step n={1} title="Buat akun baru">
                  <p>
                    Klik <b>Mulai Gratis</b> di pojok kanan atas halaman ini (atau buka{' '}
                    <Code>/register</Code>). Isi <b>Username</b>, <b>Email</b>, <b>Password</b> minimal 6
                    karakter, lalu ulangi password. Kamu juga bisa daftar lebih cepat lewat tombol{' '}
                    <b>Daftar dengan Google</b>.
                  </p>
                </Step>
                <Step n={2} title="Verifikasi email (jika diminta)">
                  <p>
                    Kalau verifikasi email sedang aktif, buka inbox dan klik link konfirmasi dari Keluno. Link
                    tersebut otomatis mengaktifkan sesi dan membawamu ke Dashboard.
                  </p>
                </Step>
                <Step n={3} title="Masuk ke akun">
                  <p>
                    Buka halaman <Code>/login</Code>, lalu masuk dengan email & password atau tombol{' '}
                    <b>Masuk dengan Google</b>. Lupa password? Klik <b>Lupa password</b> untuk menerima link
                    reset lewat email.
                  </p>
                </Step>
                <Step n={4} title="Kenali sesi login">
                  <p>
                    Setelah masuk, kamu akan diarahkan ke Dashboard. Sesi tersimpan di browser yang kamu pakai;
                    tombol <b>Keluar</b> ada di bagian bawah sidebar. Gunakan akun yang sama di PC dan HP supaya
                    Dock dan Mobile Dock memakai private key yang sama.
                  </p>
                </Step>
              </div>
              <Callout tone="info" title="Checklist Panduan di Dashboard">
                Di kunjungan pertama, Dashboard menampilkan checklist <b>Panduan</b> berisi langkah cepat:
                hubungkan OBS Studio, hubungkan TikTok, tambahkan widget, dan (opsional) hubungkan Streamer.bot.
                Kamu bisa membukanya lagi lewat tombol <b>Panduan</b> di bawah halaman Dashboard.
              </Callout>
            </GuideSection>

            <div className="h-px bg-[#e2e8f0]" />

            {/* 2. Dashboard */}
            <GuideSection
              id="dashboard"
              step={2}
              title="Kenali menu di dashboard"
              lead="Setelah login, sidebar menampilkan Dashboard dan Donasi, lalu grup Tools (Dock, Monitor, Widgets, Songs, Automation), Setup (Connection), Integrasi (Streamer.bot), dan Account. Berikut fungsi tiap menunya:"
            >
              <div className="grid sm:grid-cols-2 gap-3">
                {DASHBOARD_MENUS.map((m) => (
                  <div
                    key={m.name}
                    className="bg-white border border-[#e2e8f0] rounded-2xl p-4 flex gap-3.5"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#e0f2fe] border border-[#bae6fd] text-[#005ea6] grid place-items-center shrink-0">
                      <m.icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[13px] font-extrabold text-[#0a0e1a]">{m.name}</h3>
                      <p className="mt-1 text-[12px] text-[#64748b] leading-relaxed">{m.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              <Callout tone="tip" title="Mulai dari kartu Private Key">
                Di Dashboard ada kartu <b>Private Key</b>. Key ini dipakai untuk mengunci akses Dock, Mobile
                Dock, dan URL OBS milikmu. Tampilkan atau copy hanya saat kamu memerlukannya — jangan
                dibagikan ke siapa pun.
              </Callout>
            </GuideSection>

            <div className="h-px bg-[#e2e8f0]" />

            {/* 3. Widget ke OBS */}
            <GuideSection
              id="widget-obs"
              step={3}
              title="Tambahkan widget ke OBS"
              lead="Semua widget Keluno tampil di OBS lewat Browser Source standar — tidak perlu plugin tambahan. Ada dua cara mengambil URL-nya: copy dari halaman Settings atau drag langsung ke OBS."
            >
              <div className="space-y-3">
                <Step n={1} title="Pilih widget di menu Widgets">
                  <p>
                    Buka menu <b>Widgets</b> di sidebar. Gunakan pencarian atau filter kategori untuk menemukan
                    widget yang kamu butuhkan. Klik <b>Preview</b> untuk melihat tampilan simulasi, atau{' '}
                    <b>Settings</b> untuk mulai mengatur tema, teks, warna, dan perilaku widget.
                  </p>
                </Step>
                <Step n={2} title="Salin URL OBS">
                  <p>
                    Di halaman Settings widget, klik tombol <b>Copy URL</b> di panel pengaturan (di beberapa
                    widget dan di Editor tertulis <b>Copy OBS URL</b>), atau klik ikon copy di URL bar bagian
                    atas. Alternatifnya, di katalog maupun halaman Settings ada tombol <b>Drag ke OBS</b>: tahan
                    tombol itu lalu lepas ke panel <b>Sources</b> di OBS untuk menambahkan Browser Source
                    sekaligus.
                  </p>
                  <p>
                    URL OBS sudah berisi <Code>key=PRIVATE_KEY</Code> dan parameter <Code>obs=1</Code> supaya
                    background transparan dan data yang tampil adalah data live. Setiap kali mengubah setting
                    tampilan, salin ulang URL-nya dan ganti URL di Browser Source OBS (lihat bagian{' '}
                    <b>Kontrol Widget</b>).
                  </p>
                  <div className="rounded-2xl bg-[#0a0e1a] border border-[#1e293b] p-4 mt-1">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[9px] font-black uppercase tracking-widest text-[#94a3b8]">
                        Contoh URL OBS
                      </span>
                      <span className="text-[9px] font-black uppercase tracking-widest text-[#8ecbf5]">
                        transparan • live
                      </span>
                    </div>
                    <code className="block text-[11.5px] sm:text-[12px] font-mono text-[#bae6fd] break-all leading-relaxed">
                      {'https://<host-keluno>/widgets/chat/display?key='}
                      <span className="text-white font-bold">PRIVATE_KEY</span>
                      {'&obs=1'}
                    </code>
                  </div>
                </Step>
                <Step n={3} title="Tambahkan Browser Source di OBS">
                  <p>
                    Buka OBS Studio → panel <b>Sources</b> → klik <b>+</b> → pilih <b>Browser</b> → klik{' '}
                    <b>Create New</b> → beri nama (misalnya <b>KL - Chat</b>) → <b>OK</b>. Tempel URL OBS ke
                    kolom <b>URL</b>.
                  </p>
                </Step>
                <Step n={4} title="Atur ukuran & opsi Browser Source">
                  <ul className="space-y-2">
                    <Bullet>
                      <b>Width</b> dan <b>Height</b>: gunakan <b>1920×1080</b> untuk overlay penuh, atau
                      sesuaikan dengan ukuran widget (misalnya chat/alert boleh lebih kecil). Pastikan nilainya
                      tidak 0.
                    </Bullet>
                    <Bullet>
                      Opsional: centang <b>Shutdown source when not visible</b> atau{' '}
                      <b>Refresh browser when scene becomes active</b> kalau ingin menghemat resource saat
                      scene tidak tampil.
                    </Bullet>
                    <Bullet>
                      Kalau widget mengeluarkan suara (alert/event/donasi), centang{' '}
                      <b>Control audio via OBS</b> lalu atur volumenya di Audio Mixer OBS.
                    </Bullet>
                  </ul>
                </Step>
                <Step n={5} title="Klik OK dan atur posisi">
                  <p>
                    Widget akan langsung tampil di preview OBS, dan data live-nya (chat, alert, penonton, dll.)
                    ter-update secara real-time. Atur posisi/ukuran lewat klik kanan source → <b>Transform</b>.
                    Setelah pas, kunci source (klik kanan → <b>Lock</b>) supaya tidak bergeser saat mengedit
                    scene.
                  </p>
                </Step>
              </div>

              <Callout tone="warn" title="Jangan pakai URL Preview untuk OBS">
                Tombol <b>Preview</b> membuka tampilan simulasi dengan data dummy. Untuk OBS, selalu pakai URL
                dari tombol <b>Copy URL</b> / <b>Copy OBS URL</b> (atau ikon copy di URL bar) yang mengandung{' '}
                <Code>key=...</Code> dan <Code>obs=1</Code> agar data live dan background transparan.
              </Callout>
              <Callout tone="tip" title="Satu widget, satu Browser Source">
                Kamu bisa menambahkan banyak widget sekaligus. Beri nama yang konsisten (mis. <b>KL - Chat</b>,{' '}
                <b>KL - Ticker</b>, <b>KL - Stinger</b>) supaya mudah dicari di panel Sources. Semua widget
                memakai private key yang sama sehingga otomatis terhubung ke room akunmu.
              </Callout>
            </GuideSection>

            <div className="h-px bg-[#e2e8f0]" />

            {/* 4. Kontrol widget */}
            <GuideSection
              id="kontrol-widget"
              step={4}
              title="Kontrol widget saat live"
              lead="Widget bisa diatur dari halaman Settings, dikendalikan langsung dari Dock, atau dari HP lewat Mobile Dock. Semuanya memakai private key yang sama."
            >
              <SubHeading icon={Settings2}>A. Atur tampilan lewat halaman Settings</SubHeading>
              <div className="bg-white border border-[#e2e8f0] rounded-2xl p-4 sm:p-5 text-[12.5px] text-[#475569] leading-relaxed space-y-2.5">
                <p>
                  Buka <b>Widgets</b> → pilih widget → <b>Settings</b>. Ubah tema, warna, font, teks, durasi,
                  atau opsi lain yang tersedia — perubahan langsung tersimpan di browser kamu (tidak ada tombol
                  Simpan). Pengaturan tampilan ini tidak disimpan di akun dan tidak dikirim ke OBS lewat
                  WebSocket; nilainya dimasukkan ke parameter URL.
                </p>
                <p>
                  Jadi setiap selesai mengubah setting, klik <b>Copy URL</b> (di beberapa widget dan di Editor
                  tertulis <b>Copy OBS URL</b>) atau ikon copy di URL bar, lalu ganti URL Browser Source di OBS
                  dan klik <b>Refresh</b>. <b>Custom Overlay</b> di Editor mengikuti alur yang sama: setelah
                  mengubah layer, klik <b>Copy OBS URL</b> dan tempel ulang di OBS.
                </p>
              </div>
              <Callout tone="info" title="Pengecualian: pengaturan berbasis data">
                Beberapa pengaturan tersimpan di server per room dan berlaku real-time tanpa menyalin ulang
                URL, misalnya konfigurasi webhook donasi (Connection → Donasi Webhook), pengaturan lagu/filter{' '}
                <b>Music Request</b>, dan offset lirik. Pengecualian ini tidak berlaku untuk tema, warna, font,
                atau teks tampilan.
              </Callout>

              <SubHeading icon={Monitor}>B. Kontrol langsung dari Dock</SubHeading>
              <div className="bg-white border border-[#e2e8f0] rounded-2xl p-4 sm:p-5 text-[12.5px] text-[#475569] leading-relaxed space-y-2.5">
                <p>
                  Buka menu <b>Dock</b> di sidebar. Di sini kamu bisa mengendalikan OBS (pindah scene, transisi,
                  mute/unmute audio, toggle source) selama OBS sudah terhubung, memantau chat TikTok, Twitch,
                  dan YouTube, memicu event/gift/follow, mengatur timer, poll, Music Request, hingga automation.
                </p>
                <p>
                  Semua aksi dari Dock langsung tampil di overlay OBS karena terhubung ke room private key yang
                  sama. Kalau OBS belum terhubung, lihat bagian <b>Hubungkan OBS (Dock)</b> di bawah.
                </p>
              </div>

              <SubHeading icon={Smartphone}>C. Kontrol dari HP (Mobile Dock)</SubHeading>
              <div className="bg-white border border-[#e2e8f0] rounded-2xl p-4 sm:p-5 text-[12.5px] text-[#475569] leading-relaxed space-y-2.5">
                <p>
                  Buka halaman <Code>/mobile-dock</Code> di browser HP. Akses dikunci private key: tempel
                  private key saat diminta, atau buka link dengan parameter <Code>?key=PRIVATE_KEY</Code>.
                  Login dengan akun yang sama di HP juga membuka akses.
                </p>
                <p>
                  Mobile Dock dioptimalkan untuk layar sentuh dengan panel seperti <b>Deck</b>, <b>Control</b>,{' '}
                  <b>OBS</b> (streaming, recording, Studio Mode, pindah scene, toggle source), <b>Alert</b>,{' '}
                  <b>Monitor</b>, <b>Chat</b>, <b>Music</b>, <b>Timer</b>, <b>Task</b>, <b>Poll</b>,{' '}
                  <b>Games</b>, dan <b>Chat Feed</b> — praktis untuk kontrol cepat saat live tanpa menyentuh
                  PC.
                </p>
              </div>

              <SubHeading icon={Key}>D. Private Key — kunci semua akses</SubHeading>
              <div className="bg-white border border-[#e2e8f0] rounded-2xl p-4 sm:p-5 text-[12.5px] text-[#475569] leading-relaxed space-y-2.5">
                <ul className="space-y-2">
                  <Bullet>
                    Lihat dan copy private key di kartu <b>Private Key</b> pada Dashboard (perlu konfirmasi
                    untuk menampilkannya).
                  </Bullet>
                  <Bullet>
                    <b>Jangan bagikan private key</b> ke siapa pun. Orang yang memegang key-mu bisa mengontrol
                    Dock dan membuka data widget.
                  </Bullet>
                  <Bullet>
                    Tombol <b>Regenerate</b> membuat key baru dan menonaktifkan key lama. Setelah regenerate,
                    perbarui URL OBS di semua Browser Source dan akses Mobile Dock.
                  </Bullet>
                </ul>
              </div>
            </GuideSection>

            <div className="h-px bg-[#e2e8f0]" />

            {/* 5. OBS Control */}
            <GuideSection
              id="obs-control"
              step={5}
              title="Hubungkan OBS untuk kontrol penuh"
              lead="Supaya Dock bisa memindah scene, mengatur transisi, dan mute audio, hubungkan OBS Studio lewat WebSocket bawaan (OBS 28+), tanpa plugin tambahan."
            >
              <div className="space-y-3">
                <Step n={1} title="Aktifkan WebSocket server di OBS">
                  <p>
                    Buka OBS → menu <b>Tools</b> → <b>WebSocket Server Settings</b>. Centang{' '}
                    <b>Enable WebSocket server</b>. Port default <Code>4455</Code>. Atur{' '}
                    <b>Server Password</b> (atau lihat detailnya lewat <b>Show Connect Info</b>) lalu klik{' '}
                    <b>OK</b>.
                  </p>
                </Step>
                <Step n={2} title="Isi pengaturan di menu Connection">
                  <p>
                    Buka menu <b>Connection</b> di sidebar Keluno → kartu <b>OBS Studio</b>. Isi:
                  </p>
                  <ul className="space-y-2">
                    <Bullet>
                      <b>Address</b>: <Code>127.0.0.1</Code> (atau IP lokal komputer OBS jika Dock dibuka
                      dari perangkat lain).
                    </Bullet>
                    <Bullet>
                      <b>Port</b>: <Code>4455</Code> (sesuai OBS).
                    </Bullet>
                    <Bullet>
                      <b>Password</b>: samakan dengan Server Password di OBS.
                    </Bullet>
                    <Bullet>
                      Centang <b>Auto Connect</b> bila ingin otomatis tersambung setiap kali dipakai.
                    </Bullet>
                  </ul>
                  <p>
                    Klik <b>Simpan OBS</b>.
                  </p>
                </Step>
                <Step n={3} title="Uji koneksi dan buka Dock">
                  <p>
                    Klik tombol <b>Test</b> di kartu OBS Studio. Kalau berhasil, buka menu <b>Dock</b> — daftar
                    scene, transisi, dan audio OBS akan muncul dan siap dikontrol.
                  </p>
                </Step>
              </div>

              <Callout tone="warn" title="Dock dari HP atau PC lain">
                Pastikan perangkat yang membuka Dock berada di jaringan yang sama dengan PC yang menjalankan
                OBS. Isi Address dengan IP lokal PC (bukan <Code>127.0.0.1</Code>) dan izinkan port{' '}
                <Code>4455</Code> di firewall bila koneksi ditolak.
              </Callout>
            </GuideSection>

            <div className="h-px bg-[#e2e8f0]" />

            {/* 6. Integrasi */}
            <GuideSection
              id="integrasi"
              step={6}
              title="Hubungkan platform & integrasi (opsional)"
              lead="Langkah ini opsional, tapi disarankan supaya chat, gift, dan donasi masuk otomatis ke widget dan Dock."
            >
              <div className="space-y-3">
                <Step n={1} title="TikTok LIVE">
                  <p>
                    Buka <b>Connection → TikTok</b>, isi <b>username</b> TikTok, centang <b>Auto Connect</b>,
                    lalu klik <b>Simpan TikTok</b>. Chat, gift, like, dan jumlah penonton akan masuk saat kamu
                    live.
                  </p>
                </Step>
                <Step n={2} title="Streamer.bot (opsional)">
                  <p>
                    Buka <b>Connection → Streamer.bot</b>, isi <b>Address</b>, <b>Port</b>, <b>Endpoint</b>, dan{' '}
                    <b>Password</b> sesuai pengaturan Streamer.bot, lalu klik <b>Simpan Streamer.bot</b> dan{' '}
                    <b>Test</b>. Diperlukan jika kamu live di Twitch/YouTube/Kick atau ingin memakai event &
                    action Streamer.bot.
                  </p>
                  <p>
                    Setelah terhubung, buka menu <b>Streamer.bot</b> di grup Integrasi untuk memetakan event
                    TikTok, donasi, dan widget ke action Streamer.bot (<b>DoAction</b>): nyalakan event, pilih
                    action, atur parameter, lalu tekan <b>Tes</b>.
                  </p>
                </Step>
                <Step n={3} title="Donasi Webhook">
                  <p>
                    Buka <b>Connection → Donasi Webhook</b>. Pilih platform (Saweria, TipTap, Trakteer,
                    BagiBagi, dan lainnya), copy <b>Webhook URL</b>, lalu tempel di dashboard platform donasi.
                    Masukkan juga <b>Webhook Verification Token</b> yang sama di platform dan di Keluno,
                    aktifkan toggle-nya, lalu klik <b>Test</b> untuk mengirim donasi percobaan.
                  </p>
                </Step>
                <Step n={4} title="Media Player & lirik">
                  <p>
                    Tambahkan widget <b>Media Player</b> atau <b>Lyrics</b> ke OBS. Keduanya mengambil lagu dari{' '}
                    <b>SMTC Bridge</b> yang harus berjalan di PC Windows kamu (alamat default{' '}
                    <Code>127.0.0.1:5000</Code>, bisa diubah di Settings lewat Address/Port). Unduh SMTC Bridge
                    dari tautan di halaman Settings Media Player, jalankan, lalu putar lagu di Spotify, YouTube,
                    atau VLC. Lirik tersinkron di widget <b>Lyrics</b> diambil dari LRCLIB.
                  </p>
                </Step>
              </div>
            </GuideSection>

            <div className="h-px bg-[#e2e8f0]" />

            {/* 7. Widget list */}
            <GuideSection
              id="daftar-widget"
              step={7}
              title="Widget yang tersedia & fungsinya"
              lead="Bingung mau mulai dari widget apa? Berikut widget yang tersedia di katalog Keluno beserta kegunaannya:"
            >
              <div className="grid sm:grid-cols-2 gap-3">
                {WIDGET_LIST.map((w) => (
                  <div key={w.name} className="bg-white border border-[#e2e8f0] rounded-2xl p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="w-8 h-8 rounded-lg bg-[#e0f2fe] border border-[#bae6fd] text-[#005ea6] grid place-items-center shrink-0">
                        <w.icon className="w-4 h-4" />
                      </span>
                      <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-[#f1f5f9] border border-[#e2e8f0] text-[#475569]">
                        {w.tag}
                      </span>
                    </div>
                    <h3 className="mt-2.5 text-[13px] font-extrabold text-[#0a0e1a]">{w.name}</h3>
                    <p className="mt-1 text-[12px] text-[#64748b] leading-relaxed">{w.desc}</p>
                  </div>
                ))}
              </div>
            </GuideSection>

            <div className="h-px bg-[#e2e8f0]" />

            {/* 8. Troubleshooting */}
            <GuideSection
              id="troubleshooting"
              step={8}
              title="Tips & troubleshooting"
              lead="Kalau ada yang tidak berjalan sesuai harapan, cek daftar berikut sebelum menghubungi support."
            >
              <div className="space-y-2.5">
                {TROUBLESHOOTING.map((item, i) => {
                  const isOpen = openTrouble === i;
                  return (
                    <div
                      key={item.q}
                      className={`bg-white border rounded-2xl overflow-hidden transition-colors ${
                        isOpen ? 'border-[#8ecbf5]' : 'border-[#e2e8f0]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setOpenTrouble(isOpen ? null : i)}
                        aria-expanded={isOpen}
                        aria-controls={`trouble-panel-${i}`}
                        className="w-full flex items-center justify-between gap-4 px-4 sm:px-5 py-4 text-left"
                      >
                        <span className="flex items-start gap-3 min-w-0">
                          <span
                            className={`w-5 h-5 rounded-md grid place-items-center shrink-0 mt-0.5 ${
                              isOpen ? 'bg-[#005ea6] text-white' : 'bg-[#f1f5f9] text-[#64748b]'
                            }`}
                          >
                            {isOpen ? <Check className="w-3 h-3" /> : <HelpCircle className="w-3 h-3" />}
                          </span>
                          <span className="text-[13px] font-bold text-[#0a0e1a] leading-snug">{item.q}</span>
                        </span>
                        <ChevronDown
                          className={`w-4 h-4 shrink-0 text-[#64748b] transition-transform duration-200 ${
                            isOpen ? 'rotate-180 text-[#005ea6]' : ''
                          }`}
                        />
                      </button>
                      <div
                        id={`trouble-panel-${i}`}
                        className={`grid transition-all duration-300 ${
                          isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                        }`}
                      >
                        <div className="overflow-hidden">
                          <div
                            className={`px-4 sm:px-5 pl-12 sm:pl-[52px] text-[12.5px] text-[#475569] leading-relaxed transition-all ${
                              isOpen ? 'pb-4' : 'pb-0'
                            }`}
                          >
                            {item.a}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <Callout tone="tip" title="Tips performa">
                  Jangan biarkan tab Preview OBS/Keluno terbuka terus-menerus. Tutup preview yang tidak dipakai
                  supaya browser dan OBS lebih ringan saat live.
                </Callout>
                <Callout tone="info" title="Tips update">
                  Kalau kamu mengubah tampilan widget dari perangkat mana pun, perubahannya tidak otomatis masuk
                  ke OBS. Klik <b>Copy URL</b> di halaman Settings, lalu ganti URL Browser Source di OBS dan
                  klik <b>Refresh</b>.
                </Callout>
              </div>
            </GuideSection>

            <div className="h-px bg-[#e2e8f0]" />

            {/* 9. Bantuan */}
            <GuideSection
              id="bantuan"
              step={9}
              title="Bantuan & langkah berikutnya"
              lead="Butuh jawaban cepat atau ingin melapor? Pilih salah satu jalur di bawah ini."
            >
              <div className="grid sm:grid-cols-3 gap-3">
                <Link
                  href="/faq"
                  className="group bg-white border border-[#e2e8f0] hover:border-[#8ecbf5] rounded-2xl p-4 transition-colors"
                >
                  <span className="w-9 h-9 rounded-xl bg-[#e0f2fe] border border-[#bae6fd] text-[#005ea6] grid place-items-center">
                    <HelpCircle className="w-4 h-4" />
                  </span>
                  <h3 className="mt-3 text-[13px] font-extrabold text-[#0a0e1a]">Baca FAQ</h3>
                  <p className="mt-1 text-[12px] text-[#64748b] leading-relaxed">
                    Jawaban cepat tentang OBS, widget, private key, TikTok LIVE, dan lainnya.
                  </p>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-[#005ea6]">
                    Buka FAQ <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>
                <Link
                  href="/support"
                  className="group bg-white border border-[#e2e8f0] hover:border-[#8ecbf5] rounded-2xl p-4 transition-colors"
                >
                  <span className="w-9 h-9 rounded-xl bg-[#e0f2fe] border border-[#bae6fd] text-[#005ea6] grid place-items-center">
                    <LifeBuoy className="w-4 h-4" />
                  </span>
                  <h3 className="mt-3 text-[13px] font-extrabold text-[#0a0e1a]">Hubungi Support</h3>
                  <p className="mt-1 text-[12px] text-[#64748b] leading-relaxed">
                    Kirim laporan bug atau kendala akun dalam bentuk tiket dan pantau balasannya.
                  </p>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-[#005ea6]">
                    Kirim laporan <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>
                <Link
                  href={primaryHref}
                  className="group bg-white border border-[#e2e8f0] hover:border-[#8ecbf5] rounded-2xl p-4 transition-colors"
                >
                  <span className="w-9 h-9 rounded-xl bg-[#e0f2fe] border border-[#bae6fd] text-[#005ea6] grid place-items-center">
                    <Rocket className="w-4 h-4" />
                  </span>
                  <h3 className="mt-3 text-[13px] font-extrabold text-[#0a0e1a]">
                    {loggedIn ? 'Buka Dashboard' : 'Mulai pakai Keluno'}
                  </h3>
                  <p className="mt-1 text-[12px] text-[#64748b] leading-relaxed">
                    {loggedIn
                      ? 'Lanjutkan mengatur widget dan mulai live dengan Dock.'
                      : 'Daftar gratis, ambil URL OBS pertamamu, dan pasang di OBS dalam hitungan menit.'}
                  </p>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-[#005ea6]">
                    {primaryLabel} <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>
              </div>

              <div className="bg-white border border-[#e2e8f0] rounded-2xl p-5">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-[13px] font-extrabold text-[#0a0e1a]">Pertanyaan populer</h3>
                  <Link
                    href="/faq"
                    className="text-[11px] font-bold text-[#005ea6] hover:text-[#004a8c] inline-flex items-center gap-1"
                  >
                    Lihat semua <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
                <ul className="mt-3 divide-y divide-[#f1f5f9]">
                  {popularFaq.map((f) => (
                    <li key={f.q} className="py-3 first:pt-0 last:pb-0">
                      <p className="text-[12.5px] font-bold text-[#0a0e1a]">{f.q}</p>
                      <p className="mt-1 text-[12px] text-[#64748b] leading-relaxed">{f.a}</p>
                    </li>
                  ))}
                </ul>
              </div>

              {/* CTA banner */}
              <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-[#005ea6] p-6 sm:p-8 text-white">
                <div
                  className="pointer-events-none absolute inset-0 opacity-60"
                  style={{
                    background:
                      'radial-gradient(420px 200px at 95% 0%, rgba(142,203,245,0.55), transparent 70%), radial-gradient(360px 180px at 0% 100%, rgba(0,0,0,0.25), transparent 70%)',
                  }}
                  aria-hidden="true"
                />
                <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-[#bae6fd]">
                      <Sparkles className="w-3.5 h-3.5" /> Siap live?
                    </div>
                    <h3 className="mt-1.5 text-[clamp(1.2rem,2.6vw,1.6rem)] font-extrabold tracking-[-0.02em] leading-tight">
                      {loggedIn ? 'Widget kamu sudah siap dikontrol.' : 'Pasang widget pertamamu hari ini.'}
                    </h3>
                    <p className="mt-1.5 text-[12.5px] text-[#d6ebff] leading-relaxed max-w-[520px]">
                      {loggedIn
                        ? 'Buka Dock untuk mengontrol OBS, atau tambah widget baru dari katalog.'
                        : 'Gratis, tanpa kartu kredit. Ikuti langkah di atas dan lihat widget-mu tampil di OBS.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2.5 shrink-0">
                    <Link
                      href={primaryHref}
                      className="inline-flex items-center gap-2 h-10 px-5 rounded-full bg-white text-[#005ea6] text-[12.5px] font-black uppercase tracking-wide hover:bg-[#e0f2fe] transition-colors"
                    >
                      {primaryLabel} <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                    {!loggedIn && (
                      <Link
                        href="/login"
                        className="inline-flex items-center gap-1.5 h-10 px-5 rounded-full border border-white/40 text-white text-[12.5px] font-black uppercase tracking-wide hover:bg-white/10 transition-colors"
                      >
                        <LogIn className="w-3.5 h-3.5" /> Masuk
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </GuideSection>
          </div>
        </div>
      </main>

      {/* ===== Footer ===== */}
      <footer className="bg-[#0a0e1a] text-[#94a3b8] pt-12 pb-7">
        <div className="max-w-[1120px] mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 pb-9">
            <div className="col-span-2 md:col-span-1">
              <Image
                src="/assets/logo/Keluno_Wordmark.webp"
                alt="Keluno"
                width={200}
                height={81}
                className="h-11 w-auto object-contain"
              />
              <p className="mt-3 text-[12px] leading-relaxed text-[#94a3b8] max-w-[240px]">
                Platform kontrol OBS dan widget interaktif untuk streamer.
              </p>
            </div>
            <div>
              <h4 className="text-[12px] font-bold text-white mb-3">Panduan</h4>
              <ul className="space-y-2 text-[12.5px]">
                <li>
                  <Link href="/how-to-use#login" className="text-[#94a3b8] hover:text-white transition-colors">
                    Login & Daftar
                  </Link>
                </li>
                <li>
                  <Link href="/how-to-use#widget-obs" className="text-[#94a3b8] hover:text-white transition-colors">
                    Tambah Widget ke OBS
                  </Link>
                </li>
                <li>
                  <Link href="/how-to-use#kontrol-widget" className="text-[#94a3b8] hover:text-white transition-colors">
                    Kontrol Widget
                  </Link>
                </li>
                <li>
                  <Link href="/how-to-use#troubleshooting" className="text-[#94a3b8] hover:text-white transition-colors">
                    Troubleshooting
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <h4 className="text-[12px] font-bold text-white mb-3">Bantuan</h4>
              <ul className="space-y-2 text-[12.5px]">
                <li>
                  <Link href="/faq" className="text-[#94a3b8] hover:text-white transition-colors">
                    FAQ
                  </Link>
                </li>
                <li>
                  <Link href="/support" className="text-[#94a3b8] hover:text-white transition-colors">
                    Support & Bug Report
                  </Link>
                </li>
                <li>
                  <Link href="/" className="text-[#94a3b8] hover:text-white transition-colors">
                    Beranda
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <h4 className="text-[12px] font-bold text-white mb-3">Legal</h4>
              <ul className="space-y-2 text-[12.5px]">
                <li>
                  <Link href="/terms" className="text-[#94a3b8] hover:text-white transition-colors">
                    Syarat & Ketentuan
                  </Link>
                </li>
                <li>
                  <Link href="/privacy" className="text-[#94a3b8] hover:text-white transition-colors">
                    Kebijakan Privasi
                  </Link>
                </li>
              </ul>
            </div>
          </div>
          <hr className="border-0 border-t border-[#1e293b] m-0" />
          <div className="flex items-center justify-between gap-4 flex-wrap pt-5">
            <p className="text-[11.5px] text-[#94a3b8] leading-relaxed">
              © 2026, Keluno. All rights reserved.
            </p>
            <div className="flex gap-1.5 flex-wrap items-center">
              {['OBS Studio', 'Twitch', 'YouTube', 'TikTok Live', 'WebSocket'].map((tag) => (
                <span
                  key={tag}
                  className="inline-block px-2 py-1 rounded bg-[#1e293b] border border-[#334155] text-[10px] font-bold text-[#94a3b8]"
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>
        </div>
      </footer>

      <Link
        href="/support"
        aria-label="Support & Bug Report"
        title="Butuh bantuan? Laporkan bug"
        className="fixed bottom-6 right-6 w-[50px] h-[50px] rounded-full bg-[#005ea6] hover:bg-[#004a8c] text-white flex items-center justify-center shadow-[0_8px_24px_rgba(0,94,166,0.45)] z-50 transition-colors"
      >
        <MessageSquare className="w-5 h-5" />
      </Link>
    </div>
  );
}
