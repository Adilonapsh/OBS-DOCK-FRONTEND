'use client';
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { io, Socket } from "socket.io-client";
import {
    Radio, ToolCase, Video, UserCog, Monitor, MoveRight, PenLine, BarChart2, Gamepad2,
    RefreshCcw, ChevronDown, ChevronUp, Edit3, X, ChartBar, Zap, MessageSquare, Pin,
    ThumbsUp, Eye, Music, Users, Terminal, Sparkles, Plus, GripVertical,
    Share2, ListPlus, ListChecks, Check, Clock, Calendar, Search, Pause, Play, SkipForward, RotateCcw, Square, Trash2, EyeOff, Minimize2, Maximize2, Power, Volume2, VolumeX
} from "lucide-react";
import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { updateTitle, createPoll } from "../actions/streamerBotActions";
import { obsStatusColors } from "../enums/enumColors";
import { Label } from "@heroui/react/label";
import { TextArea } from "@heroui/react/textarea";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { logoutToLogin } from "@/utils/logout";
import Polling, { PollingRef } from "../components/Polling";
import MusicControl from "./components/MusicControl";
import MusicQueueList from "./components/MusicQueueList";
import { useTtSbMap } from "../hooks/useTtSbMap";
import { useWidgetSbMap } from "../hooks/useWidgetSbMap";
import { useDonationSbMap, type DonationSbEventKey } from "../hooks/useDonationSbMap";
import { resolveSbArgs } from "../hooks/sbArgs";
import { ChatMessage, ChatBadge, DockStatus } from "../types/dockTypes";
import { decrypt, isEncrypted } from "../utils/encryption";
import { gooeyToast } from "goey-toast";
import ThemeToggle from "../components/ThemeToggle";
import ConfirmModal from "../components/ConfirmModal";
import { useTheme } from "../components/ThemeProvider";
import { getTopicById, TRIVIA_GAME_ID, type GameStatus } from "../widgets/games/shared";
import { SPEAK_SETTINGS_STORAGE_KEY } from "../widgets/speak/config";
import { describeAction, type AutomationAction, type AutomationStep } from "../lib/automation";

const GAME_PHASE_LABEL: Record<string, string> = {
    topics: "Pilih topik",
    rules: "Aturan",
    intro: "Intro",
    question: "Pertanyaan",
    reveal: "Jawaban & fakta",
    leaderboard: "Leaderboard",
    champion: "Juara ronde",
};

// Fallback key persisten: sessionStorage (per-tab) → localStorage (antar-tab) → ?key= di URL.
// Dipakai semua getRoom agar socket tetap di room yang benar walau state belum terisi.
function readStoredDockKey(includeUrl = false): string {
    if (typeof window === "undefined") return "";
    try {
        const fromSession =
            sessionStorage.getItem("dock_private_verified") ||
            sessionStorage.getItem("bypass_private_key") ||
            "";
        if (fromSession) return fromSession;
        const fromLocal = localStorage.getItem("dock_private_key") || "";
        if (fromLocal) return fromLocal;
        if (includeUrl) return new URLSearchParams(window.location.search).get("key") || "";
    } catch { }
    return "";
}

// Supabase mengirim `auto_connect` (snake_case), state React memakai `autoConnect`.
// Sebelumnya beberapa jalur (?key=, bypass, verifikasi manual) memakai snake_case
// langsung ke state sehingga auto-connect tidak pernah aktif setelah config dari DB tiba.
function readAutoConnect(raw: any, fallback = false): boolean {
    const v = raw?.autoConnect ?? raw?.auto_connect;
    return typeof v === "boolean" ? v : fallback;
}

async function sha256Base64(input: string): Promise<string> {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
}

function readSpeakVoiceId(): string {
    if (typeof window === "undefined") return "";
    try {
        const settings = JSON.parse(localStorage.getItem(SPEAK_SETTINGS_STORAGE_KEY) || "{}") as { voiceId?: unknown };
        return typeof settings.voiceId === "string" ? settings.voiceId : "";
    } catch {
        return "";
    }
}

function TwitchIcon({ className }: { className?: string }) {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
            <path d="M21 2H3v16h5v4l4-4h5l4-4V2zm-10 9V7m5 4V7" />
        </svg>
    );
}

function YoutubeIcon({ className }: { className?: string }) {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
            <path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
            <path d="m10 15 5-3-5-3z" />
        </svg>
    );
}

// --- Persistensi chat + statistik sesi (tahan refresh, reset saat live/sesi baru) ---
const CHAT_HISTORY_KEY = "dock-chat-history";
const CHAT_SESSION_KEY = "dock-chat-session";
const SESSION_STATS_KEY = "dock-session-stats";
const DOCK_ARRIVALS_KEY = "dock-arrivals";
type ChatSession = { username: string; ended: boolean };
type DockArrivalInfo = { platform: string; avatar?: string; initials: string; at?: number; source?: "chat" | "join" };
const EMPTY_STATS = { follows: 0, subs: 0, gifts: 0, likes: 0, chats: 0 };

// Logo platform untuk daftar "Siapa yang Datang".
function platformLogoFor(p?: string): string {
    const v = String(p || "").toLowerCase();
    if (v === "twitch") return "/assets/logo/twitch.png";
    if (v === "youtube" || v === "yt") return "/assets/logo/youtube.png";
    if (v === "kick") return "/assets/logo/kick.png";
    return "/assets/logo/tik-tok.png";
}

// Batasi daftar "Siapa yang Datang" agar tidak tumbuh tanpa batas selama live panjang.
function capArrivals(data: Record<string, DockArrivalInfo>, max = 100): Record<string, DockArrivalInfo> {
    const entries = Object.entries(data);
    if (entries.length <= max) return data;
    entries.sort((a, b) => (b[1].at ?? 0) - (a[1].at ?? 0));
    return Object.fromEntries(entries.slice(0, max));
}

function readChatSession(): ChatSession | null {
    if (typeof window === "undefined") return null;
    try {
        const raw = localStorage.getItem(CHAT_SESSION_KEY);
        if (!raw) return null;
        const s = JSON.parse(raw);
        return { username: String(s?.username || ""), ended: !!s?.ended };
    } catch { return null; }
}

function writeChatSession(s: ChatSession) {
    if (typeof window === "undefined") return;
    try { localStorage.setItem(CHAT_SESSION_KEY, JSON.stringify(s)); } catch { }
}

function storedTiktokUsername(): string {
    if (typeof window === "undefined") return "";
    try {
        const raw = localStorage.getItem("tiktok-config");
        return String(raw ? JSON.parse(raw).username || "" : "").trim().toLowerCase();
    } catch { return ""; }
}

// Warna stabil per akun - fallback kalau Streamer.bot tidak mengirim color (mis. YouTube tidak punya warna user).
function chatColorFor(name: string): string {
    let h = 0;
    const s = String(name || "?");
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    return `hsl(${h}, 75%, 68%)`;
}

// Twitch ChatMessage: data.user = { role: 0-4 (4=broadcaster,3=mod,2=vip), badges: [{name}], color, subscribed, monthsSubscribed }
function parseTwitchChatMeta(u: any): { badges: ChatBadge[]; color?: string } {
    const badges: ChatBadge[] = [];
    const names: string[] = Array.isArray(u?.badges) ? u.badges.map((b: any) => String(b?.name || "").toLowerCase()) : [];
    const role = typeof u?.role === "number" ? u.role : -1;
    if (role === 4 || names.includes("broadcaster")) badges.push("broadcaster");
    else if (role === 3 || names.includes("moderator") || names.includes("mod")) badges.push("mod");
    if (role === 2 || names.includes("vip")) badges.push("vip");
    const isSub = u?.subscribed === true || (typeof u?.monthsSubscribed === "number" && u.monthsSubscribed > 0) || names.includes("subscriber") || names.includes("founder");
    if (isSub) badges.push("sub");
    const color = typeof u?.color === "string" && u.color ? u.color : undefined;
    return { badges, color };
}

// YouTube Message: data.user = { isOwner, isModerator, isSponsor, isVerified }
function parseYoutubeChatMeta(u: any): { badges: ChatBadge[] } {
    const badges: ChatBadge[] = [];
    if (u?.isOwner) badges.push("owner");
    if (u?.isModerator) badges.push("mod");
    if (u?.isSponsor) badges.push("member");
    else if (u?.isVerified) badges.push("verified");
    return { badges };
}

function chatBadgeLabel(b: ChatBadge): string {
    if (b === "broadcaster") return "Broadcaster";
    if (b === "mod") return "Mod";
    if (b === "vip") return "VIP";
    if (b === "sub") return "Sub";
    if (b === "owner") return "Owner";
    if (b === "member") return "Member";
    return "✔";
}

function chatBadgeClass(platform: string, b: ChatBadge): string {
    if (b === "broadcaster" || b === "owner") return "bg-red-500/20 text-red-300";
    if (b === "mod") return platform === "youtube" ? "bg-slate-500/25 text-slate-200" : "bg-green-500/20 text-green-300";
    if (b === "vip") return "bg-pink-500/20 text-pink-300";
    if (b === "sub") return "bg-purple-500/20 text-purple-300";
    if (b === "member") return "bg-green-500/20 text-green-300";
    return "bg-white/10 text-gray-300";
}

export default function Home() {
    const { theme } = useTheme();
    const resolveChatNameColor = (color: string | undefined) => {
        const raw = color || (theme === "light" ? "#0f172a" : "#fff");
        if (theme !== "light") return raw;
        const lower = raw.toLowerCase().trim();
        if (lower === "#fff" || lower === "#ffffff" || lower === "white" || lower === "#fffbeb" || lower === "#fef3c7") return "#0f172a";
        if (lower.startsWith("hsl")) {
            const m = lower.match(/hsl\(\s*(\d+)\s*,\s*(\d+)%\s*,\s*(\d+)%\s*\)/);
            if (m) {
                const h = m[1], s = m[2];
                let l = parseInt(m[3], 10);
                if (l > 55) l = 35;
                return `hsl(${h}, ${s}%, ${l}%)`;
            }
        }
        if (lower.startsWith("#")) {
            const hex = lower.replace("#", "");
            let r = 0, g = 0, b = 0;
            if (hex.length === 3) { r = parseInt(hex[0] + hex[0], 16); g = parseInt(hex[1] + hex[1], 16); b = parseInt(hex[2] + hex[2], 16); }
            else if (hex.length === 6) { r = parseInt(hex.slice(0, 2), 16); g = parseInt(hex.slice(2, 4), 16); b = parseInt(hex.slice(4, 6), 16); }
            else return raw;
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            if (lum > 180) return "#0f172a";
        }
        return raw;
    };

    const [status, setStatus] = useState<DockStatus>({
        simulated: true,
        obsStudioMode: false,
        streamTime: "00:00:00",
        recordTime: "00:00:00",
        obsStatus: "SIMULATED",
        sbotStatus: "SIMULATED",
        cpuUsage: "13.2%",
        obsFps: "60",
        obsMem: "724MB",
        bitrate: "0 kbps",
        diskSpace: "200 GB",
        recordStatus: "STOPPED",
        streamStatus: "STOPPED",
        virtualCamStatus: "STOPPED",
        replayBufferStatus: "STOPPED",
    });

    const streamBitrateValue = Number.parseFloat((status.bitrate ?? "0 kbps").replace(/[^\d.]/g, "")) || 0;
    const diskSpaceValue = Number.parseFloat((status.diskSpace ?? "200 GB").replace(/[^\d.]/g, "")) || 0;
    const [streamChartData, setStreamChartData] = useState<Array<{ value: number }>>([
        { value: 0 }, { value: 0 }, { value: 0 }, { value: 0 },
        { value: 0 }, { value: 0 }, { value: 0 }, { value: 0 },
    ]);
    const recordingChartData = [
        { value: Math.max(0, diskSpaceValue * 0.9) },
        { value: Math.max(0, diskSpaceValue * 0.88) },
        { value: Math.max(0, diskSpaceValue * 0.92) },
        { value: Math.max(0, diskSpaceValue * 0.86) },
        { value: Math.max(0, diskSpaceValue * 0.89) },
        { value: Math.max(0, diskSpaceValue * 0.84) },
        { value: Math.max(0, diskSpaceValue * 0.9) },
        { value: diskSpaceValue },
    ];
    const [youtubeViewerCountSB, setYoutubeViewerCountSB] = useState<number | null>(null);
    const [youtubeChartData, setYoutubeChartData] = useState<Array<{ value: number }>>([
        { value: 0 }, { value: 0 }, { value: 0 }, { value: 0 },
        { value: 0 }, { value: 0 }, { value: 0 }, { value: 0 },
    ]);
    const [youtubeLive, setYoutubeLive] = useState(false);
    const [youtubeLikeCount, setYoutubeLikeCount] = useState<number | null>(null);
    const [youtubeViewCount, setYoutubeViewCount] = useState<number | null>(null);
    const [youtubeLastUpdate, setYoutubeLastUpdate] = useState<string | null>(null);
    const [sbYoutubeConnected, setSbYoutubeConnected] = useState<boolean | null>(null);
    const [twitchLive, setTwitchLive] = useState(false);
    const [twitchViewerCountSB, setTwitchViewerCountSB] = useState<number | null>(null);
    const [kickViewerCountSB, setKickViewerCountSB] = useState<number | null>(null);
    const [twitchChartData, setTwitchChartData] = useState<Array<{ value: number }>>([
        { value: 0 }, { value: 0 }, { value: 0 }, { value: 0 },
        { value: 0 }, { value: 0 }, { value: 0 }, { value: 0 },
    ]);
    const [tiktokChartData, setTiktokChartData] = useState<Array<{ value: number }>>([
        { value: 0 }, { value: 0 }, { value: 0 }, { value: 0 },
        { value: 0 }, { value: 0 }, { value: 0 }, { value: 0 },
    ]);

    const [dropdownOpen, setDropdownOpen] = useState({
        streamTools: false,
    });

    const [layout, setLayout] = useState({
        current: "DOCK",
        updateTitle: false,
        createPoll: false,
        createTask: false,
    });

    const [activeTab, setActiveTab] = useState<"stats" | "briefing" | "system">("stats");
    const defaultSectionVisible = {
        streaming: true,
        activity: true,
        gift: true,
        chat: true,
        cardYt: true,
        cardTw: false,
        cardTt: true,
        arrivals: true,
        summary: true,
        musicQueue: true,
    };
    const [sectionVisible, setSectionVisible] = useState(defaultSectionVisible);

    const [titleValue, setTitleValue] = useState("");
    const [gameValue, setGameValue] = useState("");
    const [pollDuration, setPollDuration] = useState(60);
    const [chatMessages, setChatMessages] = useState<Array<ChatMessage>>(() => {
        if (typeof window === "undefined") return [];
        try {
            // Refresh di sesi yang sama (username TikTok sama) → kembalikan history.
            // Username beda = sesi baru → mulai kosong (dibersihkan penuh saat connect).
            const sess = readChatSession();
            if (!sess || sess.username !== storedTiktokUsername()) return [];
            const arr = JSON.parse(localStorage.getItem(CHAT_HISTORY_KEY) || "[]");
            if (!Array.isArray(arr)) return [];
            return arr.filter((m: any) => m && typeof m.text === "string" && typeof m.user === "string").slice(0, 50) as ChatMessage[];
        } catch { return []; }
    });
    const [pinnedChat, setPinnedChat] = useState<{ user: string; text: string; platform: string; avatar?: string } | null>(null);
    const [pinnedExiting, setPinnedExiting] = useState(false);
    const pinnedExitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    // True saat dock sendiri sedang animasi unpin - abaikan echo unpin dari server
    // agar animasinya tidak kepotong.
    const localUnpinRef = useRef(false);
    // Auto Pin: chat terbaru otomatis masuk ke pinned chat + widget Pinned Chat.
    const [autoPinChat, setAutoPinChat] = useState(() => {
        if (typeof window === "undefined") return false;
        try { return localStorage.getItem("dock-autoPinChat") === "true"; } catch { return false; }
    });
    // Interval rotasi Auto Pin (dalam detik, default 60 detik / 1 menit)
    const [autoPinInterval, setAutoPinInterval] = useState(() => {
        if (typeof window === "undefined") return 60;
        try {
            const v = localStorage.getItem("dock-autoPinInterval");
            return v ? Number(v) || 60 : 60;
        } catch { return 60; }
    });
    // ID chat terakhir yang sudah auto-pin - history saat mount tidak ikut di-pin.
    const autoPinnedIdRef = useRef<number | null>(null);
    const pinMessageRef = useRef<(user: string, text: string, platform: string, avatar?: string, fromAuto?: boolean) => void>(() => { });
    // Ref untuk listener socket (didaftarkan sekali) agar selalu baca state terbaru.
    const autoPinChatRef = useRef(autoPinChat);
    const pinnedChatRef = useRef(pinnedChat);
    const chatMessagesRef = useRef(chatMessages);
    const pinNextChatRef = useRef<() => { ok: boolean; user?: string }>(() => ({ ok: false }));
    const [speakingChat, setSpeakingChat] = useState<{ user: string; text: string; platform: string; avatar?: string } | null>(null);
    const [speakingExiting, setSpeakingExiting] = useState(false);
    const speakingExitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const speakingAutoClearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [viewerData, setViewerData] = useState<Record<string, DockArrivalInfo>>(() => {
        if (typeof window === "undefined") return {};
        try {
            const raw = localStorage.getItem(DOCK_ARRIVALS_KEY);
            if (!raw) return {};
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== "object") return {};
            const out: Record<string, DockArrivalInfo> = {};
            for (const [name, rawInfo] of Object.entries(parsed as Record<string, unknown>)) {
                if (!name) continue;
                const info = (rawInfo ?? {}) as { platform?: unknown; avatar?: unknown; initials?: unknown; at?: unknown; source?: unknown };
                out[name] = {
                    platform: String(info.platform || "tiktok"),
                    avatar: typeof info.avatar === "string" && info.avatar ? info.avatar : undefined,
                    initials: String(info.initials || name.slice(0, 2)).toUpperCase(),
                    at: Number(info.at) || 0,
                    source: info.source === "join" ? "join" : "chat",
                };
            }
            return out;
        } catch { return {}; }
    });
    const [chatSearch, setChatSearch] = useState("");
    const [testChatUsername, setTestChatUsername] = useState("");
    const [testChatText, setTestChatText] = useState("");
    const [activityLogs, setActivityLogs] = useState<Array<{ id: number; text: string; platform?: string; time?: string }>>([]);
    const [giftLogs, setGiftLogs] = useState<Array<{ id: number; user: string; text: string; platform: string; amount?: string; giftName?: string; count?: number; avatar?: string; time?: string }>>([]);
    // Ringkasan sesi (tidak kepotong limit 50 seperti logs) - tahan refresh, reset saat sesi/live baru.
    const [sessionStats, setSessionStats] = useState(() => {
        if (typeof window === "undefined") return { ...EMPTY_STATS };
        try {
            const sess = readChatSession();
            if (!sess || sess.username !== storedTiktokUsername()) return { ...EMPTY_STATS };
            const s = JSON.parse(localStorage.getItem(SESSION_STATS_KEY) || "null");
            if (!s) return { ...EMPTY_STATS };
            return {
                follows: Number(s?.follows) || 0,
                subs: Number(s?.subs) || 0,
                gifts: Number(s?.gifts) || 0,
                likes: Number(s?.likes) || 0,
                chats: Number(s?.chats) || 0,
            };
        } catch { return { ...EMPTY_STATS }; }
    });
    const bumpSessionStat = (key: keyof typeof sessionStats, n = 1) =>
        setSessionStats((prev) => ({ ...prev, [key]: prev[key] + n }));
    // Sesi baru (username beda / live sebelumnya sudah berakhir) → nolkan chat + statistik.
    const startNewChatSession = (username: string) => {
        const uname = username.trim().toLowerCase();
        setChatMessages([]);
        setViewerData({});
        setSessionStats({ ...EMPTY_STATS });
        if (typeof window !== "undefined") {
            try {
                localStorage.removeItem(CHAT_HISTORY_KEY);
                localStorage.removeItem(SESSION_STATS_KEY);
            } catch { }
        }
        writeChatSession({ username: uname, ended: false });
    };
    const [tiktokRoomViewerCount, setTiktokRoomViewerCount] = useState<number | null>(null); // viewerCount -> Realtime Penonton
    const [tiktokTotalUser, setTiktokTotalUser] = useState<number | null>(null); // totalUser -> Total User
    const pollingRef = useRef<PollingRef>(null);
    const [activePoll, setActivePoll] = useState<any>(null);
    const [pollTick, setPollTick] = useState(0);
    const [showPoll, setShowPoll] = useState(() => {
        if (typeof window === 'undefined') return true;
        try { const v = localStorage.getItem('dock-showPoll'); return v === null ? true : v === 'true'; } catch { return true; }
    });
    const [pollMinimized, setPollMinimized] = useState(() => {
        if (typeof window === 'undefined') return true;
        try { const v = localStorage.getItem('dock-pollMinimized'); return v === null ? true : v === 'true'; } catch { return true; }
    });
    const [activeTasks, setActiveTasks] = useState<any>(null);
    const [gameStatus, setGameStatus] = useState<GameStatus | null>(null);
    const [activeWidgets, setActiveWidgets] = useState<Array<{ widgetId: string; count: number }>>([]);
    const [taskMinimized, setTaskMinimized] = useState(() => {
        if (typeof window === 'undefined') return true;
        try { const v = localStorage.getItem('dock-taskMinimized'); return v === null ? true : v === 'true'; } catch { return true; }
    });
    const [newTaskText, setNewTaskText] = useState("");
    // Sort task via drag handle / tombol up-down - dikirim ke server (task-move).
    const [taskDragFrom, setTaskDragFrom] = useState<number | null>(null);
    const [taskDragOver, setTaskDragOver] = useState<number | null>(null);
    const [activeTimer, setActiveTimer] = useState<any>(null);
    const [timerTick, setTimerTick] = useState(0);
    const [timerCustomMin, setTimerCustomMin] = useState<string>("5");
    const [timerCustomSec, setTimerCustomSec] = useState<string>("0");
    const [timerCustomHours, setTimerCustomHours] = useState<string>("0");
    const [timerCustomDays, setTimerCustomDays] = useState<string>("0");
    const [timerAddMin, setTimerAddMin] = useState<string>("5");
    const [timerAddSec, setTimerAddSec] = useState<string>("0");
    const [timerAddHours, setTimerAddHours] = useState<string>("0");
    const [timerAddDays, setTimerAddDays] = useState<string>("0");
    const [timerSubMin, setTimerSubMin] = useState<string>("5");
    const [timerSubSec, setTimerSubSec] = useState<string>("0");
    const [timerSubHours, setTimerSubHours] = useState<string>("0");
    const [timerSubDays, setTimerSubDays] = useState<string>("0");
    const [timerFromDate, setTimerFromDate] = useState<string>(() => {
        if (typeof window === "undefined") return "";
        try { return localStorage.getItem("dock-timerFromDate") || ""; } catch { return ""; }
    });
    const [timerToDate, setTimerToDate] = useState<string>(() => {
        if (typeof window === "undefined") return "";
        try { return localStorage.getItem("dock-timerToDate") || ""; } catch { return ""; }
    });
    const [timerMinimized, setTimerMinimized] = useState(() => {
        if (typeof window === 'undefined') return true;
        try { const v = localStorage.getItem('dock-timerMinimized'); return v === null ? true : v === 'true'; } catch { return true; }
    });
    const [dockSwiperTab, setDockSwiperTab] = useState<'poll' | 'task' | 'timer' | 'game' | 'music' | null>(null);
    const [dockTouchStart, setDockTouchStart] = useState<number | null>(null);
    const [dockSwiperMinimized, setDockSwiperMinimized] = useState(() => {
        if (typeof window === 'undefined') return true;
        try { const v = localStorage.getItem('dock-swiperMinimized'); return v === null ? true : v === 'true'; } catch { return true; }
    });
    const [autoMinimizeEnabled, setAutoMinimizeEnabled] = useState(() => {
        if (typeof window === 'undefined') return false;
        try { return localStorage.getItem('dock-autoMinimizeEnabled') === 'true'; } catch { return false; }
    });
    const [autoMinimizeDelay, setAutoMinimizeDelay] = useState(() => {
        if (typeof window === 'undefined') return 5;
        try { const v = parseInt(localStorage.getItem('dock-autoMinimizeDelay') || '5', 10); return isNaN(v) ? 5 : Math.max(2, Math.min(60, v)); } catch { return 5; }
    });
    const [lastActivity, setLastActivity] = useState(() => Date.now());
    const bumpActivity = () => setLastActivity(Date.now());
    // Party code Valorant - diatur dari dock, dikirim live ke widget lewat socket.
    const [valorantPartyCode, setValorantPartyCode] = useState(() => {
        if (typeof window === 'undefined') return '';
        try { return localStorage.getItem('dock-valorant-partyCode') || ''; } catch { return ''; }
    });
    const [valorantShowPartyCode, setValorantShowPartyCode] = useState(() => {
        if (typeof window === 'undefined') return true;
        try { const v = localStorage.getItem('dock-valorant-showPartyCode'); return v === null ? true : v === 'true'; } catch { return true; }
    });
    const valorantPartyRef = useRef({ partyCode: valorantPartyCode, showPartyCode: valorantShowPartyCode });
    useEffect(() => {
        valorantPartyRef.current = { partyCode: valorantPartyCode, showPartyCode: valorantShowPartyCode };
        try { localStorage.setItem('dock-valorant-partyCode', valorantPartyCode); } catch { }
        try { localStorage.setItem('dock-valorant-showPartyCode', String(valorantShowPartyCode)); } catch { }
    }, [valorantPartyCode, valorantShowPartyCode]);
    useEffect(() => { try { localStorage.setItem('dock-autoMinimizeEnabled', String(autoMinimizeEnabled)); } catch { } }, [autoMinimizeEnabled]);
    useEffect(() => { try { localStorage.setItem('dock-autoPinChat', String(autoPinChat)); } catch { } }, [autoPinChat]);
    useEffect(() => { try { localStorage.setItem('dock-autoPinInterval', String(autoPinInterval)); } catch { } }, [autoPinInterval]);
    useEffect(() => { try { localStorage.setItem('dock-timerFromDate', timerFromDate); } catch { } }, [timerFromDate]);
    useEffect(() => { try { localStorage.setItem('dock-timerToDate', timerToDate); } catch { } }, [timerToDate]);
    useEffect(() => { autoPinChatRef.current = autoPinChat; }, [autoPinChat]);
    useEffect(() => { pinnedChatRef.current = pinnedChat; }, [pinnedChat]);
    useEffect(() => { chatMessagesRef.current = chatMessages; }, [chatMessages]);
    useEffect(() => { try { localStorage.setItem('dock-autoMinimizeDelay', String(autoMinimizeDelay)); } catch { } }, [autoMinimizeDelay]);
    useEffect(() => { try { localStorage.setItem('dock-showPoll', String(showPoll)); } catch { } }, [showPoll]);
    useEffect(() => { try { localStorage.setItem('dock-pollMinimized', String(pollMinimized)); } catch { } }, [pollMinimized]);
    useEffect(() => { try { localStorage.setItem('dock-taskMinimized', String(taskMinimized)); } catch { } }, [taskMinimized]);
    useEffect(() => { try { localStorage.setItem('dock-timerMinimized', String(timerMinimized)); } catch { } }, [timerMinimized]);
    useEffect(() => { try { localStorage.setItem('dock-swiperMinimized', String(dockSwiperMinimized)); } catch { } }, [dockSwiperMinimized]);
    useEffect(() => { if (!activePoll || activePoll.ended) return; const t = setInterval(() => setPollTick(v => v + 1), 1000); return () => clearInterval(t); }, [activePoll]);
    useEffect(() => { if (!activeTimer?.isRunning) return; const t = setInterval(() => setTimerTick(v => v + 1), 1000); return () => clearInterval(t); }, [activeTimer]);
    // auto minimize - reset timer kalau ada aktivitas di dock, kalau sudah tidak ada aktivitas baru minimize
    useEffect(() => {
        if (!autoMinimizeEnabled) return;
        const onActivity = () => setLastActivity(Date.now());
        window.addEventListener('mousemove', onActivity);
        window.addEventListener('click', onActivity);
        window.addEventListener('keydown', onActivity);
        return () => { window.removeEventListener('mousemove', onActivity); window.removeEventListener('click', onActivity); window.removeEventListener('keydown', onActivity); };
    }, [autoMinimizeEnabled]);
    useEffect(() => {
        if (!autoMinimizeEnabled) return;
        const id = setInterval(() => {
            if (Date.now() - lastActivity >= autoMinimizeDelay * 1000) {
                if (!pollMinimized) setPollMinimized(true);
                if (!taskMinimized) setTaskMinimized(true);
                if (!timerMinimized) setTimerMinimized(true);
                if (!dockSwiperMinimized) setDockSwiperMinimized(true);
            }
        }, 1000);
        return () => clearInterval(id);
    }, [autoMinimizeEnabled, autoMinimizeDelay, lastActivity, pollMinimized, taskMinimized, timerMinimized, dockSwiperMinimized]);
    // sync custom input dengan timer yang ada (biar 1d 2j 50m 0d → d/j/m/s), hanya saat tidak running biar tidak ganggu ketikan
    useEffect(() => {
        if (activeTimer?.totalSeconds == null || activeTimer?.isRunning) return;
        const sec = activeTimer.totalSeconds;
        setTimerCustomDays(String(Math.floor(sec / 86400)));
        setTimerCustomHours(String(Math.floor((sec % 86400) / 3600)));
        setTimerCustomMin(String(Math.floor((sec % 3600) / 60)));
        setTimerCustomSec(String(sec % 60));
    }, [activeTimer?.totalSeconds, activeTimer?.isRunning]);

    // grafik TikTok realtime dari viewerCount (roomUser)
    useEffect(() => {
        if (tiktokRoomViewerCount === null) return;
        setTiktokChartData(prev => {
            const next = [...prev, { value: tiktokRoomViewerCount }];
            if (next.length > 8) return next.slice(-8);
            return next;
        });
    }, [tiktokRoomViewerCount]);

    useEffect(() => {
        const initPrivateKey = async () => {
            const keyFromUrl = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("key")?.trim() : null;
            if (keyFromUrl) {
                const isHex = /^[a-f0-9]{32,64}$/i.test(keyFromUrl) || keyFromUrl.length >= 16;
                if (!isHex) {
                    setPrivateKeyError("Private key di URL tidak valid (format hex).");
                } else {
                    setPrivateKey(keyFromUrl);
                    setPrivateKeyInput(keyFromUrl);
                    setPrivateKeyVerified(true);
                    if (typeof window !== "undefined") {
                        sessionStorage.setItem("bypass_private_key", keyFromUrl);
                        sessionStorage.setItem("dock_private_verified", keyFromUrl);
                        // Backup persisten antar-tab/session: sessionStorage hilang saat tab baru.
                        try { localStorage.setItem("dock_private_key", keyFromUrl); } catch { }
                    }
                    setPrivateKeyLoading(false);
                    (async () => {
                        try {
                            const { data: all } = await (supabase as any).rpc("get_all_by_private_key", { p_key: keyFromUrl });
                            if (all && !all.error) {
                                if (all.obs_config) {
                                    const raw = all.obs_config.password || "";
                                    let dec = "";
                                    if (raw) dec = isEncrypted(raw) ? await decrypt(raw, keyFromUrl).catch(() => "") : raw;
                                    setObsConfig((prev: any) => {
                                        if (obsConfigDirtyRef.current && isEncrypted(raw) && !dec) return prev;
                                        const finalPass = dec || (!isEncrypted(raw) ? raw : prev.password || "");
                                        return { ...prev, address: all.obs_config.address, port: all.obs_config.port, password: finalPass, autoConnect: readAutoConnect(all.obs_config, prev.autoConnect) };
                                    });
                                }
                                if (all.tiktok_config) setTiktokConfig((prev: any) => ({ ...prev, username: all.tiktok_config.username || "", autoConnect: readAutoConnect(all.tiktok_config, prev.autoConnect) }));
                                if (all.streamerbot_config) {
                                    const rawSb = all.streamerbot_config.password || "";
                                    let decSb = "";
                                    if (rawSb) decSb = isEncrypted(rawSb) ? await decrypt(rawSb, keyFromUrl).catch(() => "") : rawSb;
                                    setSbConfig((prev: any) => {
                                        if (sbConfigDirtyRef.current && isEncrypted(rawSb) && !decSb) return prev;
                                        const finalPass = decSb || (!isEncrypted(rawSb) ? rawSb : prev.password || "");
                                        return { ...prev, address: all.streamerbot_config.address, port: all.streamerbot_config.port, endpoint: all.streamerbot_config.endpoint, password: finalPass, autoConnect: readAutoConnect(all.streamerbot_config, prev.autoConnect) };
                                    });
                                }
                                if (all.dashboard_layout) setSectionVisible((prev: any) => ({ ...prev, ...all.dashboard_layout }));
                                if (all.briefing) setBriefing((prev: any) => ({ ...prev, ...all.briefing }));
                            }
                        } catch { }
                    })();
                    // SENGAJA tidak router.replace("/dock"): ?key= dipertahankan di URL
                    // agar refresh / reload di OBS Custom Browser Dock tidak kehilangan key
                    // (storage CEF OBS terpisah dari browser utama).
                    return;
                }
            }

            const { data: { session } } = await supabase.auth.getSession();
            const bypassKey = typeof window !== "undefined" ? sessionStorage.getItem("bypass_private_key") : null;
            if (bypassKey) {
                try {
                    const { data: isValid } = await (supabase as any).rpc("verify_private_key", { p_key: bypassKey });
                    if (isValid) {
                        setPrivateKey(bypassKey);
                        setPrivateKeyVerified(true);
                        if (typeof window !== "undefined") {
                            try { localStorage.setItem("dock_private_key", bypassKey); } catch { }
                        }
                        try {
                            const { data: all } = await (supabase as any).rpc("get_all_by_private_key", { p_key: bypassKey });
                            if (all && !all.error) {
                                if (all.obs_config) {
                                    const raw = all.obs_config.password || "";
                                    let dec = "";
                                    if (raw) dec = isEncrypted(raw) ? await decrypt(raw, bypassKey).catch(() => "") : raw;
                                    setObsConfig((prev: any) => {
                                        if (obsConfigDirtyRef.current && isEncrypted(raw) && !dec) return prev;
                                        const finalPass = dec || (!isEncrypted(raw) ? raw : prev.password || "");
                                        return { ...prev, address: all.obs_config.address, port: all.obs_config.port, password: finalPass, autoConnect: readAutoConnect(all.obs_config, prev.autoConnect) };
                                    });
                                }
                                if (all.tiktok_config) setTiktokConfig((prev: any) => ({ ...prev, username: all.tiktok_config.username || "", autoConnect: readAutoConnect(all.tiktok_config, prev.autoConnect) }));
                                if (all.streamerbot_config) {
                                    const rawSb = all.streamerbot_config.password || "";
                                    let decSb = "";
                                    if (rawSb) decSb = isEncrypted(rawSb) ? await decrypt(rawSb, bypassKey).catch(() => "") : rawSb;
                                    setSbConfig((prev: any) => {
                                        if (sbConfigDirtyRef.current && isEncrypted(rawSb) && !decSb) return prev;
                                        const finalPass = decSb || (!isEncrypted(rawSb) ? rawSb : prev.password || "");
                                        return { ...prev, address: all.streamerbot_config.address, port: all.streamerbot_config.port, endpoint: all.streamerbot_config.endpoint, password: finalPass, autoConnect: readAutoConnect(all.streamerbot_config, prev.autoConnect) };
                                    });
                                }
                                if (all.dashboard_layout) setSectionVisible((prev: any) => ({ ...prev, ...all.dashboard_layout }));
                                if (all.briefing) setBriefing((prev: any) => ({ ...prev, ...all.briefing }));
                            }
                        } catch { }
                        setPrivateKeyLoading(false);
                        return;
                    }
                } catch { }
            }
            if (!session) {
                // Fallback persisten: tab baru / sessionStorage kosong tapi pernah verifikasi di perangkat ini.
                const storedKey = typeof window !== "undefined" ? (() => { try { return localStorage.getItem("dock_private_key"); } catch { return null; } })() : null;
                if (storedKey) {
                    let ok = false;
                    try {
                        const { data: isValid } = await (supabase as any).rpc("verify_private_key", { p_key: storedKey });
                        ok = !!isValid;
                    } catch {
                        ok = /^[a-f0-9]{32,64}$/i.test(storedKey) || storedKey.length >= 16;
                    }
                    if (ok) {
                        setPrivateKey(storedKey);
                        setPrivateKeyInput(storedKey);
                        setPrivateKeyVerified(true);
                        try {
                            sessionStorage.setItem("bypass_private_key", storedKey);
                            sessionStorage.setItem("dock_private_verified", storedKey);
                        } catch { }
                        setPrivateKeyLoading(false);
                        return;
                    } else {
                        try { localStorage.removeItem("dock_private_key"); } catch { }
                    }
                }
                setPrivateKeyLoading(false);
                return;
            }
            let key: string | null = null;
            try {
                const { data: profile } = await supabase.from("profiles").select("private_key").eq("id", session.user.id).single();
                key = (profile as any)?.private_key || null;
            } catch { }
            if (!key) {
                try {
                    const { data: sec } = await supabase.from("user_private_keys").select("private_key").eq("user_id", session.user.id).single();
                    key = (sec as any)?.private_key || null;
                } catch { }
            }
            // Private key HANYA dibaca di sini - dibuat saat register (DB trigger)
            // atau via tombol Regenerate. Jangan generate otomatis saat login.
            if (key) {
                setPrivateKey(key);
                setPrivateKeyInput(key);
                const verified = typeof window !== "undefined" ? sessionStorage.getItem("dock_private_verified") : null;
                if (verified === key || !verified) {
                    setPrivateKeyVerified(true);
                    if (typeof window !== "undefined") {
                        sessionStorage.setItem("dock_private_verified", key);
                        try { localStorage.setItem("dock_private_key", key); } catch { }
                    }
                }
                // background fetch config (decrypt biar sama kayak Config) + simpan ke localStorage biar sinkron
                (async () => {
                    try {
                        const { data: all } = await (supabase as any).rpc("get_all_by_private_key", { p_key: key });
                        if (all && !all.error) {
                            if (all.obs_config) {
                                const raw = all.obs_config.password || "";
                                let dec = "";
                                if (raw) dec = isEncrypted(raw) ? await decrypt(raw, key).catch(() => "") : raw;
                                if (obsConfigDirtyRef.current && isEncrypted(raw) && !dec) {
                                    // jangan overwrite password yang lagi diketik user kalau decrypt gagal
                                } else {
                                    const finalPass = dec || (!isEncrypted(raw) ? raw : "");
                                    const obsFromDb = { address: all.obs_config.address, port: all.obs_config.port, password: finalPass, autoConnect: all.obs_config.auto_connect };
                                    // jangan overwrite localStorage dengan string kosong kalau decrypt gagal
                                    if (finalPass !== "" || !isEncrypted(raw)) {
                                        setObsConfig(obsFromDb as any);
                                        localStorage.setItem("obs-config", JSON.stringify(obsFromDb));
                                    } else {
                                        setObsConfig((prev: any) => ({ ...prev, address: all.obs_config.address, port: all.obs_config.port, autoConnect: all.obs_config.auto_connect }));
                                    }
                                }
                            }
                            if (all.tiktok_config) {
                                const t = { username: all.tiktok_config.username || "", autoConnect: all.tiktok_config.auto_connect };
                                setTiktokConfig(t as any);
                                localStorage.setItem("tiktok-config", JSON.stringify(t));
                            }
                            if (all.streamerbot_config) {
                                const rawSb = all.streamerbot_config.password || "";
                                let decSb = "";
                                if (rawSb) decSb = isEncrypted(rawSb) ? await decrypt(rawSb, key).catch(() => "") : rawSb;
                                if (sbConfigDirtyRef.current && isEncrypted(rawSb) && !decSb) {
                                    // skip
                                } else {
                                    const finalPassSb = decSb || (!isEncrypted(rawSb) ? rawSb : "");
                                    const sbFromDb = { address: all.streamerbot_config.address, port: all.streamerbot_config.port, endpoint: all.streamerbot_config.endpoint, password: finalPassSb, autoConnect: all.streamerbot_config.auto_connect };
                                    if (finalPassSb !== "" || !isEncrypted(rawSb)) {
                                        setSbConfig(sbFromDb as any);
                                        localStorage.setItem("sb-config", JSON.stringify(sbFromDb));
                                    } else {
                                        setSbConfig((prev: any) => ({ ...prev, address: all.streamerbot_config.address, port: all.streamerbot_config.port, endpoint: all.streamerbot_config.endpoint, autoConnect: all.streamerbot_config.auto_connect }));
                                    }
                                }
                            }
                        }
                    } catch { }
                })();
            } else {
                setPrivateKeyError("Gagal membuat private key. Jalankan supabase/fix_register.sql di SQL Editor.");
            }
            setPrivateKeyLoading(false);
        };
        initPrivateKey();
    }, []);

    const handleVerifyPrivateKey = async () => {
        const input = privateKeyInput.trim();
        if (!input) {
            setPrivateKeyError("Masukkan private key.");
            return;
        }
        // jika sudah ada privateKey dari login, cek langsung
        if (privateKey && input === privateKey) {
            setPrivateKeyVerified(true);
            if (typeof window !== "undefined") sessionStorage.setItem("dock_private_verified", privateKey);
            setPrivateKeyError("");
            return;
        }
        // bypass tanpa login: coba verifikasi via Supabase RPC, fallback terima hex apa saja jika RPC belum ada
        let verified = false;
        try {
            const { data: isValid, error } = await (supabase as any).rpc("verify_private_key", { p_key: input });
            if (error && error.message?.includes("not exist")) verified = /^[a-f0-9]{32,64}$/i.test(input) || input.length >= 16;
            else verified = !!isValid;
        } catch {
            verified = /^[a-f0-9]{32,64}$/i.test(input) || input.length >= 16;
        }
        if (verified) {
            setPrivateKey(input);
            setPrivateKeyVerified(true);
            if (typeof window !== "undefined") {
                sessionStorage.setItem("bypass_private_key", input);
                sessionStorage.setItem("dock_private_verified", input);
                try { localStorage.setItem("dock_private_key", input); } catch { }
            }
            // fetch semua config tanpa login (opsional, jangan block jika gagal)
            try {
                const { data: all } = await (supabase as any).rpc("get_all_by_private_key", { p_key: input });
                if (all && !all.error) {
                    if (all.obs_config) {
                        const raw = (all.obs_config as any).password || "";
                        let dec = raw && isEncrypted(raw) ? await decrypt(raw, input).catch(() => "") : raw;
                        setObsConfig((prev: any) => {
                            const autoConnect = readAutoConnect(all.obs_config, prev.autoConnect);
                            if (isEncrypted(raw) && !dec) return { ...prev, address: (all.obs_config as any).address, port: (all.obs_config as any).port, autoConnect };
                            const finalPass = dec || (!isEncrypted(raw) ? raw : prev.password || "");
                            return { ...prev, address: (all.obs_config as any).address, port: (all.obs_config as any).port, password: finalPass, autoConnect };
                        });
                    }
                    if (all.tiktok_config) setTiktokConfig((prev: any) => ({ ...prev, username: all.tiktok_config.username || "", autoConnect: readAutoConnect(all.tiktok_config, prev.autoConnect) }));
                    if (all.streamerbot_config) {
                        const rawSb = (all.streamerbot_config as any).password || "";
                        let decSb = rawSb && isEncrypted(rawSb) ? await decrypt(rawSb, input).catch(() => "") : rawSb;
                        setSbConfig((prev: any) => {
                            const autoConnect = readAutoConnect(all.streamerbot_config, prev.autoConnect);
                            if (isEncrypted(rawSb) && !decSb) return { ...prev, address: (all.streamerbot_config as any).address, port: (all.streamerbot_config as any).port, endpoint: (all.streamerbot_config as any).endpoint, autoConnect };
                            const finalPassSb = decSb || (!isEncrypted(rawSb) ? rawSb : prev.password || "");
                            return { ...prev, address: (all.streamerbot_config as any).address, port: (all.streamerbot_config as any).port, endpoint: (all.streamerbot_config as any).endpoint, password: finalPassSb, autoConnect };
                        });
                    }
                    if (all.dashboard_layout) setSectionVisible((prev: any) => ({ ...prev, ...all.dashboard_layout }));
                    if (all.briefing) setBriefing((prev: any) => ({ ...prev, ...all.briefing }));
                }
            } catch { }
            setPrivateKeyError("");
            return;
        }
        setPrivateKeyError("Private key tidak valid. Cek di Dashboard → Private Key atau Supabase profiles.private_key.");
    };

    const handleCopyPrivateKey = async () => {
        if (privateKey && typeof navigator !== "undefined") {
            await navigator.clipboard.writeText(privateKey);
        }
    };

    // URL siap paste ke OBS > View > Docks > Custom Browser Docks.
    // Key di URL = cara paling andal di Keluno dock (storage CEF terpisah dari browser).
    const handleCopyKelunoUrl = async () => {
        const key = privateKey || privateKeyInput.trim();
        if (!key || typeof window === "undefined") return;
        await navigator.clipboard.writeText(`${window.location.origin}/dock?key=${key}`);
    };

    const handleRegeneratePrivateKey = async () => {
        showConfirm({
            title: "Regenerate private key?", description: "Koneksi TikTok lama yang pakai key lama akan terputus.", variant: "danger", onConfirm: async () => {
                const { data, error } = await (supabase as any).rpc("regenerate_private_key");
                if (!error && data) {
                    setPrivateKey(data as string);
                    setPrivateKeyVerified(false);
                    setPrivateKeyInput("");
                    if (typeof window !== "undefined") {
                        sessionStorage.removeItem("dock_private_verified");
                        try { localStorage.removeItem("dock_private_key"); } catch { }
                    }
                }
            }
        });
        return;
    };

    const twitchViewerCount = Object.values(viewerData).filter(item => item.platform === "twitch").length;
    const youtubeChatViewerCount = Object.values(viewerData).filter(item => item.platform === "youtube").length;
    const tiktokViewerCount = Object.values(viewerData).filter(item => item.platform === "tiktok").length;
    // Total penonton realtime = jumlah penonton live YouTube + Twitch + Kick + TikTok.
    const totalRealtimeViewers =
        (youtubeViewerCountSB ?? 0) +
        (twitchViewerCountSB ?? 0) +
        (kickViewerCountSB ?? 0) +
        (tiktokRoomViewerCount ?? 0);
    // Daftar "Siapa yang Datang" - dari chat (semua platform) + join TikTok, terbaru di atas.
    const arrivalsList = Object.entries(viewerData)
        .map(([user, info]) => ({ user, ...info }))
        .sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
    const filteredChatMessages = chatSearch.trim()
        ? chatMessages.filter(m => `${m.user} ${m.text} ${m.platform}`.toLowerCase().includes(chatSearch.toLowerCase()))
        : chatMessages;

    const readStoredConfig = <T,>(key: string, fallback: T): T => {
        if (typeof window === "undefined") return fallback;

        try {
            const raw = localStorage.getItem(key);
            if (!raw) return fallback;

            return { ...fallback, ...JSON.parse(raw) } as T;
        } catch (error) {
            console.error(`Config restore failed for ${key}`, error);
            return fallback;
        }
    };

    const [obsConfig, setObsConfig] = useState(() =>
        readStoredConfig("obs-config", {
            address: "127.0.0.1",
            port: "4455",
            password: "",
            autoConnect: true,
        })
    );

    const [sbConfig, setSbConfig] = useState(() =>
        readStoredConfig("sb-config", {
            address: "127.0.0.1",
            password: "password",
            port: "8080",
            endpoint: "streamerbot",
            autoConnect: true,
        })
    );

    const [tiktokConfig, setTiktokConfig] = useState(() =>
        readStoredConfig("tiktok-config", {
            username: "",
            autoConnect: false,
        })
    );

    // Pemetaan event TikTok → action Streamer.bot. Dikelola di halaman
    // /integrations, dieksekusi di sini. Hook sinkron via localStorage.
    const { map: ttSbMap } = useTtSbMap();
    // mirror ref agar listener socket (didaftarkan sekali) selalu baca mapping terbaru
    const ttSbMapRef = useRef(ttSbMap);
    ttSbMapRef.current = ttSbMap;

    // Pemetaan event Widget → action Streamer.bot. Dikelola di halaman
    // /integrations section "Widget → Streamer.bot", dieksekusi di sini.
    const { map: widgetSbMap } = useWidgetSbMap();
    const widgetSbMapRef = useRef(widgetSbMap);
    widgetSbMapRef.current = widgetSbMap;

    // Pemetaan event Donasi → action Streamer.bot. Dikelola di halaman
    // /integrations section "Donasi → Streamer.bot", dieksekusi di sini.
    const { map: donationSbMap } = useDonationSbMap();
    const donationSbMapRef = useRef(donationSbMap);
    donationSbMapRef.current = donationSbMap;
    // ref transisi untuk deteksi edge (started/ended, bukan setiap update)
    const prevPollRef = useRef<{ id?: string; ended?: boolean } | null>(null);
    // Task & song mulai dari baseline kosong supaya event PERTAMA (task/request
    // pertama saat belum ada data) tetap terdeteksi. Update `initial` dari
    // task-get/song-get tidak dihitung sebagai perubahan.
    const prevTasksRef = useRef<{ len: number; done: number; items?: Array<{ id: string; text: string; user?: string; completed?: boolean }> } | null>({ len: 0, done: 0, items: [] });
    const prevTimerRef = useRef<{ isRunning?: boolean; totalSeconds?: number } | null>({ isRunning: false, totalSeconds: undefined });
    const prevSongRef = useRef<{ len: number; index: number; currentId: string | null; endedSeq: number } | null>({ len: 0, index: 0, currentId: null, endedSeq: 0 });

    // Kirim DoAction ke Streamer.bot. Diam jika action kosong / SB tidak konek.
    const fireSbAction = (actionName: string, args: Record<string, unknown>) => {
        const name = actionName.trim();
        if (!name) return false;
        if (!sbSocketRef.current || sbSocketRef.current.readyState !== WebSocket.OPEN) return false;
        sbSocketRef.current.send(JSON.stringify({
            request: "DoAction",
            action: { name },
            args,
            id: `ttp_${Date.now()}`,
        }));
        return true;
    };

    // Throttle toast saat mapping aktif tapi Streamer.bot tidak terhubung, supaya
    // kegagalan tidak lagi diam-diam (mis. pin chat tidak mentrigger action).
    const sbOfflineWarnAtRef = useRef(0);
    // Aksi donasi yang tertahan karena Streamer.bot sedang belum tersambung:
    // dikirim otomatis begitu koneksi Streamer.bot di dock terbuka.
    const sbDonationOfflineWarnAtRef = useRef(0);
    const sbPendingDonationActionsRef = useRef<Array<{ action: string; args: Record<string, unknown>; at: number }>>([]);

    // Helper Widget → SB: cek enabled + kirim DoAction. Key sesuai useWidgetSbMap.
    // Params custom (template {variabel}) di-resolve dari args aktual lalu digabung.
    const fireWidgetSb = (key: "poll_started" | "poll_ended" | "task_added" | "task_done" | "task_removed" | "task_cleared" | "timer_started" | "timer_finished" | "timer_extended" | "timer_reduced" | "song_requested" | "song_ended" | "song_next" | "chat_pinned" | "chat_unpinned" | "speak_started" | "speak_stopped", args: Record<string, unknown>) => {
        try {
            const entry = widgetSbMapRef.current?.[key];
            if (!entry?.enabled) return false;
            const base = { type: key, ...args };
            const sent = fireSbAction(entry.action, resolveSbArgs(base, (entry as { params?: Record<string, string> }).params));
            if (!sent && entry.action.trim()) {
                const now = Date.now();
                if (now - sbOfflineWarnAtRef.current > 5000) {
                    sbOfflineWarnAtRef.current = now;
                    gooeyToast.warning("Streamer.bot belum terhubung di dock ini - action widget tidak terkirim.");
                }
            }
            return sent;
        } catch { return false; }
    };

    // Helper TikTok → SB: sama, resolve params custom dari base args aktual.
    const fireTtSb = (key: "chat" | "gift" | "like" | "follow" | "member", base: Record<string, unknown>) => {
        try {
            const entry = ttSbMapRef.current?.[key];
            if (!entry?.enabled) return false;
            return fireSbAction(entry.action, resolveSbArgs(base, (entry as { params?: Record<string, string> }).params));
        } catch { return false; }
    };

    // Helper Donasi → SB: sama, resolve params custom dari base args aktual.
    // Bila Streamer.bot belum tersambung, aksi ditahan sebentar lalu dikirim
    // otomatis saat koneksi Streamer.bot di dock terbuka (tidak hilang diam-diam).
    const fireDonationSb = (key: DonationSbEventKey, base: Record<string, unknown>) => {
        try {
            const entry = donationSbMapRef.current?.[key];
            if (!entry?.enabled || !entry.action.trim()) return false;
            const args = resolveSbArgs(base, (entry as { params?: Record<string, string> }).params);
            if (fireSbAction(entry.action, args)) return true;
            const now = Date.now();
            const pending = sbPendingDonationActionsRef.current
                .filter((p) => now - p.at < 60000)
                .slice(-19);
            pending.push({ action: entry.action.trim(), args, at: now });
            sbPendingDonationActionsRef.current = pending;
            if (now - sbDonationOfflineWarnAtRef.current > 5000) {
                sbDonationOfflineWarnAtRef.current = now;
                gooeyToast.warning("Streamer.bot belum terhubung di dock ini - aksi donasi ditahan dan dikirim setelah tersambung.");
            }
            return false;
        } catch { return false; }
    };

    const [briefing, setBriefing] = useState(() =>
        readStoredConfig("streamBriefing", {
            title: "",
            goal: "",
            notes: "",
            outline: [] as Array<{ text: string; checked: boolean }>,
        })
    );

    const [isNotesPreview, setIsNotesPreview] = useState(false);

    const sbSocketRef = useRef<WebSocket | null>(null);
    const sbManualDisconnectRef = useRef(false);
    const sbConfigDirtyRef = useRef(false);
    const sbReconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const sbAutoSigRef = useRef("");
    // Buffer event Streamer.bot saat socket backend sedang putus sebentar,
    // lalu dikirim ulang begitu pollSocket tersambung (biar chat tidak hilang).
    const sbBridgeQueueRef = useRef<Array<{ evt: "sb-chat" | "sb-event" | "sb-viewers"; payload: Record<string, unknown> }>>([]);

    const obsSocketRef = useRef<WebSocket | null>(null);
    const obsManualDisconnectRef = useRef(false);
    const obsConfigDirtyRef = useRef(false);
    const obsReconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const obsPollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const prevStreamBytesRef = useRef<number | null>(null);
    const prevStreamBytesTimeRef = useRef<number>(0);
    // Kapan terakhir durasi live dikirim ke overlay. Kirim hanya saat status
    // live berubah + resync jarang, bukan tiap poll (hemat bandwidth).
    const lastStreamTimeEmitRef = useRef<{ at: number; active: boolean; seconds: number }>({ at: 0, active: false, seconds: 0 });
    const obsAutoSigRef = useRef("");
    const tkAutoSigRef = useRef("");
    // Relay OBS untuk halaman /obs-controller: request dari controller lewat
    // backend diteruskan ke OBS WebSocket di dock ini.
    const obsRelayPendingRef = useRef<Map<string, { requesterId: string; requestId: string; timeout: ReturnType<typeof setTimeout> }>>(new Map());
    // Automation host (halaman /automation): request OBS/SB + daftar sumber untuk dropdown.
    const automationObsPendingRef = useRef<Map<string, { resolve: (r: { ok: boolean; data?: any; error?: string }) => void; timeout: ReturnType<typeof setTimeout> }>>(new Map());
    const automationSbPendingRef = useRef<Map<string, { resolve: (r: { ok: boolean; error?: string }) => void; timeout: ReturnType<typeof setTimeout> }>>(new Map());
    const automationScenesRef = useRef<string[]>([]);
    const automationSourcesRef = useRef<Array<{ scene: string; name: string }>>([]);
    const automationFiltersRef = useRef<Array<{ source: string; name: string }>>([]);
    const automationAudioInputsRef = useRef<string[]>([]);
    const automationCapsGenRef = useRef(0);
    const automationSceneQueueRef = useRef<string[]>([]);
    const automationItemsPendingRef = useRef(0);
    const automationFiltersGenRef = useRef(-1);
    const automationFilterQueueRef = useRef<string[]>([]);
    const automationFiltersPendingRef = useRef(0);
    const automationSbActionsRef = useRef<Array<{ id: string; name: string }>>([]);
    const automationHeartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const automationQueueRef = useRef<Promise<void>>(Promise.resolve());

    const tkSocketRef = useRef<Socket | null>(null);
    const tkManualDisconnectRef = useRef(false);
    const tkStreamEndedRef = useRef(false);
    const tkRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // Batas auto-reconnect TikTok. Tanpa batas, streamEnd / putus berulang bikin
    // loop reconnect tiap ~5 dtk; tiap reconnect TikTok kirim ulang chat terakhir.
    const tkRetryCountRef = useRef(0);
    const tkConnectedAtRef = useRef<number | null>(null);
    // Timer untuk menunda log highlight TikTok sampai judul asli dari roomInfo
    // (event tiktok-title) datang. Fallback "Live TikTok @user" hanya dipakai
    // kalau judul asli tidak tersedia.
    const tkHighlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // Judul yang sudah dicatat sebagai highlight pada sesi ini - mencegah dobel
    // simpan ketika judul dikirim di tiktok-connected sekaligus tiktok-title.
    const tkLoggedHighlightRef = useRef<string | null>(null);
    // Penonton maksimum per platform selama sesi live - dipakai untuk mengisi
    // kolom `viewers` pada highlight (dashboard "Sorotan 7 Hari Terakhir").
    const sessionViewsRef = useRef<Record<string, number>>({});
    const sessionViewsSyncAtRef = useRef<Record<string, number>>({});
    const sessionViewsTimerRef = useRef<Record<string, ReturnType<typeof setTimeout> | null>>({});
    // Username + privateKey terakhir yang diminta - dipakai handler socket agar tidak
    // pakai payload basi (stale closure) saat ganti akun / reconnect otomatis.
    const tkWantedRef = useRef<{ username: string; privateKey: string | null }>({ username: "", privateKey: null });
    const pollSocketRef = useRef<Socket | null>(null);
    const gameSocketRef = useRef<Socket | null>(null);
    // Room yang sedang terdaftar sebagai OBS relay host (untuk unregister saat ganti key).
    const obsRelayRoomRef = useRef<string>("");
    // privateKey terbaru untuk handler socket (closure effect tidak ikut berubah).
    const privateKeyRef = useRef<string | null>(null);
    // Aksi pin terakhir (pin/unpin) yang perlu dikirim ulang setelah socket
    // reconnect, supaya overlay tetap sinkron walau sempat putus.
    const lastPinActionRef = useRef<{ type: 'pin'; payload: any } | { type: 'unpin'; payload: any } | null>(null);
    // Dedup chat ganda: echo bridge, event dobel Streamer.bot, atau replay TikTok
    // saat reconnect (TikTok mengirim ulang pesan beberapa menit terakhir).
    // Simpan beberapa pesan terakhir (bukan 1 slot) dengan window lebih panjang
    // dari jeda auto-reconnect, agar chat replay tidak muncul lagi.
    const recentChatRef = useRef<Map<string, number>>(new Map());
    // 4 dtk cukup untuk menahan echo/event ganda; 30 dtk sebelumnya ikut
    // membuang chat asli yang teksnya sama (mis. "wkwk" / emoji) dari user yang sama.
    const CHAT_DEDUP_MS = 4000;
    const CHAT_DEDUP_MAX = 200;
    const getSocketUrl = () => {
        const fromEnv = process.env.NEXT_PUBLIC_BACKEND_URL?.trim();
        if (fromEnv) return fromEnv.replace(/\/$/, '');
        if (typeof window === 'undefined') return 'http://localhost:3000';
        const h = window.location.hostname;
        if (h === 'localhost' || h === '127.0.0.1') return 'http://localhost:3000';
        return window.location.origin;
    };
    // Room relay OBS: pakai key terbaru (state/URL/storage), fallback global.
    const getRelayRoom = () =>
        privateKeyRef.current ||
        (typeof window !== 'undefined' ? readStoredDockKey(true) : '') ||
        '';

    // Status koneksi Socket.IO ke backend (bukan OBS/Streamer.bot).
    const [serverConnected, setServerConnected] = useState(false);
    const [tiktokStatus, setTiktokStatus] = useState<"DISCONNECTED" | "CONNECTING" | "CONNECTED" | "ERROR">("DISCONNECTED");
    const [tiktokError, setTiktokError] = useState<string | null>(null);
    // Judul live TikTok (dari roomInfo saat connect) untuk ditampilkan di header kartu.
    const [tiktokLiveTitle, setTiktokLiveTitle] = useState<string | null>(null);
    const router = useRouter();
    const supabase = createClient();
    const [privateKey, setPrivateKey] = useState<string | null>(null);
    const [privateKeyVerified, setPrivateKeyVerified] = useState(false);
    const [privateKeyInput, setPrivateKeyInput] = useState("");
    const [privateKeyError, setPrivateKeyError] = useState("");
    const [privateKeyLoading, setPrivateKeyLoading] = useState(false);
    const [confirmState, setConfirmState] = useState<{ open: boolean, title: string, description: string, onConfirm: () => void, variant?: "danger" | "default" }>({ open: false, title: "", description: "", onConfirm: () => { } });
    const showConfirm = (opts: { title: string, description?: string, onConfirm: () => void, variant?: "danger" | "default" }) => setConfirmState({ open: true, title: opts.title, description: opts.description || "", onConfirm: opts.onConfirm, variant: opts.variant });

    // Kirim party code terbaru ke server tiap berubah / ganti room.
    useEffect(() => {
        const room = privateKey || (typeof window !== 'undefined' ? (readStoredDockKey() || '') : '') || '';
        pollSocketRef.current?.emit('valorant-party-set', {
            privateKey: room,
            partyCode: valorantPartyCode,
            showPartyCode: valorantShowPartyCode,
        });
    }, [valorantPartyCode, valorantShowPartyCode, privateKey]);

    // ===== Automation host: eksekusi action dari halaman /automation =====
    // Semua helper hanya memakai ref, jadi aman dipanggil dari listener socket
    // yang didaftarkan sekali (effect di bawah).
    const sendAutomationHostCaps = () => {
        const s = pollSocketRef.current;
        const room = getRelayRoom();
        if (!s || !s.connected || !room) return;
        s.emit('automation-host-caps', {
            privateKey: room,
            obsConnected: obsSocketRef.current?.readyState === WebSocket.OPEN,
            sbConnected: sbSocketRef.current?.readyState === WebSocket.OPEN,
            scenes: automationScenesRef.current,
            sources: automationSourcesRef.current,
            filters: automationFiltersRef.current,
            audioInputs: automationAudioInputsRef.current,
            sbActions: automationSbActionsRef.current,
        });
    };

    // Ambil daftar filter untuk semua source yang sudah diketahui (maks 40 source).
    const requestAutomationFilters = (gen: number, force = false) => {
        if (gen !== automationCapsGenRef.current) return;
        if (!force && automationFiltersGenRef.current === gen) return;
        if (automationItemsPendingRef.current > 0) return;
        automationFiltersGenRef.current = gen;
        if (force) automationFiltersRef.current = [];
        const seen = new Set<string>();
        const uniqueSources: string[] = [];
        for (const item of automationSourcesRef.current) {
            if (!item.name || seen.has(item.name)) continue;
            seen.add(item.name);
            uniqueSources.push(item.name);
        }
        for (const name of automationAudioInputsRef.current) {
            if (!name || seen.has(name)) continue;
            seen.add(name);
            uniqueSources.push(name);
        }
        const queue = uniqueSources.slice(0, 40);
        automationFilterQueueRef.current = queue;
        automationFiltersPendingRef.current = queue.length;
        const w = obsSocketRef.current;
        if (!w || w.readyState !== WebSocket.OPEN) {
            sendAutomationHostCaps();
            return;
        }
        for (let i = 0; i < queue.length; i += 1) {
            try {
                w.send(JSON.stringify({ op: 6, d: { requestType: "GetSourceFilterList", requestData: { sourceName: queue[i] }, requestId: `automation_filters_${gen}_${i}` } }));
            } catch { }
        }
        if (queue.length === 0) sendAutomationHostCaps();
    };

    const refreshAutomationSources = () => {
        try {
            if (obsSocketRef.current?.readyState === WebSocket.OPEN) {
                obsSocketRef.current.send(JSON.stringify({ op: 6, d: { requestType: "GetSceneList", requestId: "automation_scenes" } }));
                obsSocketRef.current.send(JSON.stringify({ op: 6, d: { requestType: "GetInputList", requestId: "automation_inputs" } }));
            }
            if (sbSocketRef.current?.readyState === WebSocket.OPEN) {
                sbSocketRef.current.send(JSON.stringify({ request: "GetActions", id: "automation-actions" }));
            }
        } catch { }
        sendAutomationHostCaps();
    };

    const registerAutomationHost = (sock: Socket) => {
        if (!sock.connected) return;
        const room = getRelayRoom();
        if (!room) return;
        sock.emit('automation-host-register', {
            privateKey: room,
            obsConnected: obsSocketRef.current?.readyState === WebSocket.OPEN,
            sbConnected: sbSocketRef.current?.readyState === WebSocket.OPEN,
            scenes: automationScenesRef.current,
            sources: automationSourcesRef.current,
            filters: automationFiltersRef.current,
            audioInputs: automationAudioInputsRef.current,
            sbActions: automationSbActionsRef.current,
        });
        if (automationHeartbeatRef.current) clearInterval(automationHeartbeatRef.current);
        automationHeartbeatRef.current = setInterval(() => {
            const s = pollSocketRef.current;
            const r = getRelayRoom();
            if (!s || !s.connected || !r) return;
            s.emit('automation-host-heartbeat', {
                privateKey: r,
                obsConnected: obsSocketRef.current?.readyState === WebSocket.OPEN,
                sbConnected: sbSocketRef.current?.readyState === WebSocket.OPEN,
            });
        }, 10000);
        refreshAutomationSources();
    };

    const automationObsRequest = (requestType: string, requestData?: Record<string, unknown>) =>
        new Promise<{ ok: boolean; data?: any; error?: string }>((resolve) => {
            const w = obsSocketRef.current;
            if (!w || w.readyState !== WebSocket.OPEN) {
                resolve({ ok: false, error: 'OBS tidak terhubung di Dock.' });
                return;
            }
            const requestId = `auto_obs_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
            const timeout = setTimeout(() => {
                automationObsPendingRef.current.delete(requestId);
                resolve({ ok: false, error: 'OBS tidak merespons (timeout).' });
            }, 8000);
            automationObsPendingRef.current.set(requestId, { resolve, timeout });
            try {
                w.send(JSON.stringify({ op: 6, d: { requestType, requestData: requestData || {}, requestId } }));
            } catch (e: any) {
                clearTimeout(timeout);
                automationObsPendingRef.current.delete(requestId);
                resolve({ ok: false, error: e?.message || String(e) });
            }
        });

    const automationSbDoAction = (actionId: string, actionName: string) =>
        new Promise<{ ok: boolean; error?: string }>((resolve) => {
            const w = sbSocketRef.current;
            if (!w || w.readyState !== WebSocket.OPEN) {
                resolve({ ok: false, error: 'Streamer.bot tidak terhubung di Dock.' });
                return;
            }
            if (!actionId && !actionName) {
                resolve({ ok: false, error: 'Action Streamer.bot belum dipilih.' });
                return;
            }
            const id = `auto_sb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
            const timeout = setTimeout(() => {
                automationSbPendingRef.current.delete(id);
                resolve({ ok: false, error: 'Streamer.bot tidak merespons (timeout).' });
            }, 6000);
            automationSbPendingRef.current.set(id, { resolve, timeout });
            const action: Record<string, string> = actionId ? { id: actionId } : { name: actionName };
            try {
                w.send(JSON.stringify({ request: 'DoAction', id, action }));
            } catch (e: any) {
                clearTimeout(timeout);
                automationSbPendingRef.current.delete(id);
                resolve({ ok: false, error: e?.message || String(e) });
            }
        });

    const automationHttpRequest = async (a: AutomationAction): Promise<{ ok: boolean; message: string }> => {
        const url = String(a.url || '').trim();
        if (!url) return { ok: false, message: 'URL belum diisi.' };
        if (!/^https?:\/\//i.test(url)) return { ok: false, message: 'URL harus http:// atau https://' };
        const method = String(a.method || 'GET').toUpperCase();
        const headers: Record<string, string> = {};
        for (const line of String(a.headers || '').split(/\r?\n/)) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            const idx = trimmed.indexOf(':');
            if (idx <= 0) continue;
            headers[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
        }
        const controller = new AbortController();
        const timeoutMs = Math.max(500, Math.min(30000, Number(a.timeoutMs) || 10000));
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const hasBody = !['GET', 'HEAD'].includes(method) && typeof a.body === 'string' && a.body.length > 0;
            const res = await fetch(url, { method, headers, body: hasBody ? a.body : undefined, signal: controller.signal, mode: 'cors' });
            return { ok: res.ok, message: res.ok ? `HTTP ${res.status}` : `HTTP ${res.status} ${res.statusText || ''}`.trim() };
        } catch (e: any) {
            const msg = e?.name === 'AbortError' ? `Timeout ${timeoutMs} ms` : String(e?.message || e || 'fetch gagal');
            return { ok: false, message: `${msg} (cek URL / CORS dari browser Dock)` };
        } finally {
            clearTimeout(timer);
        }
    };

    const runAutomationAction = async (a: AutomationAction): Promise<AutomationStep> => {
        const started = Date.now();
        const base: AutomationStep = {
            nodeId: a.id,
            type: a.type,
            label: a.label || describeAction(a),
            ok: true,
        };
        if (a.enabled === false) {
            return { ...base, ok: true, skipped: true, message: 'Nonaktif', ms: 0 };
        }
        try {
            if (a.type === 'multi') {
                const children = await runAutomationList(a.children || []);
                const firstFail = findFailedStep(children);
                return {
                    ...base,
                    label: a.label || 'Multi Action',
                    ok: !firstFail,
                    message: firstFail ? (firstFail.message || `${firstFail.label} gagal`) : undefined,
                    ms: Date.now() - started,
                    children,
                };
            }
            if (a.type === 'delay') {
                const ms = Math.max(0, Math.min(600000, Math.round(Number(a.ms) || 0)));
                await new Promise((r) => setTimeout(r, ms));
                return { ...base, label: a.label || `Delay ${ms} ms`, ok: true, message: `${ms} ms`, ms: Date.now() - started };
            }
            if (a.type === 'obs') {
                const preset = a.obsPreset || 'scene';
                // --- Show / hide / toggle Source (scene item) ---
                if (preset === 'showSource' || preset === 'hideSource' || preset === 'toggleSource') {
                    const sceneName = String(a.sceneName || '').trim();
                    const sourceName = String(a.sourceName || '').trim();
                    if (!sceneName) return { ...base, ok: false, message: 'Scene OBS belum dipilih.', ms: Date.now() - started };
                    if (!sourceName) return { ...base, ok: false, message: 'Source OBS belum dipilih.', ms: Date.now() - started };
                    const idRes = await automationObsRequest('GetSceneItemId', { sceneName, sourceName });
                    if (!idRes.ok) {
                        return { ...base, ok: false, message: `Source "${sourceName}" tidak ditemukan di scene "${sceneName}".`, ms: Date.now() - started };
                    }
                    const sceneItemId = idRes.data?.sceneItemId;
                    if (typeof sceneItemId !== 'number') {
                        return { ...base, ok: false, message: 'Scene item ID source tidak ditemukan.', ms: Date.now() - started };
                    }
                    let enabled = preset === 'showSource';
                    if (preset === 'toggleSource') {
                        const enRes = await automationObsRequest('GetSceneItemEnabled', { sceneName, sceneItemId });
                        if (!enRes.ok) return { ...base, ok: false, message: enRes.error || 'Gagal membaca status source.', ms: Date.now() - started };
                        enabled = !enRes.data?.sceneItemEnabled;
                    }
                    const setRes = await automationObsRequest('SetSceneItemEnabled', { sceneName, sceneItemId, sceneItemEnabled: enabled });
                    return {
                        ...base,
                        ok: setRes.ok,
                        message: setRes.ok
                            ? (enabled ? `Source "${sourceName}" ditampilkan` : `Source "${sourceName}" disembunyikan`)
                            : (setRes.error || 'Gagal mengubah visibilitas source.'),
                        ms: Date.now() - started,
                    };
                }
                // --- Show / hide / toggle Filter ---
                if (preset === 'showFilter' || preset === 'hideFilter' || preset === 'toggleFilter') {
                    const sourceName = String(a.sourceName || '').trim();
                    const filterName = String(a.filterName || '').trim();
                    if (!sourceName) return { ...base, ok: false, message: 'Source OBS belum dipilih.', ms: Date.now() - started };
                    if (!filterName) return { ...base, ok: false, message: 'Filter OBS belum dipilih.', ms: Date.now() - started };
                    let enabled = preset === 'showFilter';
                    if (preset === 'toggleFilter') {
                        const stRes = await automationObsRequest('GetSourceFilter', { sourceName, filterName });
                        if (!stRes.ok) {
                            return { ...base, ok: false, message: `Filter "${filterName}" tidak ditemukan di source "${sourceName}".`, ms: Date.now() - started };
                        }
                        enabled = !stRes.data?.filterEnabled;
                    }
                    const setRes = await automationObsRequest('SetSourceFilterEnabled', { sourceName, filterName, filterEnabled: enabled });
                    return {
                        ...base,
                        ok: setRes.ok,
                        message: setRes.ok
                            ? (enabled ? `Filter "${filterName}" diaktifkan` : `Filter "${filterName}" dinonaktifkan`)
                            : (setRes.error || 'Gagal mengubah status filter.'),
                        ms: Date.now() - started,
                    };
                }
                let requestType = 'SetCurrentProgramScene';
                let requestData: Record<string, unknown> = {};
                if (preset === 'scene' || preset === 'previewScene') {
                    const sceneName = String(a.sceneName || '').trim();
                    if (!sceneName) return { ...base, ok: false, message: 'Scene OBS belum dipilih.', ms: Date.now() - started };
                    requestType = preset === 'scene' ? 'SetCurrentProgramScene' : 'SetCurrentPreviewScene';
                    requestData = { sceneName };
                } else if (preset === 'toggleMute') {
                    const inputName = String(a.inputName || '').trim();
                    if (!inputName) return { ...base, ok: false, message: 'Nama input audio belum diisi.', ms: Date.now() - started };
                    requestType = 'ToggleInputMute';
                    requestData = { inputName };
                } else if (preset === 'startStream') {
                    requestType = 'StartStream';
                } else if (preset === 'stopStream') {
                    requestType = 'StopStream';
                } else if (preset === 'startRecord') {
                    requestType = 'StartRecord';
                } else if (preset === 'stopRecord') {
                    requestType = 'StopRecord';
                }
                const res = await automationObsRequest(requestType, requestData);
                return { ...base, ok: res.ok, message: res.ok ? (res.error || 'OK') : (res.error || 'OBS request gagal'), ms: Date.now() - started };
            }
            if (a.type === 'streamerbot') {
                const res = await automationSbDoAction(String(a.sbActionId || '').trim(), String(a.sbActionName || '').trim());
                return { ...base, ok: res.ok, message: res.ok ? 'Action dijalankan' : (res.error || 'Streamer.bot gagal'), ms: Date.now() - started };
            }
            if (a.type === 'http') {
                const res = await automationHttpRequest(a);
                return { ...base, ok: res.ok, message: res.message, ms: Date.now() - started };
            }
            return { ...base, ok: false, message: `Tipe action tidak dikenal: ${a.type}`, ms: Date.now() - started };
        } catch (e: any) {
            return { ...base, ok: false, message: e?.message || String(e), ms: Date.now() - started };
        }
    };

    async function runAutomationList(actions: AutomationAction[]): Promise<AutomationStep[]> {
        const results: AutomationStep[] = [];
        for (const a of actions) {
            const step = await runAutomationAction(a);
            results.push(step);
            if (!step.ok && !a.continueOnError) break;
        }
        return results;
    }

    function findFailedStep(steps: AutomationStep[]): AutomationStep | null {
        for (const s of steps) {
            if (s.ok) continue;
            if (s.children && s.children.length > 0) {
                const child = findFailedStep(s.children);
                if (child) return child;
            }
            return s;
        }
        return null;
    }

    const executeAutomationRun = async (payload: any) => {
        const runId = String(payload?.runId || '');
        const room = String(payload?.privateKey || getRelayRoom() || '');
        const actions: AutomationAction[] = Array.isArray(payload?.actions) ? payload.actions : [];
        let steps: AutomationStep[] = [];
        let ok = true;
        let error: string | undefined;
        try {
            steps = await runAutomationList(actions);
            const failed = findFailedStep(steps);
            ok = !failed;
            if (failed) error = failed.message || `${failed.label || failed.type} gagal`;
        } catch (e: any) {
            ok = false;
            error = e?.message || String(e);
        }
        pollSocketRef.current?.emit('automation-run-result', { privateKey: room, runId, ok, steps, error });
    };

    const queueAutomationRun = (payload: any) => {
        automationQueueRef.current = automationQueueRef.current
            .then(() => executeAutomationRun(payload))
            .catch(() => { });
    };

    useEffect(() => {
        const s = io(getSocketUrl(), {
            transports: ['websocket', 'polling'] as const,
            // Reconnect agresif: dock OBS harus cepat pulih setelah putus.
            reconnection: true,
            reconnectionAttempts: Infinity,
            reconnectionDelay: 800,
            reconnectionDelayMax: 5000,
            randomizationFactor: 0.5,
            timeout: 15000,
        });
        pollSocketRef.current = s;
        let lastConnectedAt = Date.now();
        const getRoom = () => privateKey || (typeof window !== 'undefined' ? (readStoredDockKey() || '') : '') || '';
        // Overlay baru minta durasi live sekali saat connect (bukan polling).
        s.on('stream-time-get', () => {
            const last = lastStreamTimeEmitRef.current;
            if (!last.at) return; // belum ada status dari OBS
            const elapsed = last.active ? Math.floor((Date.now() - last.at) / 1000) : 0;
            s.emit('stream-time', {
                privateKey: getRoom(),
                active: last.active,
                seconds: last.active ? last.seconds + elapsed : 0,
            });
        });
        s.on('connect', () => {
            lastConnectedAt = Date.now();
            setServerConnected(true);
            const room = getRoom();
            s.emit('join-room', room);
            // Flush event Streamer.bot yang sempat diantre saat backend/socket putus.
            try {
                const queued = sbBridgeQueueRef.current;
                sbBridgeQueueRef.current = [];
                for (const item of queued) s.emit(item.evt, item.payload);
            } catch { }
            // Kalau OBS sudah terkoneksi, daftarkan ulang sebagai host relay
            // setelah Socket.IO reconnect / server restart.
            if (obsSocketRef.current?.readyState === WebSocket.OPEN) {
                const relayRoom = getRelayRoom();
                obsRelayRoomRef.current = relayRoom;
                s.emit('obs-host-register', { privateKey: relayRoom });
            }
            // Daftar sebagai Automation Host (eksekutor action untuk /automation).
            registerAutomationHost(s);
            s.emit('poll-get', { privateKey: room });
            s.emit('task-get', { privateKey: room });
            s.emit('timer-get', { privateKey: room });
            s.emit('song-get', { privateKey: room });
            // Sinkron party code Valorant setelah reconnect / server restart.
            s.emit('valorant-party-set', {
                privateKey: room,
                partyCode: valorantPartyRef.current.partyCode,
                showPartyCode: valorantPartyRef.current.showPartyCode,
            });
            // Kabari plugin Stream Deck state Auto Pin saat dock (re)connect.
            s.emit('auto-pin-state', { privateKey: room, enabled: autoPinChatRef.current });
            // Kirim ulang aksi pin terakhir setelah reconnect: emit saat socket
            // mati tidak pernah sampai, jadi overlay harus disinkronkan lagi.
            const pendingPin = lastPinActionRef.current;
            if (pendingPin?.type === 'pin') s.emit('pin-chat', pendingPin.payload);
            else if (pendingPin?.type === 'unpin') s.emit('unpin-chat', pendingPin.payload);
        });
        s.on('disconnect', () => {
            setServerConnected(false);
            for (const [, pending] of obsRelayPendingRef.current) {
                clearTimeout(pending.timeout);
            }
            obsRelayPendingRef.current.clear();
        });
        s.on('connect_error', () => setServerConnected(false));

        // Controller meminta host mendaftar ulang (mis. setelah controller refresh
        // atau entri host di backend hilang). Cukup re-register tanpa reload.
        s.on('obs-host-probe', () => {
            if (obsSocketRef.current?.readyState !== WebSocket.OPEN) return;
            const relayRoom = getRelayRoom();
            obsRelayRoomRef.current = relayRoom;
            s.emit('obs-host-register', { privateKey: relayRoom });
        });

        // Automation: jalankan pohon action dari backend lalu kirim hasil tiap langkah.
        s.on('automation-run', (payload: any) => {
            queueAutomationRun(payload);
        });
        // Minta Dock ambil ulang daftar scene OBS / action Streamer.bot terbaru.
        s.on('automation-refresh', () => {
            refreshAutomationSources();
        });

        // Relay /obs-controller → OBS WebSocket di dock ini.
        s.on('obs-command', (payload: {
            requesterId?: string;
            requestId?: string;
            requestType?: string;
            requestData?: Record<string, unknown>;
        }) => {
            const requesterId = String(payload?.requesterId || '');
            const requestId = String(payload?.requestId || '');
            const requestType = String(payload?.requestType || '');
            if (!requesterId || !requestId || !requestType) return;

            const obsSocket = obsSocketRef.current;
            if (!obsSocket || obsSocket.readyState !== WebSocket.OPEN) {
                s.emit('obs-response', {
                    requesterId,
                    requestId,
                    error: 'OBS tidak terhubung di dock host.',
                });
                return;
            }

            const relayId = `relay_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
            const timeout = setTimeout(() => {
                obsRelayPendingRef.current.delete(relayId);
                s.emit('obs-response', {
                    requesterId,
                    requestId,
                    error: 'Request OBS timeout di dock host.',
                });
            }, 8000);

            obsRelayPendingRef.current.set(relayId, { requesterId, requestId, timeout });

            try {
                obsSocket.send(JSON.stringify({
                    op: 6,
                    d: {
                        requestType,
                        requestData: payload?.requestData,
                        requestId: relayId,
                    },
                }));
            } catch (error) {
                clearTimeout(timeout);
                obsRelayPendingRef.current.delete(relayId);
                s.emit('obs-response', {
                    requesterId,
                    requestId,
                    error: error instanceof Error ? error.message : String(error),
                });
            }
        });

        // Kontrol chat dari Stream Deck plugin (relay backend, room privateKey).
        s.on('auto-pin-get', (p: any) => {
            s.emit('auto-pin-state', { privateKey: getRoom(), enabled: autoPinChatRef.current, requestId: p?.requestId });
        });
        s.on('auto-pin-toggle', () => {
            const next = !autoPinChatRef.current;
            autoPinChatRef.current = next;
            setAutoPinChat(next);
        });
        s.on('chat-next', (p: any) => {
            const result = pinNextChatRef.current();
            s.emit('chat-next-result', {
                privateKey: getRoom(),
                requestId: p?.requestId,
                ok: result.ok,
                chat: result.user ? { nickname: result.user } : undefined,
            });
        });
        // Sinkronkan pin dari server (echo pin sendiri, pin dari dock lain, atau
        // pin terakhir yang dipulihkan setelah refresh/reconnect).
        s.on('pinned-chat', (data: any) => {
            const chat = data?.chat || data;
            const text = String(chat?.comment || chat?.text || chat?.message || '');
            if (!text) return;
            const user = String(chat?.nickname || chat?.user || chat?.uniqueId || 'Pinned');
            const cur = pinnedChatRef.current;
            if (cur && cur.user === user && cur.text === text) return;
            if (pinnedExitTimer.current) clearTimeout(pinnedExitTimer.current);
            localUnpinRef.current = false;
            setPinnedExiting(false);
            setPinnedChat({
                user,
                text,
                platform: String(chat?.platform || 'tiktok'),
                avatar: chat?.profilePictureUrl || chat?.avatar,
            });
        });
        s.on('unpin-chat', () => {
            if (localUnpinRef.current) return;
            if (!pinnedChatRef.current) return;
            if (pinnedExitTimer.current) clearTimeout(pinnedExitTimer.current);
            setPinnedExiting(false);
            setPinnedChat(null);
        });
        s.on('poll-update', (p: any) => {
            setActivePoll(p);
            if (typeof p.visible === 'boolean') setShowPoll(p.visible);
            try {
                const prev = prevPollRef.current;
                const pollId = String(p?.id || '');
                const started = !p?.ended && (!prev || prev.id !== pollId || !!prev.ended);
                const ended = !!p?.ended && !!prev && prev.id === pollId && !prev.ended;
                if (started && pollId) fireWidgetSb('poll_started', {
                    pollId,
                    question: p?.question || '',
                    options: Array.isArray(p?.options) ? p.options.join(',') : '',
                    optionsCount: Array.isArray(p?.options) ? p.options.length : 0,
                    duration: p?.duration || 0,
                    total: p?.total || 0,
                    platforms: '',
                });
                if (ended) {
                    const votes: number[] = Array.isArray(p?.votes) ? p.votes : [];
                    const opts: string[] = Array.isArray(p?.options) ? p.options : [];
                    let winner = '';
                    let winnerVotes = 0;
                    if (votes.length && opts.length) {
                        let bi = 0;
                        for (let i = 1; i < votes.length; i++) if ((votes[i] || 0) > (votes[bi] || 0)) bi = i;
                        winner = opts[bi] || '';
                        winnerVotes = votes[bi] || 0;
                    }
                    const vp: Record<string, string> = (p?.voterPlatform && typeof p.voterPlatform === 'object') ? p.voterPlatform : {};
                    const pfCounts: Record<string, number> = {};
                    for (const pf of Object.values(vp)) {
                        const k = String(pf || '').toLowerCase() || 'unknown';
                        pfCounts[k] = (pfCounts[k] || 0) + 1;
                    }
                    const platforms = Object.keys(pfCounts).join(',');
                    const platformVotes = Object.entries(pfCounts).map(([k, v]) => `${k}: ${v}`).join(', ');
                    fireWidgetSb('poll_ended', {
                        pollId,
                        question: p?.question || '',
                        options: opts.join(','),
                        optionsCount: opts.length,
                        votes: votes.join(','),
                        results: opts.map((o, i) => `${o}: ${votes[i] || 0}`).join(', '),
                        total: p?.total || 0,
                        winner,
                        winnerVotes,
                        duration: p?.duration || 0,
                        platforms,
                        platformVotes,
                    });
                }
                prevPollRef.current = { id: pollId || undefined, ended: !!p?.ended };
            } catch { }
        });
        s.on('poll-clear', () => {
            setActivePoll(null);
            prevPollRef.current = null;
        });
        s.on('task-update', (t: any) => {
            setActiveTasks(t);
            try {
                const items: any[] = Array.isArray(t?.items) ? t.items : [];
                const len = items.length;
                const done = items.filter((x: any) => !!x?.completed).length;
                const snapshot = items.map((x: any) => ({
                    id: String(x?.id ?? ''),
                    text: String(x?.text ?? ''),
                    user: String(x?.user ?? ''),
                    completed: !!x?.completed,
                }));
                // Response task-get = snapshot awal, bukan task baru.
                if (t?.initial) {
                    prevTasksRef.current = { len, done, items: snapshot };
                    return;
                }
                const prev = prevTasksRef.current;
                if (prev && len > prev.len) {
                    const added = items[items.length - 1];
                    fireWidgetSb('task_added', {
                        taskId: String(added?.id || ''),
                        text: String(added?.text || ''),
                        user: String(added?.user || ''),
                        total: len,
                    });
                }
                if (prev && done > prev.done) {
                    const prevDoneIds = new Set((prev.items || []).filter((x) => x.completed).map((x) => x.id));
                    const newly = items.find((x: any) => !!x?.completed && !prevDoneIds.has(String(x?.id ?? '')))
                        || items.find((x: any) => !!x?.completed);
                    fireWidgetSb('task_done', {
                        taskId: String((newly as any)?.id || ''),
                        text: String((newly as any)?.text || ''),
                        user: String((newly as any)?.user || ''),
                        total: len,
                        doneCount: done,
                    });
                }
                if (prev && len < prev.len) {
                    const currentIds = new Set(items.map((x: any) => String(x?.id ?? '')));
                    const removed = (prev.items || []).filter((x) => !currentIds.has(String(x.id)));
                    if (removed.length === 0) {
                        fireWidgetSb('task_removed', { taskId: '', text: '', user: '', total: len });
                    } else {
                        for (const r of removed) {
                            fireWidgetSb('task_removed', {
                                taskId: String(r.id || ''),
                                text: String(r.text || ''),
                                user: String(r.user || ''),
                                total: len,
                            });
                        }
                    }
                }
                prevTasksRef.current = { len, done, items: snapshot };
            } catch { }
        });
        s.on('task-clear', () => {
            try {
                const prev = prevTasksRef.current;
                fireWidgetSb('task_cleared', { count: prev?.len || 0 });
            } catch { }
            setActiveTasks(null);
            prevTasksRef.current = { len: 0, done: 0, items: [] };
        });
        s.on('timer-update', (t: any) => {
            try {
                const prev = prevTimerRef.current;
                const running = !!t?.isRunning;
                const secs = typeof t?.totalSeconds === 'number' ? t.totalSeconds : null;
                const mode = String(t?.mode || '');
                const session = typeof t?.currentSession === 'number' ? t.currentSession : 1;
                const totalSessions = typeof t?.totalSessions === 'number' ? t.totalSessions : 1;
                const timerInfo = { mode, session, totalSessions };
                // Response timer-get = snapshot awal, bukan perubahan state.
                if (t?.initial) {
                    prevTimerRef.current = { isRunning: running, totalSeconds: secs ?? undefined };
                    setActiveTimer(t);
                    return;
                }
                if (prev && !prev.isRunning && running) fireWidgetSb('timer_started', { totalSeconds: secs ?? 0, ...timerInfo });
                if (prev && prev.isRunning && secs === 0) {
                    fireWidgetSb('timer_finished', { totalSeconds: 0, ...timerInfo });
                } else {
                    // Backend menyertakan addedSeconds (delta, negatif bila subtract).
                    // Jumlahnya ikut dikirim: addedSeconds / reducedSeconds + totalSeconds.
                    const delta = typeof t?.addedSeconds === 'number' ? t.addedSeconds : null;
                    if (delta !== null && delta > 0) {
                        fireWidgetSb('timer_extended', { addedSeconds: delta, totalSeconds: secs ?? 0, ...timerInfo });
                    } else if (delta !== null && delta < 0) {
                        fireWidgetSb('timer_reduced', { reducedSeconds: -delta, totalSeconds: secs ?? 0, ...timerInfo });
                    } else if (prev && secs !== null && prev.totalSeconds !== null && prev.totalSeconds !== undefined) {
                        // Fallback: deteksi lompatan tanpa delta (mis. timer-set manual).
                        const jump = secs - (prev.totalSeconds as number);
                        if (jump >= 60) fireWidgetSb('timer_extended', { addedSeconds: jump, totalSeconds: secs, ...timerInfo });
                        else if (jump <= -60) fireWidgetSb('timer_reduced', { reducedSeconds: -jump, totalSeconds: secs, ...timerInfo });
                    }
                }
                prevTimerRef.current = { isRunning: running, totalSeconds: secs ?? undefined };
            } catch { }
            setActiveTimer(t);
        });
        s.on('song-update', (st: any) => {
            try {
                const len = Array.isArray(st?.queue) ? st.queue.length : 0;
                const idx = typeof st?.currentIndex === 'number' ? st.currentIndex : 0;
                const current = len > 0 ? st.queue[Math.min(idx, len - 1)] : null;
                const currentId = current?.id ?? null;
                const endedSeq = typeof st?.endedSeq === 'number' ? st.endedSeq : 0;
                // Response song-get = snapshot awal, bukan request/lagu baru.
                if (st?.initial) {
                    prevSongRef.current = { len, index: idx, currentId, endedSeq };
                    return;
                }
                const prev = prevSongRef.current;
                const prevCurrentId = prev?.currentId ?? null;
                const songInfo = (s: any) => ({
                    songId: String(s?.id || ''),
                    title: String(s?.title || ''),
                    url: String(s?.url || ''),
                    videoId: String(s?.videoId || ''),
                    kind: String(s?.kind || ''),
                    requestedBy: String(s?.requestedBy || ''),
                    platform: String(s?.platform || ''),
                    queueLength: len,
                });
                if (prev && len > prev.len) {
                    const last = st.queue[st.queue.length - 1];
                    fireWidgetSb('song_requested', songInfo(last));
                }
                // Lagu habis natural (player ENDED, bukan skip manual) -> event
                // khusus. endedSeq hanya naik saat display melaporkan ENDED.
                if (prev && endedSeq > prev.endedSeq && st?.lastEnded) {
                    fireWidgetSb('song_ended', {
                        ...songInfo(st.lastEnded),
                        queueLength: len,
                        nextTitle: String(current?.title || ''),
                    });
                }
                if (prev && currentId && currentId !== prevCurrentId && prev.len > 0) {
                    fireWidgetSb('song_next', songInfo(current));
                }
                prevSongRef.current = { len, index: idx, currentId, endedSeq };
            } catch { }
        });
        // Chat yang di-bridge lewat backend (Streamer.bot dari dock/tab lain, atau
        // relay TikTok) diterima juga di socket utama ini. Sebelumnya dock hanya
        // mendengarkan `tiktok-chat` di tkSocket (socket TikTok) sehingga saat
        // live YouTube saja (tanpa koneksi TikTok) chat YouTube tidak pernah
        // tampil di dock walau sudah masuk ke backend. Dedup handleIncomingMessage
        // mencegah tampil ganda saat tkSocket juga aktif.
        s.on('tiktok-chat', (data: any) => {
            try {
                const comment = String(data?.comment ?? data?.message ?? '');
                if (!comment) return;
                const rawPlatform = String(data?.platform || '').toLowerCase();
                const pf = (rawPlatform === 'twitch' || rawPlatform === 'youtube' || rawPlatform === 'kick' || rawPlatform === 'tiktok'
                    ? rawPlatform
                    : (data?.fromStreamerBot ? 'twitch' : 'tiktok')) as ChatMessage["platform"];
                const nick = String(data?.nickname || data?.uniqueId || 'User');
                const emotes = Array.isArray(data?.emotes)
                    ? (data.emotes as any[])
                        .map((e) => ({ name: String(e?.name ?? e?.Name ?? ''), imageUrl: String(e?.imageUrl ?? e?.ImageUrl ?? '') }))
                        .filter((e) => e.name && e.imageUrl)
                    : [];
                const badges = Array.isArray(data?.badges) ? (data.badges as any[]).map((b) => String(b)) as ChatBadge[] : undefined;
                const color = typeof data?.color === 'string' && data.color ? data.color : undefined;
                handleIncomingMessage(nick, comment, pf, data?.profilePictureUrl || data?.avatar || undefined, emotes, { badges, color });
            } catch { }
        });
        // Donasi webhook -> tampil di dock (gift & chat & log), siap untuk timer/song/goal
        s.on('donation', (d: any) => {
            try {
                const amount = Number(d?.amount) || 0;
                const donor = String(d?.donorName || d?.nickname || 'Donatur');
                const platform = String(d?.platform || 'donation');
                const msg = String(d?.message || '');
                const currency = String(d?.currency || 'IDR');
                const formatted = String(d?.amountFormatted || `${currency === 'IDR' ? 'Rp' : currency} ${amount.toLocaleString('id-ID')}`);
                const txId = String(d?.transactionId ?? d?.id ?? '');
                // Trigger Streamer.bot dijalankan lebih dulu dan terpisah dari log
                // UI, supaya kegagalan tampilan dock tidak pernah membatalkan aksi SB.
                try {
                    fireDonationSb('donation', { type: 'donation', donorName: donor, amount, amountFormatted: formatted, currency, message: msg, platform, transactionId: txId });
                } catch { }
                addGiftLog(donor, msg || '', platform, { amount: formatted, giftName: `Donasi ${platform} ${formatted}`, avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(donor)}` });
                // Repeat webhook hanya untuk view/alert; statistik sesi tetap 1x.
                if (d?.repeat !== true) bumpSessionStat('gifts', 1);
                addSystemLog(`💰 [DONASI ${platform.toUpperCase()}] ${donor}: ${formatted} ${msg}`, 'success');
                // PREPARED HOOKS (aktifkan nanti sesuai config donasi):
                // - Timer: handleTimerAdd(Math.floor(amount/10000)*60)
                // - Song priority: jika d.mediaShareUrl -> addSong dengan prioritas
                // - Goal: bump goal current + amount / target
                // Event 'donation' juga broadcast sebagai 'tiktok-gift' dari backend untuk widget gift/alert
            } catch { }
        });
        // also join when privateKey changes
        const t = setInterval(() => { if (s.connected) { const room = getRoom(); s.emit('poll-get', { privateKey: room }); s.emit('task-get', { privateKey: room }); s.emit('timer-get', { privateKey: room }); } }, 3000);

        // Watchdog koneksi: di OBS/CEF socket kadang "nyangkut" (connected=true
        // tapi paket tidak sampai) dan tidak pernah reconnect sendiri. Akibatnya
        // klik Pin/Chat diam-diam tidak terkirim sampai halaman di-refresh.
        let pingTimeout: ReturnType<typeof setTimeout> | null = null;
        let pingAcks = 0;
        let pingMisses = 0;
        const reconnectNow = () => {
            try { s.disconnect(); s.connect(); } catch { }
        };
        const watchdog = setInterval(() => {
            if (pollSocketRef.current !== s || s.connected) return;
            if (Date.now() - lastConnectedAt < 8000) return;
            reconnectNow();
        }, 5000);
        // Heartbeat aplikasi (bukan ping engine.io) untuk mendeteksi zombie.
        const heartbeat = setInterval(() => {
            if (pollSocketRef.current !== s || !s.connected) return;
            if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
            if (pingTimeout) clearTimeout(pingTimeout);
            pingTimeout = setTimeout(() => {
                pingTimeout = null;
                if (!s.connected) return;
                pingMisses += 1;
                // Kalau backend lama belum punya handler app-ping, jangan
                // memaksa reconnect terus-menerus.
                if (pingAcks === 0 && pingMisses >= 3) { clearInterval(heartbeat); return; }
                reconnectNow();
            }, 8000);
            s.emit('app-ping', null, () => {
                pingAcks += 1;
                pingMisses = 0;
                if (pingTimeout) { clearTimeout(pingTimeout); pingTimeout = null; }
            });
        }, 12000);
        const tryResume = () => {
            if (pollSocketRef.current !== s || s.connected) return;
            lastConnectedAt = 0;
            try { s.connect(); } catch { }
        };
        const onVisibility = () => { if (document.visibilityState === 'visible') tryResume(); };
        // Heartbeat host relay: pastikan backend selalu punya entri host terbaru
        // walau sempat hilang karena reconnect / refresh halaman controller.
        const hostHeartbeat = setInterval(() => {
            if (pollSocketRef.current !== s || !s.connected) return;
            if (obsSocketRef.current?.readyState !== WebSocket.OPEN) return;
            s.emit('obs-host-heartbeat', { privateKey: getRelayRoom() });
        }, 10000);
        window.addEventListener('online', tryResume);
        window.addEventListener('focus', tryResume);
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            clearInterval(t);
            clearInterval(watchdog);
            clearInterval(heartbeat);
            clearInterval(hostHeartbeat);
            if (automationHeartbeatRef.current) {
                clearInterval(automationHeartbeatRef.current);
                automationHeartbeatRef.current = null;
            }
            if (pingTimeout) clearTimeout(pingTimeout);
            window.removeEventListener('online', tryResume);
            window.removeEventListener('focus', tryResume);
            document.removeEventListener('visibilitychange', onVisibility);
            s.disconnect();
            pollSocketRef.current = null;
        };
    }, []);
    useEffect(() => {
        privateKeyRef.current = privateKey;
        if (pollSocketRef.current?.connected) {
            const room = privateKey || (typeof window !== 'undefined' ? (readStoredDockKey() || '') : '') || '';
            pollSocketRef.current.emit('join-room', room);
            // Daftarkan ulang host OBS ke room yang benar saat private key berubah
            // (mis. selesai verifikasi setelah OBS sudah terlanjur connect).
            if (obsSocketRef.current?.readyState === WebSocket.OPEN) {
                const relayRoom = getRelayRoom();
                const prevRoom = obsRelayRoomRef.current;
                if (prevRoom && prevRoom !== relayRoom) {
                    pollSocketRef.current.emit('obs-host-unregister', { privateKey: prevRoom });
                }
                obsRelayRoomRef.current = relayRoom;
                pollSocketRef.current.emit('obs-host-register', { privateKey: relayRoom });
            }
            registerAutomationHost(pollSocketRef.current);
            pollSocketRef.current.emit('poll-get', { privateKey: room });
            pollSocketRef.current.emit('task-get', { privateKey: room });
            pollSocketRef.current.emit('timer-get', { privateKey: room });
            pollSocketRef.current.emit('valorant-party-set', {
                privateKey: room,
                partyCode: valorantPartyRef.current.partyCode,
                showPartyCode: valorantPartyRef.current.showPartyCode,
            });
        }
    }, [privateKey]);

    useEffect(() => {
        const room = privateKey || readStoredDockKey() || '';
        setGameStatus(null);
        setActiveWidgets([]);
        const socket = io(getSocketUrl(), { transports: ['websocket', 'polling'] as const });
        gameSocketRef.current = socket;
        socket.on('connect', () => {
            socket.emit('join-room', room);
            socket.emit('game-get', { privateKey: room, gameId: TRIVIA_GAME_ID });
            socket.emit('widget-presence-get', { privateKey: room });
        });
        socket.on('game-status', (data: GameStatus) => {
            if ((data?.gameId || TRIVIA_GAME_ID) === TRIVIA_GAME_ID) setGameStatus(data || null);
        });
        socket.on('widget-presence', (data: { widgets?: Array<{ widgetId: string; count: number }> }) => {
            setActiveWidgets(Array.isArray(data?.widgets) ? data.widgets : []);
        });
        const presenceRefresh = window.setInterval(() => {
            if (socket.connected) socket.emit('widget-presence-get', { privateKey: room });
        }, 3000);
        return () => {
            window.clearInterval(presenceRefresh);
            socket.disconnect();
            if (gameSocketRef.current === socket) gameSocketRef.current = null;
        };
    }, [privateKey]);

    const headerControlClass = "dock-control-btn flex items-center justify-center gap-2";
    const connectButtonClass = "system-connect-btn flex items-center justify-center rounded-lg text-white shadow-[0_0_10px_rgba(59,130,246,0.2)]";
    const systemUniformBtn = "w-full h-9 bg-white text-black hover:bg-zinc-100 border border-white rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed";

    const toggleSimulation = () => {
        if (status.obsStatus === "SIMULATED") {
            setStatus({
                ...status,
                obsStatus: "CONNECTED",
                sbotStatus: "CONNECTED",
            });
        } else {
            setStatus({
                ...status,
                obsStatus: "SIMULATED",
                sbotStatus: "SIMULATED",
            });
        }
    }

    const reloadPage = () => {
        window.location.reload();
    }

    const handleUpdateTitle = () => {
        const title = titleValue.trim();
        const game = gameValue.trim();

        if (!title) {
            gooeyToast.error("Judul stream tidak boleh kosong!");
            return;
        }

        if (!sbSocketRef.current || sbSocketRef.current.readyState !== WebSocket.OPEN) {
            gooeyToast.error("Streamer.bot tidak terhubung!");
            return;
        }

        const payload = {
            request: "DoAction",
            action: { name: "UPDATE TITLE" },
            args: {
                streamTitle: title,
                streamGame: game,
            },
            id: `UpdateTitle_${Date.now()}`,
        };

        sbSocketRef.current.send(JSON.stringify(payload));
        updateTitle(title, game);

        setTitleValue("");
        setGameValue("");
        setLayout({ ...layout, updateTitle: false });
    }

    const handleCreatePoll = () => {
        const data = pollingRef.current?.getData();
        const question = data?.question.trim() ?? "";
        const options = data?.options.filter(o => o.trim() !== "") ?? [];
        const duration = pollDuration;

        if (!question || options.length === 0) {
            gooeyToast.error("Pertanyaan dan opsi harus diisi!");
            return;
        }

        if (duration < 15) {
            gooeyToast.error("Durasi minimal 15 detik!");
            return;
        }

        // Streamer.bot opsional: kalau tidak konek, aksi SB dilewati saja,
        // poll lokal + widget tetap jalan (bisa buat poll tanpa Streamer.bot).
        if (sbSocketRef.current && sbSocketRef.current.readyState === WebSocket.OPEN) {
            const payload = {
                request: "DoAction",
                action: { name: "CREATE POLL" },
                args: {
                    pollQuestion: question,
                    pollOptions: options.join(","),
                    pollDuration: duration,
                },
                id: `CreatePoll_${Date.now()}`,
            };

            sbSocketRef.current.send(JSON.stringify(payload));
        } else {
            gooeyToast.warning("Streamer.bot tidak terhubung - aksi SB dilewati, poll tetap dibuat.");
        }
        createPoll(question, options, duration);
        // also emit to poll widget (real OBS data)
        const room = privateKey || (typeof window !== 'undefined' ? (readStoredDockKey() || '') : '') || '';
        if (pollSocketRef.current?.connected) {
            pollSocketRef.current.emit('poll-create', { privateKey: room, question, options, duration, theme: 'bar', visible: showPoll });
        } else {
            const tmp = io(getSocketUrl(), { transports: ['websocket', 'polling'] as const });
            tmp.on('connect', () => {
                tmp.emit('poll-create', { privateKey: room, question, options, duration, theme: 'bar', visible: showPoll });
                setTimeout(() => tmp.disconnect(), 1500);
            });
        }

        pollingRef.current?.reset();
        setPollDuration(60);
        setLayout({ ...layout, createPoll: false });
    }
    const handlePausePoll = () => {
        const room = activePoll?.room || privateKey || (typeof window !== 'undefined' ? (readStoredDockKey() || '') : '') || '';
        if (!pollSocketRef.current) return;
        if (activePoll?.paused) pollSocketRef.current.emit('poll-resume', { privateKey: room });
        else pollSocketRef.current.emit('poll-pause', { privateKey: room });
    };
    const handleStopPoll = () => {
        const room = activePoll?.room || privateKey || (typeof window !== 'undefined' ? (readStoredDockKey() || '') : '') || '';
        showConfirm({ title: "Stop polling?", description: "Hasil akhir akan tetap tampil di OBS sampai poll baru.", onConfirm: () => { pollSocketRef.current?.emit('poll-end', { privateKey: room }); } });
        return;
    };
    const handleClearPoll = () => {
        const room = activePoll?.room || privateKey || (typeof window !== 'undefined' ? (readStoredDockKey() || '') : '') || '';
        pollSocketRef.current?.emit('poll-clear', { privateKey: room });
        setActivePoll(null);
    };
    const handleToggleShowPoll = () => {
        const next = !showPoll;
        setShowPoll(next);
        const room = activePoll?.room || privateKey || (typeof window !== 'undefined' ? (readStoredDockKey() || '') : '') || '';
        pollSocketRef.current?.emit('poll-visibility', { privateKey: room, visible: next });
    };

    const closeUpdateTitle = () => {
        setTitleValue("");
        setGameValue("");
        setLayout({ ...layout, updateTitle: false });
    }

    const closeCreatePoll = () => {
        pollingRef.current?.reset();
        setPollDuration(60);
        setLayout({ ...layout, createPoll: false });
    }
    const closeCreateTask = () => {
        setNewTaskText("");
        setLayout({ ...layout, createTask: false });
    }
    const handleAddTask = () => {
        const text = newTaskText.trim();
        if (!text) { gooeyToast.error('Teks task tidak boleh kosong!'); return; }
        const room = privateKey || (typeof window !== 'undefined' ? (readStoredDockKey() || '') : '') || '';
        pollSocketRef.current?.emit('task-add', { privateKey: room, text });
        setNewTaskText("");
    }
    const handleToggleTask = (id: string) => {
        const room = activeTasks?.room || privateKey || (typeof window !== 'undefined' ? (readStoredDockKey() || '') : '') || '';
        pollSocketRef.current?.emit('task-toggle', { privateKey: room, id });
    }
    const handleRemoveTask = (id: string) => {
        const room = activeTasks?.room || privateKey || (typeof window !== 'undefined' ? (readStoredDockKey() || '') : '') || '';
        pollSocketRef.current?.emit('task-remove', { privateKey: room, id });
    }
    const handleMoveTask = (from: number, to: number) => {
        const items = (activeTasks as { items?: unknown[] })?.items || [];
        if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return;
        const room = activeTasks?.room || privateKey || (typeof window !== 'undefined' ? (readStoredDockKey() || '') : '') || '';
        pollSocketRef.current?.emit('task-move', { privateKey: room, from, to });
    }
    const handleClearTasks = () => {
        showConfirm({
            title: "Hapus semua tasks?", description: "Semua task akan dihapus permanen.", variant: "danger", onConfirm: () => {
                const room = activeTasks?.room || privateKey || (typeof window !== 'undefined' ? (readStoredDockKey() || '') : '') || '';
                pollSocketRef.current?.emit('task-clear', { privateKey: room });
                setActiveTasks(null);
            }
        });
        return;
    }
    const getTimerRoom = () => privateKey || (typeof window !== 'undefined' ? (readStoredDockKey() || '') : '') || '';
    // Sinkron Auto Pin ke Stream Deck plugin via relay backend (room privateKey).
    useEffect(() => {
        const s = pollSocketRef.current;
        if (!s?.connected) return;
        s.emit("auto-pin-state", { privateKey: getTimerRoom(), enabled: autoPinChat });
    }, [autoPinChat]);
    // Bridge Streamer.bot -> backend -> widget. Pakai pollSocket (selalu konek),
    // fallback ke tkSocket (hanya ada kalau TikTok pernah di-connect).
    // Sebelumnya semua emit sb-* pakai tkSocket saja -> chat/gift/follow/viewer
    // dari Twitch/YouTube tidak sampai ke widget kalau TikTok tidak konek.
    const emitSbBridge = (evt: "sb-chat" | "sb-event" | "sb-viewers", payload: Record<string, unknown>) => {
        // Kirim sekali saja (prioritaskan pollSocket) agar tidak dobel di widget/dock.
        // Sebelumnya dikirim via KEDUA socket → backend broadcast 2x → 1 chat tampil 2x.
        try {
            if (pollSocketRef.current?.connected) { pollSocketRef.current.emit(evt, payload); return true; }
        } catch { }
        try {
            if (tkSocketRef.current?.connected) { tkSocketRef.current.emit(evt, payload); return true; }
        } catch { }
        // Tidak ada socket siap (mis. backend restart sesaat): antre agar tidak hilang.
        try {
            const q = sbBridgeQueueRef.current;
            q.push({ evt, payload });
            if (q.length > 100) q.splice(0, q.length - 100);
        } catch { }
        return false;
    };
    const handleTimerControl = (action: string, extra: Record<string, unknown> = {}) => {
        const room = getTimerRoom();
        pollSocketRef.current?.emit('timer-control', { privateKey: room, action, ...extra });
    };
    const handleTimerAdd = (sec: number = 300) => handleTimerControl('add', { seconds: sec });
    const handleTimerSub = (sec: number = 300) => handleTimerControl('sub', { seconds: sec });
    const handleTimerSetCustom = () => {
        const d = Math.max(0, Math.min(365, parseInt(timerCustomDays) || 0));
        const h = Math.max(0, Math.min(23, parseInt(timerCustomHours) || 0));
        const m = Math.max(0, Math.min(59, parseInt(timerCustomMin) || 0));
        const s = Math.max(0, Math.min(59, parseInt(timerCustomSec) || 0));
        const total = d * 86400 + h * 3600 + m * 60 + s;
        if (total === 0) { if (typeof window !== 'undefined') gooeyToast.error('Durasi harus > 0'); return; }
        handleTimerControl('set', { totalSeconds: total });
    };

    const toDatetimeLocalString = (date: Date = new Date()): string => {
        const pad = (n: number) => String(n).padStart(2, '0');
        const y = date.getFullYear();
        const m = pad(date.getMonth() + 1);
        const d = pad(date.getDate());
        const h = pad(date.getHours());
        const min = pad(date.getMinutes());
        return `${y}-${m}-${d}T${h}:${min}`;
    };

    const getTimerDateDiffSec = (fromStr: string, toStr: string): number => {
        if (!toStr) return 0;
        const fromTime = fromStr ? new Date(fromStr).getTime() : Date.now();
        const toTime = new Date(toStr).getTime();
        if (isNaN(fromTime) || isNaN(toTime)) return 0;
        const diff = Math.floor((toTime - fromTime) / 1000);
        return Math.max(0, diff);
    };

    const handleTimerSetFromDates = () => {
        const fromVal = timerFromDate.trim();
        const toVal = timerToDate.trim();
        if (!toVal) {
            gooeyToast.error("Silakan tentukan To Date (tanggal tujuan)!");
            return;
        }
        const fromMs = fromVal ? new Date(fromVal).getTime() : Date.now();
        const toMs = new Date(toVal).getTime();
        if (isNaN(fromMs) || isNaN(toMs)) {
            gooeyToast.error("Format tanggal tidak valid!");
            return;
        }
        const diffSec = Math.floor((toMs - fromMs) / 1000);
        if (diffSec <= 0) {
            gooeyToast.error("To Date harus lebih besar dari From Date!");
            return;
        }
        const d = Math.floor(diffSec / 86400);
        const h = Math.floor((diffSec % 86400) / 3600);
        const m = Math.floor((diffSec % 3600) / 60);
        const s = diffSec % 60;
        setTimerCustomDays(String(d));
        setTimerCustomHours(String(h));
        setTimerCustomMin(String(m));
        setTimerCustomSec(String(s));
        handleTimerControl('set', { totalSeconds: diffSec });
        gooeyToast.success(`Timer diset ke ${d > 0 ? `${d}h ` : ''}${h > 0 ? `${h}j ` : ''}${m}m ${s}d (${diffSec.toLocaleString('id-ID')} detik)`);
    };

    const toggleStream = () => {
        showConfirm({
            title: "Toggle Streaming?", description: "Apakah Anda yakin ingin memulai/menghentikan Streaming?", onConfirm: () => {
                if (obsSocketRef.current && obsSocketRef.current.readyState === WebSocket.OPEN) {
                    obsSocketRef.current.send(JSON.stringify({
                        op: 6,
                        d: {
                            requestType: "ToggleStream",
                            requestId: "toggle_stream",
                        },
                    }));
                    return;
                }
                gooeyToast.error("OBS tidak terhubung!");
            }
        });
        return;
    }

    const toggleRecord = () => {
        showConfirm({
            title: "Toggle Recording?", description: "Apakah Anda yakin ingin memulai/menghentikan Recording?", onConfirm: () => {
                if (obsSocketRef.current && obsSocketRef.current.readyState === WebSocket.OPEN) {
                    obsSocketRef.current.send(JSON.stringify({
                        op: 6,
                        d: {
                            requestType: "ToggleRecord",
                            requestId: "toggle_record",
                        },
                    }));
                    return;
                }
                gooeyToast.error("OBS tidak terhubung!");
            }
        });
        return;
    }

    const toggleStudioMode = () => {
        if (!obsSocketRef.current || obsSocketRef.current.readyState !== WebSocket.OPEN) {
            gooeyToast.error("OBS tidak terhubung!");
            return;
        }

        const nextStudioMode = !status.obsStudioMode;
        obsSocketRef.current.send(JSON.stringify({
            op: 6,
            d: {
                requestType: "SetStudioModeEnabled",
                requestData: { studioModeEnabled: nextStudioMode },
                requestId: "toggle_studio",
            },
        }));
        setStatus(prev => ({ ...prev, obsStudioMode: nextStudioMode }));
    }

    const triggerTransition = () => {
        if (!obsSocketRef.current || obsSocketRef.current.readyState !== WebSocket.OPEN) {
            gooeyToast.error("OBS tidak terhubung!");
            return;
        }

        if (!status.obsStudioMode) return;

        obsSocketRef.current.send(JSON.stringify({
            op: 6,
            d: {
                requestType: "TriggerStudioModeTransition",
                requestId: "trigger_transition",
            },
        }));
    }

    const toggleVirtualCam = () => {
        if (!obsSocketRef.current || obsSocketRef.current.readyState !== WebSocket.OPEN) {
            gooeyToast.error("OBS tidak terhubung!");
            return;
        }
        obsSocketRef.current.send(JSON.stringify({
            op: 6,
            d: {
                requestType: "ToggleVirtualCam",
                requestId: "toggle_virtual_cam",
            },
        }));
    };

    const toggleReplayBuffer = () => {
        if (!obsSocketRef.current || obsSocketRef.current.readyState !== WebSocket.OPEN) {
            gooeyToast.error("OBS tidak terhubung!");
            return;
        }
        obsSocketRef.current.send(JSON.stringify({
            op: 6,
            d: {
                requestType: "ToggleReplayBuffer",
                requestId: "toggle_replay_buffer",
            },
        }));
    };

    const parseEmotes = (text: string, emotes?: Array<{ name: string; imageUrl: string }>) => {
        if (!emotes || emotes.length === 0) return text;

        const sorted = [...emotes].sort((a, b) => b.name.length - a.name.length);
        const pattern = new RegExp(sorted.map(item => item.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");

        const result: Array<string | { type: "img"; src: string; alt: string }> = [];
        let lastIndex = 0;

        for (const match of text.matchAll(pattern)) {
            const start = match.index ?? 0;
            if (start > lastIndex) {
                result.push(text.slice(lastIndex, start));
            }

            const name = match[0];
            const emote = sorted.find(item => item.name === name);
            if (emote) {
                result.push({ type: "img", src: emote.imageUrl, alt: name });
            } else {
                result.push(name);
            }

            lastIndex = start + name.length;
        }

        if (lastIndex < text.length) {
            result.push(text.slice(lastIndex));
        }

        return result;
    };

    const handleIncomingMessage = (user: string, text: string, platform: ChatMessage["platform"], avatar?: string, emotes?: Array<{ name: string; imageUrl: string }>, opts?: { badges?: ChatBadge[]; color?: string }) => {
        // Abaikan duplikat: pesan sama (user+text+platform) dalam window dedup hanya tampil 1x.
        // Menangani echo bridge (pollSocket→tkSocket), event dobel Streamer.bot,
        // dan replay TikTok saat reconnect (pesan beberapa menit terakhir dikirim ulang).
        const now = Date.now();
        const key = `${String(user || '').toLowerCase()}|${platform}|${String(text || '')}`;
        const recent = recentChatRef.current;
        const seenAt = recent.get(key);
        if (seenAt && now - seenAt < CHAT_DEDUP_MS) return;
        recent.set(key, now);
        // Bersihkan entri kedaluwarsa agar map tidak tumbuh tanpa batas.
        if (recent.size > CHAT_DEDUP_MAX) {
            for (const [k, t] of recent) {
                if (now - t >= CHAT_DEDUP_MS) recent.delete(k);
            }
            while (recent.size > CHAT_DEDUP_MAX) {
                const oldest = recent.keys().next().value;
                if (oldest === undefined) break;
                recent.delete(oldest);
            }
        }
        bumpSessionStat("chats", 1);
        setChatMessages(prev => [{
            id: Date.now() + Math.random(),
            user,
            text,
            platform,
            avatar,
            emotes,
            badges: opts?.badges,
            color: opts?.color || ((platform === "youtube" || platform === "twitch") ? chatColorFor(user) : undefined),
        }, ...prev].slice(0, 50));

        setViewerData(prev => {
            const next = { ...prev };
            const safeUser = String(user || '??');
            next[safeUser] = { platform, avatar, initials: safeUser.slice(0, 2).toUpperCase(), at: now, source: "chat" };
            return capArrivals(next);
        });
    }

    const addActivityLog = (text: string, platform: string = "tiktok") => {
        const time = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
        setActivityLogs(prev => [{ id: Date.now() + Math.random(), text, platform, time }, ...prev].slice(0, 50));
    }

    const addGiftLog = (user: string, text: string, platform: string, opts?: { amount?: string; giftName?: string; count?: number; avatar?: string }) => {
        const time = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
        setGiftLogs(prev => [{ id: Date.now() + Math.random(), user, text, platform, time, ...opts }, ...prev].slice(0, 50));
    }

    const unpinMessage = () => {
        if (!pinnedChat || pinnedExiting) return;
        autoPinnedIdRef.current = null;
        localUnpinRef.current = true;
        setPinnedExiting(true);
        if (pinnedExitTimer.current) clearTimeout(pinnedExitTimer.current);
        pinnedExitTimer.current = setTimeout(() => {
            setPinnedChat(null);
            setPinnedExiting(false);
            localUnpinRef.current = false;
        }, 300);
        // Pakai pollSocket (selalu konek) + fallback tkSocket.
        // Sebelumnya hanya tkSocket → unpin tidak sampai ke widget kalau TikTok tidak konek (mis. hanya YouTube/Twitch).
        // Room pakai getTimerRoom() (ada fallback sessionStorage) agar sama dengan chat/event lain.
        const payload = { privateKey: getTimerRoom() };
        lastPinActionRef.current = { type: 'unpin', payload };
        try {
            if (pollSocketRef.current?.connected) pollSocketRef.current.emit("unpin-chat", payload);
        } catch { }
        try {
            if (tkSocketRef.current?.connected) tkSocketRef.current.emit("unpin-chat", payload);
        } catch { }
        fireWidgetSb('chat_unpinned', { platform: pinnedChat?.platform || '' });
    }

    const pinMessage = (user: string, text: string, platform: string, avatar?: string, fromAuto = false) => {
        // Pin manual = user ambil alih. Matikan Auto Pin agar pilihan manual
        // tidak langsung tertimpa chat berikutnya.
        if (!fromAuto && autoPinChat) {
            setAutoPinChat(false);
            gooeyToast.warning("Auto Pin Chat dimatikan karena pin manual.");
        }
        if (pinnedExitTimer.current) clearTimeout(pinnedExitTimer.current);
        localUnpinRef.current = false;
        setPinnedExiting(false);
        setPinnedChat({ user, text, platform, avatar });
        const foundMsg = chatMessagesRef.current.find(m => m.user === user && m.text === text && m.platform === platform);
        if (foundMsg) autoPinnedIdRef.current = foundMsg.id;
        fireWidgetSb('chat_pinned', { nickname: user, comment: text, profilePictureUrl: avatar || '', platform });

        // Pakai pollSocket (selalu konek) + fallback tkSocket.
        // Sebelumnya hanya tkSocket → pin chat YouTube/Twitch tidak muncul di widget kalau TikTok tidak konek.
        // Room pakai getTimerRoom() (ada fallback sessionStorage) agar sama dengan chat/event lain.
        const payload = {
            username: tiktokConfig.username || '',
            privateKey: getTimerRoom(),
            voiceId: readSpeakVoiceId(),
            chat: { nickname: user, comment: text, profilePictureUrl: avatar, platform: platform }
        };
        // Simpan untuk dikirim ulang otomatis saat socket reconnect.
        lastPinActionRef.current = { type: 'pin', payload };
        try {
            if (pollSocketRef.current?.connected) pollSocketRef.current.emit("pin-chat", payload);
        } catch { }
        try {
            if (tkSocketRef.current?.connected) tkSocketRef.current.emit("pin-chat", payload);
        } catch { }
    }

    // Simpan versi terbaru pinMessage agar listener/effect tidak memakai closure lama.
    useEffect(() => { pinMessageRef.current = pinMessage; });

    const getNextAutoPinnedChat = (
        list: Array<ChatMessage>,
        currentId: number | null,
        currentPinned?: { user: string; text: string; platform: string } | null
    ) => {
        if (!list.length) return null;
        let currentIndex = currentId != null ? list.findIndex((m) => m.id === currentId) : -1;
        if (currentIndex === -1 && currentPinned) {
            currentIndex = list.findIndex(
                (m) => m.user === currentPinned.user && m.text === currentPinned.text && m.platform === currentPinned.platform
            );
        }
        if (currentIndex !== -1) {
            // Di array chatMessages: index 0 = TERBARU, index list.length - 1 = TERLAMA.
            // Maka chat berikutnya yang lebih baru (menuju terbaru) adalah currentIndex - 1.
            if (currentIndex > 0) return list[currentIndex - 1];
            return list[0];
        }
        return list[list.length - 1];
    };

    // Auto Pin Chat: pindah dari chat lama ke chat baru agar urutannya tidak terbalik.
    // Jika user pin manual (misal chat #15), saat auto pin aktif akan lanjut ke chat berikutnya (#16/terbaru).
    useEffect(() => {
        if (!autoPinChat) return;
        const nextChat = getNextAutoPinnedChat(chatMessages, autoPinnedIdRef.current, pinnedChatRef.current);
        if (!nextChat || autoPinnedIdRef.current === nextChat.id) return;
        autoPinnedIdRef.current = nextChat.id;
        pinMessageRef.current(nextChat.user, nextChat.text, nextChat.platform, nextChat.avatar, true);
    }, [autoPinChat, chatMessages]);

    // Timer berkala untuk Auto Pin: setiap beberapa menit/detik otomatis lanjut ke chat berikutnya (terbaru)
    useEffect(() => {
        if (!autoPinChat) return;
        const intervalMs = Math.max(10, autoPinInterval) * 1000;
        const timer = setInterval(() => {
            const list = chatMessagesRef.current;
            if (list.length === 0) return;
            const cur = pinnedChatRef.current;
            let index = list.length - 1;
            if (cur) {
                const found = list.findIndex((m) => m.user === cur.user && m.text === cur.text && m.platform === cur.platform);
                if (found >= 0) {
                    if (found > 0) {
                        index = found - 1; // Maju ke nomor berikutnya yang lebih baru
                    } else {
                        // Sudah sampai di chat paling baru (index 0) - tetap di posisi ini sampai ada chat baru
                        return;
                    }
                }
            }
            const next = list[index];
            if (!next) return;
            pinMessageRef.current(next.user, next.text, next.platform, next.avatar, true);
            autoPinnedIdRef.current = next.id;
        }, intervalMs);

        return () => clearInterval(timer);
    }, [autoPinChat, autoPinInterval]);

    // Pin chat berikutnya (terbaru) dari daftar. Dipakai tombol "Next Chat"
    // di Stream Deck & dock UI. Urut dari chat yang dipin saat ini menuju terbaru.
    const pinNextChat = () => {
        const list = chatMessagesRef.current;
        if (list.length === 0) return { ok: false };
        const cur = pinnedChatRef.current;
        let index = list.length - 1;
        if (cur) {
            const found = list.findIndex((m) => m.user === cur.user && m.text === cur.text && m.platform === cur.platform);
            if (found >= 0) {
                index = found > 0 ? found - 1 : list.length - 1;
            }
        }
        const next = list[index];
        if (!next) return { ok: false };
        pinMessage(next.user, next.text, next.platform, next.avatar, true);
        autoPinnedIdRef.current = next.id;
        return { ok: true, user: next.user };
    };
    useEffect(() => { pinNextChatRef.current = pinNextChat; });

    const emitSpeakEvent = (event: "speak-chat" | "speak-stop", payload: Record<string, unknown>) => {
        const socket =
            (pollSocketRef.current?.connected && pollSocketRef.current) ||
            (tkSocketRef.current?.connected && tkSocketRef.current) ||
            pollSocketRef.current ||
            tkSocketRef.current;

        if (!socket) {
            gooeyToast.error("Koneksi backend belum tersedia. Speak tidak dapat dikirim.");
            return;
        }

        if (socket.connected) {
            socket.emit(event, payload);
            return;
        }

        socket.once("connect", () => socket.emit(event, payload));
        socket.connect();
        gooeyToast.warning("Backend sedang menghubungkan ulang. Speak dikirim setelah koneksi pulih.");
    }

    const stopSpeaking = () => {
        if (!speakingChat || speakingExiting) return;
        setSpeakingExiting(true);
        if (speakingExitTimer.current) clearTimeout(speakingExitTimer.current);
        if (speakingAutoClearTimer.current) clearTimeout(speakingAutoClearTimer.current);
        speakingExitTimer.current = setTimeout(() => {
            setSpeakingChat(null);
            setSpeakingExiting(false);
        }, 300);
        // Stop audio + fadeout di widget Speak.
        const payload = { privateKey: getTimerRoom() };
        emitSpeakEvent("speak-stop", payload);
        fireWidgetSb('speak_stopped', { nickname: speakingChat.user, comment: speakingChat.text, platform: speakingChat.platform });
    }

    const speakMessage = (user: string, text: string, platform: string, avatar?: string) => {
        if (speakingExitTimer.current) clearTimeout(speakingExitTimer.current);
        if (speakingAutoClearTimer.current) clearTimeout(speakingAutoClearTimer.current);
        // Speak baru menggantikan speak lama -> tutup event sebelumnya dulu.
        if (speakingChat && !speakingExiting) {
            fireWidgetSb('speak_stopped', {
                nickname: speakingChat.user,
                comment: speakingChat.text,
                platform: speakingChat.platform,
            });
        }
        setSpeakingExiting(false);
        setSpeakingChat({ user, text, platform, avatar });
        fireWidgetSb('speak_started', { nickname: user, comment: text, profilePictureUrl: avatar || '', platform });

        // Sama seperti pin: pollSocket selalu konek, tkSocket sebagai fallback.
        const payload = {
            username: tiktokConfig.username || '',
            privateKey: getTimerRoom(),
            chat: { nickname: user, comment: text, profilePictureUrl: avatar, platform: platform }
        };
        emitSpeakEvent("speak-chat", payload);

        // Bersihkan bar di dock setelah 45s (audio yang lebih panjang tetap jalan di widget).
        speakingAutoClearTimer.current = setTimeout(() => {
            // Speak berakhir otomatis -> picu Speak Stopped juga (bukan cuma saat tombol stop).
            fireWidgetSb('speak_stopped', { nickname: user, comment: text, platform });
            setSpeakingExiting(true);
            speakingExitTimer.current = setTimeout(() => {
                setSpeakingChat(null);
                setSpeakingExiting(false);
            }, 300);
        }, 45000);
    }

    // Ambil payload connect terakhir (tanpa alert) untuk dipakai auto-retry
    const getTikTokRetryPayload = () => {
        const username = tiktokConfig.username.trim() || (typeof window !== "undefined" ? localStorage.getItem("tiktokUsername") || "" : "");
        const key = privateKey || (typeof window !== "undefined" ? (readStoredDockKey(true)) : null);
        if (!username || !key) return null;
        return { username, privateKey: key };
    };

    const clearTikTokRetry = () => {
        if (tkRetryTimerRef.current) {
            clearTimeout(tkRetryTimerRef.current);
            tkRetryTimerRef.current = null;
        }
    };

    // Auto-reconnect ala OBS/SB: putus tak disengaja → coba lagi.
    // Dibatasi (MAX_TIKTOK_RETRY) + jeda bertambah, supaya streamEnd / putus
    // berulang tidak jadi loop reconnect tanpa henti (tiap reconnect TikTok
    // mengirim ulang chat terakhir → chat tampak muncul lagi berulang).
    const MAX_TIKTOK_RETRY = 3;
    const scheduleTikTokRetry = (why: string, delayMs = 3000) => {
        if (tkManualDisconnectRef.current) return;
        const payload = getTikTokRetryPayload();
        if (!payload) return;
        clearTikTokRetry();
        // Sesi sebelumnya sempat stabil (>60 dtk) → anggap ini insiden baru, reset hitungan.
        const connectedAt = tkConnectedAtRef.current;
        tkConnectedAtRef.current = null;
        if (connectedAt && Date.now() - connectedAt >= 60000) tkRetryCountRef.current = 0;
        if (tkRetryCountRef.current >= MAX_TIKTOK_RETRY) {
            addSystemLog(`TikTok ${why}. Reconnect dihentikan setelah ${MAX_TIKTOK_RETRY}x percobaan gagal - live kemungkinan benar-benar berakhir. Tekan Connect untuk mencoba lagi.`, "error");
            return;
        }
        tkRetryCountRef.current += 1;
        const delay = Math.min(delayMs * 2 ** (tkRetryCountRef.current - 1), 30000);
        // Sinkronkan wantedRef agar handler tiktok-connected tidak anggap ini sesi baru dan hapus chat
        tkWantedRef.current = { username: payload.username, privateKey: payload.privateKey };
        addSystemLog(`TikTok ${why}. Mencoba reconnect (${tkRetryCountRef.current}/${MAX_TIKTOK_RETRY})...`, "warn");
        tkRetryTimerRef.current = setTimeout(() => {
            tkRetryTimerRef.current = null;
            if (tkManualDisconnectRef.current) return;
            if (tkSocketRef.current?.connected) {
                tkSocketRef.current.emit("connect-tiktok", payload);
            } else if (tkSocketRef.current) {
                tkSocketRef.current.connect();
                tkSocketRef.current.once("connect", () => {
                    tkSocketRef.current?.emit("connect-tiktok", payload);
                });
            }
        }, delay);
    };

    const connectTikTok = () => {
        tkManualDisconnectRef.current = false;
        tkStreamEndedRef.current = false;
        tkRetryCountRef.current = 0;
        tkConnectedAtRef.current = null;
        tkLoggedHighlightRef.current = null;
        if (tkHighlightTimerRef.current) {
            clearTimeout(tkHighlightTimerRef.current);
            tkHighlightTimerRef.current = null;
        }
        clearTikTokRetry();
        const username = tiktokConfig.username.trim();
        if (!username) {
            gooeyToast.error("Silakan masukkan username TikTok!");
            return;
        }
        const effectiveKey = privateKey || (typeof window !== "undefined" ? (readStoredDockKey(true)) : null);
        const isVerified = privateKeyVerified || !!effectiveKey;
        if (!effectiveKey || !isVerified) {
            gooeyToast.error("Akses dock butuh private key. Silakan verifikasi private key di atas.");
            setPrivateKeyError("Verifikasi private key diperlukan untuk koneksi TikTok.");
            return;
        }

        // simpan username biar persist (mirip legacy localStorage.setItem('tiktokUsername', ...))
        if (typeof window !== "undefined") {
            localStorage.setItem("tiktokUsername", username);
            localStorage.setItem("tiktok-config", JSON.stringify(tiktokConfig));
        }

        const effectivePrivateKey = privateKey || (typeof window !== "undefined" ? (readStoredDockKey(true)) : null) || privateKey;
        tkAutoSigRef.current = username.toLowerCase();
        const payload = { username, privateKey: effectivePrivateKey };
        // Ingat akun yang diminta - handler socket (connect/connected/connecting) pakai ini,
        // bukan payload closure, agar ganti username tidak pakai akun lama yang basi.
        tkWantedRef.current = { username, privateKey: effectivePrivateKey };
        // Langsung tunjukkan status CONNECTING + putus sesi lama kalau ganti akun
        // (server juga paksa 1 sesi per room, ini agar UI tidak ngegantung di akun lama).
        const prevSess = readChatSession();
        const prevUname = (prevSess?.username || "").trim().toLowerCase();
        if (prevUname && prevUname !== username.trim().toLowerCase()) {
            try {
                tkSocketRef.current?.emit("disconnect-tiktok", { username: prevSess?.username, privateKey: effectivePrivateKey });
            } catch { }
        }
        setTiktokStatus("CONNECTING");
        setTiktokError(null);

        if (!tkSocketRef.current) {
            tkSocketRef.current = io(getSocketUrl());
            tkManualDisconnectRef.current = false;
            clearTikTokRetry();

            tkSocketRef.current.on("connect", () => {
                addSystemLog("Terhubung ke server TikTok lokal.", "info");
                const want = tkWantedRef.current;
                if (want.username) tkSocketRef.current?.emit("connect-tiktok", { username: want.username, privateKey: want.privateKey });
            });

            tkSocketRef.current.on("disconnect", () => {
                setTiktokStatus("DISCONNECTED");
                setTiktokError(null);
                setTiktokRoomViewerCount(null);
                setTiktokTotalUser(null);
                scheduleTikTokRetry("koneksi ke server putus");
            });

            tkSocketRef.current.on("tiktok-connecting", () => {
                setTiktokStatus("CONNECTING");
                setTiktokError(null);
                addSystemLog(`Menghubungkan ke TikTok @${tkWantedRef.current.username || username}...`, "info");
            });

            tkSocketRef.current.on("tiktok-connected", (payload: any) => {
                setTiktokStatus("CONNECTED");
                setTiktokError(null);
                // Penanda onboarding: akun TikTok berhasil terhubung di browser ini.
                try { localStorage.setItem("keluno:tiktok-connected", "1"); } catch { }
                // Catat waktu connect stabil - dipakai auto-retry untuk reset hitungan
                // percobaan kalau koneksi sebelumnya bertahan lama.
                tkConnectedAtRef.current = Date.now();
                // Reconnect TikTok jangan hapus chat. Hanya ganti akun (@username beda) yang reset.
                // Sebelumnya `sess.ended` juga memicu reset sehingga reconnect setelah live
                // berakhir / auto-retry menghapus history- sekarang chat dipertahankan.
                // Pakai akun terakhir yang diminta (bukan closure) agar ganti akun tercatat benar.
                const wantUser = tkWantedRef.current.username || username;
                const connectedUser = String(payload?.username ?? wantUser).trim() || wantUser;
                // Backend mengirim judul asli roomInfo langsung di payload connected.
                const connectedTitle = typeof payload === "object" && payload ? String(payload.title ?? "").trim() : "";
                const sess = readChatSession();
                const uname = wantUser.trim().toLowerCase();
                if (!sess || sess.username !== uname) {
                    recentChatRef.current.clear();
                    startNewChatSession(wantUser);
                } else {
                    // Reconnect akun sama → pertahankan chat + statistik, hanya update flag ended
                    writeChatSession({ username: uname, ended: false });
                }
                addSystemLog(`Berhasil terhubung ke TikTok Live: @${wantUser}`, "success");
                if (connectedTitle) {
                    setTiktokLiveTitle(connectedTitle);
                }
                if (tkHighlightTimerRef.current) {
                    clearTimeout(tkHighlightTimerRef.current);
                    tkHighlightTimerRef.current = null;
                }
                if (connectedTitle) {
                    // Judul asli sudah tersedia - simpan langsung, tanpa placeholder.
                    if (tkLoggedHighlightRef.current !== connectedTitle) {
                        tkLoggedHighlightRef.current = connectedTitle;
                        enqueueHighlightLog("tiktok", connectedTitle, null, `https://www.tiktok.com/@${connectedUser}/live`, "tiktok_live", { username: connectedUser, live: true, titleFromRoomInfo: true });
                    }
                } else if (!tkLoggedHighlightRef.current) {
                    // Judul belum ada - tunggu sebentar apakah event tiktok-title datang.
                    // Kalau tidak, baru pakai fallback "Live TikTok @user".
                    tkHighlightTimerRef.current = setTimeout(() => {
                        tkHighlightTimerRef.current = null;
                        const fallbackTitle = `Live TikTok @${wantUser}`;
                        tkLoggedHighlightRef.current = fallbackTitle;
                        enqueueHighlightLog("tiktok", fallbackTitle, null, `https://www.tiktok.com/@${wantUser}/live`, "tiktok_live", { username: wantUser, live: true });
                    }, 3000);
                }
            });

            tkSocketRef.current.on("tiktok-title", (data: any) => {
                const title = String(data?.title ?? "").trim();
                const uname = String(data?.username ?? tkWantedRef.current.username ?? "").trim();
                if (!title) return;
                // Judul asli sudah ada - batalkan fallback placeholder.
                if (tkHighlightTimerRef.current) {
                    clearTimeout(tkHighlightTimerRef.current);
                    tkHighlightTimerRef.current = null;
                }
                setTiktokLiveTitle(title);
                addSystemLog(`📺 Judul live TikTok @${uname}: "${title}"`, "success");
                // Hindari simpan dobel kalau judul yang sama sudah dikirim di payload connected.
                if (tkLoggedHighlightRef.current === title) return;
                tkLoggedHighlightRef.current = title;
                // Simpan highlight hari ini dengan judul asli dari roomInfo
                enqueueHighlightLog("tiktok", title, null, `https://www.tiktok.com/@${uname}/live`, "tiktok_live", { username: uname, live: true, titleFromRoomInfo: true });
            });

            tkSocketRef.current.on("tiktok-error", (err: string) => {
                if (tkHighlightTimerRef.current) {
                    clearTimeout(tkHighlightTimerRef.current);
                    tkHighlightTimerRef.current = null;
                }
                setTiktokStatus("ERROR");
                setTiktokError(err);
                clearTikTokRetry();
                addSystemLog(`Gagal terhubung ke TikTok: ${err}`, "error");
            });

            tkSocketRef.current.on("tiktok-disconnected", () => {
                if (tkHighlightTimerRef.current) {
                    clearTimeout(tkHighlightTimerRef.current);
                    tkHighlightTimerRef.current = null;
                }
                flushSessionViewers("tiktok");
                setTiktokStatus("DISCONNECTED");
                setTiktokError(null);
                setTiktokRoomViewerCount(null);
                setTiktokTotalUser(null);
                setTiktokLiveTitle(null);
                addSystemLog("TikTok terputus.", "warn");
                if (tkStreamEndedRef.current) {
                    clearTikTokRetry();
                    return;
                }
                scheduleTikTokRetry("terputus dari live");
            });

            tkSocketRef.current.on("tiktok-streamEnd", () => {
                if (tkHighlightTimerRef.current) {
                    clearTimeout(tkHighlightTimerRef.current);
                    tkHighlightTimerRef.current = null;
                }
                flushSessionViewers("tiktok");
                setTiktokStatus("DISCONNECTED");
                setTiktokError(null);
                setTiktokRoomViewerCount(null);
                setTiktokTotalUser(null);
                setTiktokLiveTitle(null);
                addSystemLog("Live TikTok berakhir.", "warn");
                // Tandai sesi berakhir - chat dibersihkan saat live berikutnya connect.
                const sess = readChatSession();
                if (sess) writeChatSession({ ...sess, ended: true });
                clearTikTokRetry();
                tkStreamEndedRef.current = true;
            });

            tkSocketRef.current.on("tiktok-chat", (data: { nickname: string; comment: string; profilePictureUrl?: string; platform?: string }) => {
                const pf = (data.platform === "twitch" || data.platform === "youtube" || data.platform === "kick" ? data.platform : "tiktok") as ChatMessage["platform"];
                handleIncomingMessage(data.nickname, data.comment, pf, data.profilePictureUrl, []);
                fireTtSb("chat", { type: "chat", nickname: data.nickname, comment: data.comment, profilePictureUrl: data.profilePictureUrl || "", platform: pf });
            });

            tkSocketRef.current.on("tiktok-gift", (data: { nickname: string; giftName: string; repeatCount: number; profilePictureUrl?: string; diamondCount?: number }) => {
                // Donasi sudah ditangani via event 'donation' (biar tidak dobel "mengirim Donasi tiptap x1")
                if (String(data.giftName || '').toLowerCase().startsWith('donasi ')) return;
                addGiftLog(data.nickname, `mengirim ${data.giftName} x${data.repeatCount}`, "tiktok", { giftName: data.giftName, count: data.repeatCount, avatar: data.profilePictureUrl });
                bumpSessionStat("gifts", Number(data.repeatCount) || 1);
                addSystemLog(`🎁 [TIKTOK GIFT] ${data.nickname} mengirim ${data.giftName} x${data.repeatCount}`, "info");
                fireTtSb("gift", { type: "gift", nickname: data.nickname, giftName: data.giftName, repeatCount: data.repeatCount, diamondCount: data.diamondCount || 0, profilePictureUrl: data.profilePictureUrl || "", platform: "tiktok" });
            });

            tkSocketRef.current.on("tiktok-like", (data: { nickname: string; likeCount: number; totalLikeCount?: number }) => {
                addActivityLog(`❤️ ${data.nickname} menyukai live! (${data.likeCount} likes)`, "tiktok");
                bumpSessionStat("likes", Number(data.likeCount) || 1);
                addSystemLog(`❤️ [TIKTOK LIKE] ${data.nickname} menyukai live! (${data.likeCount} likes)`, "info");
                fireTtSb("like", { type: "like", nickname: data.nickname, likeCount: data.likeCount, totalLikeCount: data.totalLikeCount || 0, platform: "tiktok" });
            });

            tkSocketRef.current.on("tiktok-follow", (data: { nickname?: string; uniqueId?: string; profilePictureUrl?: string }) => {
                const nick = data.nickname || (data as any).uniqueId || "??";
                addActivityLog(`💖 ${nick} mengikuti`, "tiktok");
                bumpSessionStat("follows", 1);
                fireTtSb("follow", { type: "follow", nickname: nick, profilePictureUrl: data.profilePictureUrl || "", platform: "tiktok" });
            });

            tkSocketRef.current.on("tiktok-member", (data: { nickname?: string; uniqueId?: string; profilePictureUrl?: string }) => {
                const nick = data.nickname || (data as any).uniqueId || '??';
                addActivityLog(`👋 ${nick} telah bergabung`, "tiktok");
                setViewerData(prev => capArrivals({
                    ...prev,
                    [nick]: {
                        platform: "tiktok",
                        avatar: data.profilePictureUrl,
                        initials: String(nick).slice(0, 2).toUpperCase(),
                        at: Date.now(),
                        source: "join",
                    },
                }));
                addSystemLog(`👋 [TIKTOK JOIN] ${nick} telah bergabung.`, "info");
                fireTtSb("member", { type: "member", nickname: nick, profilePictureUrl: data.profilePictureUrl || "", platform: "tiktok" });
            });

            tkSocketRef.current.on("tiktok-roomUser", (data: any) => {
                const rawViewerCount = Number(data?.viewerCount ?? data?.totalUser ?? data?.totalUsers ?? data?.userCount ?? data?.count ?? 0);
                const rawTotalUser = Number(data?.totalUser ?? data?.totalUsers ?? data?.viewerCount ?? data?.userCount ?? data?.count ?? 0);
                const viewerCount = Number.isFinite(rawViewerCount) && rawViewerCount >= 0 ? rawViewerCount : null;
                const totalUser = Number.isFinite(rawTotalUser) && rawTotalUser >= 0 ? rawTotalUser : null;
                if (viewerCount !== null) {
                    trackSessionViewers("tiktok", viewerCount);
                    setTiktokRoomViewerCount(prev => {
                        const prevNum = typeof prev === 'number' ? prev : 0;
                        const ratio = prevNum > 0 ? viewerCount / prevNum : 1;
                        if (ratio > 3) return prevNum;
                        return viewerCount;
                    });
                }
                if (totalUser !== null) {
                    setTiktokTotalUser(totalUser);
                    // totalUser = akumulasi penonton yang bergabung selama live.
                    trackSessionViewers("tiktok", totalUser);
                }
            });
        } else {
            // socket sudah ada - langsung emit (isolasi per privateKey)
            if (tkSocketRef.current.connected) {
                tkSocketRef.current.emit("connect-tiktok", payload);
            } else {
                tkSocketRef.current.connect();
                tkSocketRef.current.once("connect", () => {
                    tkSocketRef.current?.emit("connect-tiktok", payload);
                });
            }
        }
    }

    const disconnectTikTok = () => {
        tkManualDisconnectRef.current = true;
        tkStreamEndedRef.current = false;
        if (tkHighlightTimerRef.current) {
            clearTimeout(tkHighlightTimerRef.current);
            tkHighlightTimerRef.current = null;
        }
        clearTikTokRetry();
        const username = tiktokConfig.username.trim() || (typeof window !== "undefined" ? localStorage.getItem("tiktokUsername") || "" : "");
        const payload: any = privateKey ? { username, privateKey } : username;
        if (tkSocketRef.current) {
            tkSocketRef.current.emit("disconnect-tiktok", payload);
        }
        setTiktokStatus("DISCONNECTED");
        setTiktokError(null);
        setTiktokRoomViewerCount(null);
        setTiktokTotalUser(null);
        addSystemLog("TikTok disconnected.", "warn");
    }

    const resetTikTokUI = () => {
        setTiktokStatus("DISCONNECTED");
        setTiktokError(null);
        setTiktokRoomViewerCount(null);
        setTiktokTotalUser(null);
    }

    const requestAIBriefing = async () => {
        addSystemLog("Menghubungi AI (Direct)...", "info");

        const url = `https://n8n.truenapsh.my.id/webhook/stream-briefing?currentTitle=${encodeURIComponent(briefing.title)}&currentGoal=${encodeURIComponent(briefing.goal)}`;
        const auth = btoa("adilonapsh:adilonapsh123");

        try {
            const response = await fetch(url, {
                method: "GET",
                headers: {
                    "Authorization": `Basic ${auth}`
                }
            });

            if (!response.ok) throw new Error("Koneksi gagal");

            const data = await response.json();
            const rawOutput = data.output;

            if (rawOutput) {
                const getBetween = (text: string, start: string, end: string) => {
                    const s = text.indexOf(start);
                    if (s === -1) return "";
                    const startPos = s + start.length;
                    const e = text.indexOf(end, startPos);
                    return text.substring(startPos, e === -1 ? text.length : e).trim();
                };

                const aiTitle = getBetween(rawOutput, "**New Title:**", "**");
                const aiGoal = getBetween(rawOutput, "**Strategi Sesi:**", "**");
                const aiOutline = getBetween(rawOutput, "**Stream Outline:**", "**");

                const newOutline = aiOutline
                    ? aiOutline.split(",").map(item => item.trim()).filter(item => item).map(text => ({ text, checked: false }))
                    : briefing.outline;

                const updatedBriefing = {
                    title: aiTitle || briefing.title,
                    goal: aiGoal || briefing.goal,
                    notes: rawOutput,
                    outline: newOutline.length > 0 ? newOutline : briefing.outline,
                };

                setBriefing(updatedBriefing);
                addSystemLog("Briefing diperbarui secara langsung!", "success");

                // Send to Streamer.bot
                if (sbSocketRef.current && sbSocketRef.current.readyState === WebSocket.OPEN) {
                    const payload = {
                        request: "DoAction",
                        action: { name: "GENERATE BRIEFING" },
                        args: {
                            currentTitle: updatedBriefing.title,
                            currentGoal: updatedBriefing.goal
                        },
                        id: `GenerateBriefing_${Date.now()}`
                    };
                    sbSocketRef.current.send(JSON.stringify(payload));
                    console.log("Mengirim request ke Streamer.bot:", payload);
                }
            }
        } catch (error) {
            console.error("Direct AI Error:", error);
            addSystemLog("Gagal memproses AI.", "error");
        }
    };

    const saveBriefing = (updatedBriefing?: typeof briefing) => {
        const toSave = updatedBriefing || briefing;
        if (typeof window !== "undefined") {
            localStorage.setItem("streamBriefing", JSON.stringify(toSave));
        }
    };

    const clearBriefing = () => {
        showConfirm({
            title: "Hapus semua data briefing?", description: "Semua data briefing akan dihapus permanen.", variant: "danger", onConfirm: () => {
                const defaultBriefing = {
                    title: "",
                    goal: "",
                    notes: "",
                    outline: [],
                };
                setBriefing(defaultBriefing);
                if (typeof window !== "undefined") localStorage.removeItem("streamBriefing");
            }
        });
    };

    const updateBriefingField = (field: keyof typeof briefing, value: unknown) => {
        const updated = { ...briefing, [field]: value };
        setBriefing(updated);
        saveBriefing(updated);
    };

    const addOutlineItem = (text = "", checked = false) => {
        const updated = {
            ...briefing,
            outline: [...briefing.outline, { text, checked }]
        };
        setBriefing(updated);
        saveBriefing(updated);
    };

    const removeOutlineItem = (index: number) => {
        const updated = {
            ...briefing,
            outline: briefing.outline.filter((_, i) => i !== index)
        };
        setBriefing(updated);
        saveBriefing(updated);
    };

    const updateOutlineItem = (index: number, text: string, checked: boolean) => {
        const updated = {
            ...briefing,
            outline: briefing.outline.map((item, i) => i === index ? { text, checked } : item)
        };
        setBriefing(updated);
        saveBriefing(updated);
    };

    const copyBriefingToChat = () => {
        let msg = `📋 STREAM BRIEFING: ${briefing.title || "No Title"}\n🎯 GOAL: ${briefing.goal || "None"}\n\nOUTLINE:`;
        briefing.outline.forEach(item => {
            if (item.text.trim()) {
                msg += `\n${item.checked ? "[x]" : "[ ]"} ${item.text}`;
            }
        });

        if (typeof window !== "undefined") {
            navigator.clipboard.writeText(msg).then(() => {
                console.log("Briefing copied to clipboard!");
            });
        }
    };

    const toggleNotesMode = () => {
        setIsNotesPreview(!isNotesPreview);
    };

    // Event handler wrappers for input fields
    const handleBriefingTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        updateBriefingField("title", e.target.value);
    };

    const handleBriefingGoalChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        updateBriefingField("goal", e.target.value);
    };

    const handleBriefingNotesChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        updateBriefingField("notes", e.target.value);
    };

    const handleAddOutlineItem = () => {
        addOutlineItem("", false);
    };

    const handleRemoveOutlineItem = (index: number) => {
        removeOutlineItem(index);
    };

    const handleUpdateOutlineItem = (index: number, text: string) => {
        updateOutlineItem(index, text, briefing.outline[index].checked);
    };

    const handleToggleOutlineItem = (index: number) => {
        updateOutlineItem(index, briefing.outline[index].text, !briefing.outline[index].checked);
    };

    // Logging helper to match legacy behavior
    const addSystemLog = (msg: string, type: "info" | "success" | "error" | "warn" = "info") => {
        console.log(`[${type.toUpperCase()}] ${msg}`);
    };

    // Simpan jumlah penonton sesi live ke baris highlight hari ini.
    // - Mode login: update langsung (RLS owner).
    // - Mode private key: RPC update_highlight_viewers_by_private_key.
    // - Guest: update cache localStorage.
    const persistHighlightViewers = async (platform: string, viewers: number) => {
        const value = Math.max(0, Math.floor(Number(viewers) || 0));
        if (!Number.isFinite(value) || value <= 0) return;
        try {
            const effectiveKey = privateKey || (typeof window !== "undefined" ? readStoredDockKey(true) : "");
            const supabaseLocal = createClient();
            const todayStart = new Date();
            todayStart.setHours(0, 0, 0, 0);
            const todayIso = todayStart.toISOString();

            if (effectiveKey) {
                const { error } = await (supabaseLocal as any).rpc("update_highlight_viewers_by_private_key", {
                    p_key: effectiveKey,
                    p_platform: platform,
                    p_viewers: value,
                    p_since: todayIso,
                });
                if (error) console.warn("highlight viewers update error", error);
                return;
            }

            const { data: sess } = await supabaseLocal.auth.getSession();
            const userId = sess.session?.user?.id;
            if (userId) {
                const { error } = await supabaseLocal
                    .from("highlights")
                    .update({ viewers: value } as any)
                    .eq("user_id", userId)
                    .eq("platform", platform)
                    .gte("started_at", todayIso)
                    .or(`viewers.is.null,viewers.lt.${value}`);
                if (error) console.warn("highlight viewers update error", error);
                return;
            }

            // Guest: update cache lokal.
            try {
                const cur = JSON.parse(localStorage.getItem("highlights-cache") || "[]");
                const idx = cur.findIndex((h: any) => h.platform === platform);
                if (idx >= 0) {
                    const prev = Number(cur[idx].viewers) || 0;
                    cur[idx].viewers = Math.max(prev, value);
                    localStorage.setItem("highlights-cache", JSON.stringify(cur));
                }
            } catch { }
        } catch (e) {
            console.warn("persistHighlightViewers error", e);
        }
    };

    // Catat penonton sesi (ambil nilai tertinggi) lalu tulis ke DB secara
    // throttled supaya tidak spam request tiap event roomUser/statistics.
    const trackSessionViewers = (platform: "tiktok" | "youtube" | "twitch" | "kick", viewers: number | null | undefined) => {
        const value = Math.max(0, Math.floor(Number(viewers) || 0));
        if (!Number.isFinite(value) || value <= 0) return;

        const prev = sessionViewsRef.current[platform] ?? 0;
        if (value <= prev) return;
        sessionViewsRef.current[platform] = value;

        const now = Date.now();
        const lastSync = sessionViewsSyncAtRef.current[platform] ?? 0;
        const wait = 15_000 - (now - lastSync);
        if (wait <= 0) {
            sessionViewsSyncAtRef.current[platform] = now;
            void persistHighlightViewers(platform, value);
            return;
        }
        if (!sessionViewsTimerRef.current[platform]) {
            sessionViewsTimerRef.current[platform] = setTimeout(() => {
                sessionViewsTimerRef.current[platform] = null;
                sessionViewsSyncAtRef.current[platform] = Date.now();
                void persistHighlightViewers(platform, sessionViewsRef.current[platform] ?? value);
            }, wait);
        }
    };

    // Paksa tulis nilai terakhir saat live berakhir / koneksi putus.
    const flushSessionViewers = (platform: "tiktok" | "youtube" | "twitch" | "kick") => {
        const timer = sessionViewsTimerRef.current[platform];
        if (timer) {
            clearTimeout(timer);
            sessionViewsTimerRef.current[platform] = null;
        }
        const value = sessionViewsRef.current[platform] ?? 0;
        if (value > 0) {
            sessionViewsSyncAtRef.current[platform] = Date.now();
            void persistHighlightViewers(platform, value);
        }
    };

    // Auto-log highlight per hari jika ada livestream (TikTok via dock connect, YouTube via StreamerBot BroadcastStarted)
    // Sesuai docs.streamer.bot: YouTube BroadcastStarted = broadcast {id,title,channelId,...}
    const enqueueHighlightLog = async (
        platform: "tiktok" | "youtube" | "twitch" | "kick" | "other",
        title: string,
        thumbnail_url: string | null,
        video_url: string | null,
        source: "tiktok_live" | "streamerbot",
        metadata: any = {}
    ) => {
        try {
            const effectiveKey = privateKey || (typeof window !== "undefined" ? readStoredDockKey(true) : "");
            const supabaseLocal = createClient();
            const todayStart = new Date();
            todayStart.setHours(0, 0, 0, 0);
            const todayIso = todayStart.toISOString();

            // Cek sudah ada highlight hari ini untuk platform ini (hindari duplikat)
            let exists = false;
            let existsId: string | null = null;
            try {
                if (effectiveKey) {
                    const { data } = await (supabaseLocal as any).rpc("get_highlights_by_private_key", { p_key: effectiveKey, p_days: 1 });
                    if (Array.isArray(data)) {
                        const match = data.find((h: any) => h.platform === platform && new Date(h.started_at).getTime() >= todayStart.getTime());
                        exists = !!match;
                        existsId = match?.id ?? null;
                    }
                } else {
                    const { data: sess } = await supabaseLocal.auth.getSession();
                    if (sess.session) {
                        const { data } = await supabaseLocal.from("highlights").select("id,started_at").eq("platform", platform).gte("started_at", todayIso).limit(1);
                        exists = !!(data && (data as any).length > 0);
                        existsId = (data as any)?.[0]?.id ?? null;
                    }
                }
            } catch { }
            if (exists) {
                // Highlight hari ini sudah ada. Kalau sekarang kita punya judul asli
                // dari roomInfo (bukan placeholder "Live TikTok @user"), perbarui
                // judulnya agar dashboard tidak menampilkan placeholder.
                const isRealTitle = metadata?.titleFromRoomInfo === true && !!title.trim() && !title.startsWith("Live TikTok @");
                if (isRealTitle && existsId) {
                    try {
                        const { data: sess } = await supabaseLocal.auth.getSession();
                        const userId = sess.session?.user?.id;
                        if (userId) {
                            // Login: update langsung (RLS owner).
                            const { error } = await supabaseLocal
                                .from("highlights")
                                .update({ title, metadata } as any)
                                .eq("id", existsId)
                                .eq("user_id", userId);
                            if (!error) addSystemLog(`✅ [highlight] ${platform} judul diperbarui: ${title}`, "success");
                            else console.warn("highlight title update error", error);
                        } else if (effectiveKey) {
                            // Mode private key: update via RPC (bypass RLS).
                            const { error } = await (supabaseLocal as any).rpc("update_highlight_title_by_private_key", {
                                p_key: effectiveKey,
                                p_platform: platform,
                                p_title: title,
                                p_since: todayIso,
                                p_metadata: metadata,
                            });
                            if (!error) addSystemLog(`✅ [highlight] ${platform} judul diperbarui: ${title}`, "success");
                            else console.warn("highlight title update error", error);
                        } else {
                            // Guest: update cache lokal.
                            try {
                                const cur = JSON.parse(localStorage.getItem("highlights-cache") || "[]");
                                const idx = cur.findIndex((h: any) => h.platform === platform);
                                if (idx >= 0) {
                                    cur[idx] = { ...cur[idx], title, metadata };
                                    localStorage.setItem("highlights-cache", JSON.stringify(cur));
                                }
                            } catch { }
                        }
                    } catch { }
                }
                console.log(`[highlight] skip ${platform} - already logged today`);
                return;
            }

            const startedAt = new Date().toISOString();
            if (effectiveKey) {
                const { error } = await (supabaseLocal as any).rpc("upsert_highlight_by_private_key", {
                    p_key: effectiveKey,
                    p_platform: platform,
                    p_title: title,
                    p_thumbnail: thumbnail_url,
                    p_video: video_url,
                    p_started: startedAt,
                    p_source: source,
                    p_metadata: metadata,
                });
                if (!error) addSystemLog(`✅ [highlight] ${platform} tersimpan: ${title}`, "success");
                else console.warn("highlight upsert error", error);
            } else {
                const { data: sess } = await supabaseLocal.auth.getSession();
                const userId = sess.session?.user?.id;
                if (!userId) {
                    // guest: simpan lokal juga
                    try {
                        const cur = JSON.parse(localStorage.getItem("highlights-cache") || "[]");
                        cur.push({
                            id: `local-${Date.now()}`,
                            platform,
                            title,
                            thumbnail_url,
                            video_url,
                            started_at: startedAt,
                            source,
                            metadata,
                            viewers: sessionViewsRef.current[platform] ?? 0,
                        });
                        localStorage.setItem("highlights-cache", JSON.stringify(cur.slice(-50)));
                    } catch { }
                    return;
                }
                const { error } = await supabaseLocal.from("highlights").insert({
                    user_id: userId,
                    platform,
                    title,
                    thumbnail_url,
                    video_url,
                    started_at: startedAt,
                    source,
                    metadata,
                } as any);
                if (!error) addSystemLog(`✅ [highlight] ${platform} tersimpan: ${title}`, "success");
            }

            // Kalau penonton sudah tercatat sebelum highlight dibuat, langsung
            // sertakan nilainya (insert di atas memakai default 0).
            const sessionViews = sessionViewsRef.current[platform] ?? 0;
            if (sessionViews > 0) await persistHighlightViewers(platform, sessionViews);
        } catch (e) {
            console.warn("logHighlightForToday error", e);
        }
    };

    const getTiktokButtonText = () => {
        if (tiktokStatus === "CONNECTED") return "Disconnect";
        if (tiktokStatus === "CONNECTING") return "Connecting...";
        if (tiktokStatus === "ERROR") return "Coba Lagi";
        return "Connect";
    };

    const getTiktokButtonClass = () => {
        switch (tiktokStatus) {
            case "CONNECTED":
                return "px-3 py-1.5 bg-gray-600 hover:bg-gray-500 text-white rounded text-[9px] font-black uppercase transition-colors shadow-[0_0_10px_rgba(156,163,175,0.4)]";
            case "CONNECTING":
                return "px-3 py-1.5 bg-yellow-600 hover:bg-yellow-500 text-white rounded text-[9px] font-black uppercase transition-colors shadow-[0_0_10px_rgba(202,138,4,0.4)]";
            case "ERROR":
                return "px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white rounded text-[9px] font-black uppercase transition-colors shadow-[0_0_10px_rgba(220,38,38,0.4)]";
            default:
                return "px-3 py-1.5 bg-[#FE2C55] hover:bg-[#E62254] text-white rounded text-[9px] font-black uppercase transition-colors shadow-[0_0_10px_rgba(254,44,85,0.4)]";
        }
    };

    const getTiktokStatusColor = () => {
        switch (tiktokStatus) {
            case "CONNECTED":
                return "text-green-400";
            case "CONNECTING":
                return "text-yellow-400";
            case "ERROR":
                return "text-red-400";
            default:
                return "text-gray-500";
        }
    };

    useEffect(() => {
        if (typeof window === "undefined") return;

        try {
            const raw = localStorage.getItem("dashboardLayout");
            if (!raw) return;

            const saved = JSON.parse(raw) as Record<string, boolean>;
            setSectionVisible(prev => ({
                ...prev,
                streaming: saved["section-streaming"] ?? prev.streaming,
                activity: saved["section-activity"] ?? prev.activity,
                gift: (saved["section-gift"] as boolean) ?? prev.gift,
                chat: saved["section-chat"] ?? prev.chat,
                cardYt: saved["card-yt"] ?? prev.cardYt,
                cardTw: saved["card-tw"] ?? prev.cardTw,
                cardTt: saved["card-tt"] ?? prev.cardTt,
                arrivals: saved["section-arrivals"] ?? (prev as any).arrivals ?? true,
                summary: saved["section-summary"] ?? (prev as any).summary ?? true,
            }));
        } catch (error) {
            console.error("Layout load failed", error);
        }
    }, []);

    useEffect(() => {
        if (typeof window === "undefined") return;
        localStorage.setItem("obs-config", JSON.stringify(obsConfig));
    }, [obsConfig]);

    useEffect(() => {
        if (typeof window === "undefined") return;
        localStorage.setItem("sb-config", JSON.stringify(sbConfig));
    }, [sbConfig]);

    useEffect(() => {
        if (typeof window === "undefined") return;
        localStorage.setItem("tiktok-config", JSON.stringify(tiktokConfig));
    }, [tiktokConfig]);

    useEffect(() => {
        if (typeof window === "undefined") return;
        localStorage.setItem("streamBriefing", JSON.stringify(briefing));
    }, [briefing]);

    // Persist chat + statistik sesi setiap ada pesan baru (tahan refresh).
    useEffect(() => {
        if (typeof window === "undefined") return;
        try { localStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(chatMessages.slice(0, 50))); } catch { }
    }, [chatMessages]);
    useEffect(() => {
        if (typeof window === "undefined") return;
        try { localStorage.setItem(SESSION_STATS_KEY, JSON.stringify(sessionStats)); } catch { }
    }, [sessionStats]);
    // Simpan daftar "Siapa yang Datang" agar tidak hilang saat dock di-refresh.
    useEffect(() => {
        if (typeof window === "undefined") return;
        try {
            localStorage.setItem(DOCK_ARRIVALS_KEY, JSON.stringify(capArrivals(viewerData)));
        } catch { }
    }, [viewerData]);
    // Bangun ulang "Siapa yang Datang" dari history saat refresh.
    useEffect(() => {
        setViewerData((prev) => {
            if (Object.keys(prev).length > 0) return prev;
            let base: ChatMessage[] = [];
            try {
                const arr = JSON.parse(localStorage.getItem(CHAT_HISTORY_KEY) || "[]");
                if (Array.isArray(arr)) base = arr;
            } catch { }
            if (base.length === 0) return prev;
            const next = { ...prev };
            for (const m of base) {
                const u = String(m?.user || "??");
                if (!next[u]) next[u] = {
                    platform: m.platform || "tiktok",
                    avatar: m.avatar,
                    initials: u.slice(0, 2).toUpperCase(),
                    at: Number((m as any)?.id) || 0,
                    source: "chat",
                };
            }
            return capArrivals(next);
        });
    }, []);

    // Initialize default outline on first load
    useEffect(() => {
        if (briefing.outline.length === 0) {
            const defaultOutline = [
                { text: "Intro & Greeting", checked: false },
                { text: "Main Content / Gameplay", checked: false },
                { text: "Q&A / Chill Time", checked: false },
                { text: "Outro & Raid", checked: false },
            ];
            setBriefing(prev => ({
                ...prev,
                outline: defaultOutline
            }));
        }
    }, []);

    const toggleSection = (section: keyof typeof sectionVisible, value: boolean) => {
        setSectionVisible(prev => {
            const next = { ...prev, [section]: value };

            if (typeof window !== "undefined") {
                const layoutState = {
                    "section-streaming": next.streaming,
                    "section-activity": next.activity,
                    "section-gift": next.gift,
                    "section-chat": next.chat,
                    "card-yt": next.cardYt,
                    "card-tw": next.cardTw,
                    "card-tt": next.cardTt,
                    "section-arrivals": (next as any).arrivals,
                    "section-summary": (next as any).summary,
                };
                localStorage.setItem("dashboardLayout", JSON.stringify(layoutState));
            }

            return next;
        });
    }

    const syncConfigsFromDb = async () => {
        const key = privateKey || (typeof window !== "undefined" ? (readStoredDockKey(true)) : null);
        if (!key) {
            gooeyToast.error("Private key belum ada, verifikasi terlebih dahulu");
            return;
        }
        try {
            const { data: all } = await (supabase as any).rpc("get_all_by_private_key", { p_key: key });
            if (all && !all.error) {
                if (all.obs_config) {
                    const raw = (all.obs_config as any).password || "";
                    let dec = "";
                    if (raw) dec = isEncrypted(raw) ? await decrypt(raw, key).catch(() => "") : raw;
                    if (isEncrypted(raw) && !dec) {
                        // decrypt gagal -> jangan overwrite password local
                        setObsConfig((prev: any) => ({ ...prev, address: (all.obs_config as any).address, port: (all.obs_config as any).port, autoConnect: (all.obs_config as any).auto_connect }));
                    } else {
                        const finalPass = dec || (!isEncrypted(raw) ? raw : "");
                        const obsFromDb = { address: (all.obs_config as any).address, port: (all.obs_config as any).port, password: finalPass, autoConnect: (all.obs_config as any).auto_connect };
                        setObsConfig(obsFromDb as any);
                        localStorage.setItem("obs-config", JSON.stringify(obsFromDb));
                    }
                }
                if (all.tiktok_config) {
                    const t = { username: all.tiktok_config.username || "", autoConnect: all.tiktok_config.auto_connect };
                    setTiktokConfig(t as any);
                    localStorage.setItem("tiktok-config", JSON.stringify(t));
                }
                if (all.streamerbot_config) {
                    const rawSb = (all.streamerbot_config as any).password || "";
                    let decSb = "";
                    if (rawSb) decSb = isEncrypted(rawSb) ? await decrypt(rawSb, key).catch(() => "") : rawSb;
                    if (isEncrypted(rawSb) && !decSb) {
                        setSbConfig((prev: any) => ({ ...prev, address: (all.streamerbot_config as any).address, port: (all.streamerbot_config as any).port, endpoint: (all.streamerbot_config as any).endpoint, autoConnect: (all.streamerbot_config as any).auto_connect }));
                    } else {
                        const finalPassSb = decSb || (!isEncrypted(rawSb) ? rawSb : "");
                        const sbFromDb = { address: (all.streamerbot_config as any).address, port: (all.streamerbot_config as any).port, endpoint: (all.streamerbot_config as any).endpoint, password: finalPassSb, autoConnect: (all.streamerbot_config as any).auto_connect };
                        setSbConfig(sbFromDb as any);
                        localStorage.setItem("sb-config", JSON.stringify(sbFromDb));
                    }
                }
                gooeyToast.success("Config disinkron dari database");
            } else {
                gooeyToast.error("Gagal sync: private key tidak valid atau belum ada config");
            }
        } catch (e: any) {
            gooeyToast.error("Gagal sync: " + (e.message || String(e)));
        }
    };

    const rejectObsRelayPending = (message: string) => {
        for (const [, pending] of obsRelayPendingRef.current) {
            clearTimeout(pending.timeout);
            pollSocketRef.current?.emit("obs-response", {
                requesterId: pending.requesterId,
                requestId: pending.requestId,
                error: message,
            });
        }
        obsRelayPendingRef.current.clear();
    };

    const disconnectOBS = () => {
        obsManualDisconnectRef.current = true;
        obsConfigDirtyRef.current = true;
        pollSocketRef.current?.emit("obs-host-unregister", { privateKey: privateKey || readStoredDockKey() || '' });
        obsRelayRoomRef.current = "";
        rejectObsRelayPending("OBS diputus dari dock host.");
        if (obsReconnectTimerRef.current) {
            clearTimeout(obsReconnectTimerRef.current);
            obsReconnectTimerRef.current = null;
        }
        if (obsPollIntervalRef.current) {
            clearInterval(obsPollIntervalRef.current);
            obsPollIntervalRef.current = null;
        }
        if (obsSocketRef.current) {
            try {
                obsSocketRef.current.onclose = null;
                obsSocketRef.current.close();
            } catch (error) {
                console.warn("OBS close warning:", error);
            }
        }
        setStatus(prev => ({ ...prev, obsStatus: "DISCONNECTED", recordTime: "00:00:00", streamTime: "00:00:00" }));
    }

    const reconnectOBS = () => {
        obsManualDisconnectRef.current = false;
        obsConfigDirtyRef.current = false;
        pollSocketRef.current?.emit("obs-host-unregister", { privateKey: privateKey || readStoredDockKey() || '' });
        obsRelayRoomRef.current = "";
        rejectObsRelayPending("OBS sedang menyambung ulang di dock host.");
        if (obsReconnectTimerRef.current) {
            clearTimeout(obsReconnectTimerRef.current);
            obsReconnectTimerRef.current = null;
        }
        if (obsSocketRef.current) {
            try {
                obsSocketRef.current.onclose = null;
                obsSocketRef.current.close();
            } catch (error) {
                console.warn("OBS reconnect close warning:", error);
            }
        }

        obsAutoSigRef.current = `${obsConfig.address}|${obsConfig.port}|${obsConfig.password}`;
        const socket = new WebSocket(`ws://${obsConfig.address}:${obsConfig.port}`);
        obsSocketRef.current = socket;

        socket.onopen = () => {
            setStatus(prev => ({ ...prev, obsStatus: "CONNECTED" }));
        };

        socket.onmessage = async (event) => {
            try {
                const data = JSON.parse(event.data);

                if (data.op === 0) {
                    const { authentication, rpcVersion } = data.d ?? {};
                    const authPayload: Record<string, unknown> = { op: 1, d: { rpcVersion, eventSubscriptions: (1 << 0) | (1 << 2) | (1 << 4) | (1 << 6) | (1 << 7) } };

                    if (authentication) {
                        const password = obsConfig.password ?? "";
                        const pHash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(password + authentication.salt));
                        const pHashB64 = btoa(String.fromCharCode(...new Uint8Array(pHash)));
                        const aHash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pHashB64 + authentication.challenge));
                        const aHashB64 = btoa(String.fromCharCode(...new Uint8Array(aHash)));
                        (authPayload.d as Record<string, unknown>).authentication = aHashB64;
                    }

                    socket.send(JSON.stringify(authPayload));
                }

                if (data.op === 2) {
                    setStatus(prev => ({ ...prev, obsStatus: "CONNECTED" }));
                    // Penanda onboarding: OBS benar-benar terautentikasi (bukan cuma config disimpan).
                    try { localStorage.setItem("keluno:obs-connected", "1"); } catch { }
                    // Daftarkan dock ini sebagai host OBS untuk halaman /obs-controller.
                    const relayRoom = privateKey || readStoredDockKey() || '';
                    obsRelayRoomRef.current = relayRoom;
                    pollSocketRef.current?.emit("obs-host-register", { privateKey: relayRoom });
                    // Automation: ambil daftar scene + kabari backend bahwa OBS online.
                    socket.send(JSON.stringify({ op: 6, d: { requestType: "GetSceneList", requestId: "automation_scenes" } }));
                    sendAutomationHostCaps();
                    socket.send(JSON.stringify({ op: 6, d: { requestType: "GetVideoSettings", requestId: "get_fps" } }));
                    socket.send(JSON.stringify({ op: 6, d: { requestType: "GetStudioModeEnabled", requestId: "get_studio_mode" } }));
                    socket.send(JSON.stringify({ op: 6, d: { requestType: "GetVirtualCamStatus", requestId: "get_virtual_cam" } }));
                    socket.send(JSON.stringify({ op: 6, d: { requestType: "GetReplayBufferStatus", requestId: "get_replay_buffer" } }));
                    socket.send(JSON.stringify({ op: 6, d: { requestType: "GetStreamStatus", requestId: "get_stream_status" } }));
                    socket.send(JSON.stringify({ op: 6, d: { requestType: "GetRecordStatus", requestId: "get_record_status" } }));
                    if (obsPollIntervalRef.current) clearInterval(obsPollIntervalRef.current);
                    obsPollIntervalRef.current = setInterval(() => {
                        if (socket.readyState === WebSocket.OPEN) {
                            socket.send(JSON.stringify({ op: 6, d: { requestType: "GetStreamStatus", requestId: "get_stream_status" } }));
                            socket.send(JSON.stringify({ op: 6, d: { requestType: "GetRecordStatus", requestId: "get_record_status" } }));
                            socket.send(JSON.stringify({ op: 6, d: { requestType: "GetVirtualCamStatus", requestId: "get_virtual_cam" } }));
                            socket.send(JSON.stringify({ op: 6, d: { requestType: "GetReplayBufferStatus", requestId: "get_replay_buffer" } }));
                            socket.send(JSON.stringify({ op: 6, d: { requestType: "GetStats", requestId: "poll_stats" } }));
                        }
                    }, 1000);
                }

                if (data.op === 5) {
                    const eventType = data.d?.eventType;
                    const eventData = data.d?.eventData ?? {};
                    // Teruskan event OBS ke /obs-controller lewat backend.
                    pollSocketRef.current?.emit("obs-event", {
                        privateKey: privateKey || readStoredDockKey() || '',
                        event: data.d,
                    });

                    // Daftar scene berubah (tambah/hapus/rename) - perbarui dropdown Automation.
                    if (eventType === "SceneListChanged") {
                        try {
                            socket.send(JSON.stringify({ op: 6, d: { requestType: "GetSceneList", requestId: "automation_scenes" } }));
                        } catch { }
                    }

                    if (eventType === "StreamStateChanged") {
                        const isLive = !!eventData.outputActive;
                        setStatus(prev => ({
                            ...prev,
                            streamStatus: isLive ? "LIVE" : "STOPPED",
                            streamTime: isLive ? prev.streamTime : "00:00:00",
                            bitrate: isLive ? prev.bitrate : "0 kbps",
                            obsStatus: "CONNECTED",
                        }));
                        if (!isLive) {
                            prevStreamBytesRef.current = null;
                            prevStreamBytesTimeRef.current = 0;
                            setStreamChartData(Array.from({ length: 8 }, () => ({ value: 0 })));
                        }
                    }

                    if (eventType === "RecordStateChanged") {
                        setStatus(prev => ({
                            ...prev,
                            recordStatus: eventData.outputActive ? "RECORDING" : "STOPPED",
                            recordTime: eventData.outputActive ? prev.recordTime : "00:00:00",
                            obsStatus: "CONNECTED",
                        }));
                    }

                    if (eventType === "StudioModeStateChanged") {
                        setStatus(prev => ({ ...prev, obsStudioMode: !!eventData.studioModeEnabled, obsStatus: "CONNECTED" }));
                    }

                    if (eventType === "VirtualCamStateChanged") {
                        setStatus(prev => ({ ...prev, virtualCamStatus: eventData.outputState === "OBS_WEBSOCKET_OUTPUT_STARTED" ? "STARTED" : "STOPPED", obsStatus: "CONNECTED" }));
                    }

                    if (eventType === "ReplayBufferStateChanged") {
                        setStatus(prev => ({ ...prev, replayBufferStatus: eventData.outputActive ? "STARTED" : "STOPPED", obsStatus: "CONNECTED" }));
                    }
                }

                if (data.op === 7) {
                    const requestId = data.d?.requestId;
                    const responseData = data.d?.responseData ?? {};

                    // Request dari /obs-controller (relay): balas ke backend.
                    const relayPending = requestId ? obsRelayPendingRef.current.get(requestId) : undefined;
                    if (relayPending) {
                        clearTimeout(relayPending.timeout);
                        obsRelayPendingRef.current.delete(requestId);
                        const ok = data.d?.requestStatus?.code === 100;
                        pollSocketRef.current?.emit("obs-response", {
                            requesterId: relayPending.requesterId,
                            requestId: relayPending.requestId,
                            response: ok ? responseData : undefined,
                            error: ok ? undefined : (data.d?.requestStatus?.comment || "OBS request gagal"),
                        });
                    }

                    // Request Automation host: selesaikan promise runAutomationAction.
                    const autoObsPending = requestId ? automationObsPendingRef.current.get(requestId) : undefined;
                    if (autoObsPending) {
                        clearTimeout(autoObsPending.timeout);
                        automationObsPendingRef.current.delete(requestId);
                        const ok = data.d?.requestStatus?.code === 100;
                        autoObsPending.resolve({
                            ok,
                            data: responseData,
                            error: ok ? undefined : (data.d?.requestStatus?.comment || "OBS request gagal"),
                        });
                    }

                    // ===== Automation: daftar scene, source per scene, filter, input audio =====
                    if (requestId === "automation_scenes" && Array.isArray(responseData.scenes)) {
                        const scenes: string[] = responseData.scenes
                            .map((sc: any) => String(sc?.sceneName || ""))
                            .filter((name: string) => !!name)
                            .slice(0, 200);
                        automationScenesRef.current = scenes;
                        const gen = ++automationCapsGenRef.current;
                        automationSourcesRef.current = [];
                        automationFiltersRef.current = [];
                        automationFiltersGenRef.current = -1;
                        automationFilterQueueRef.current = [];
                        automationFiltersPendingRef.current = 0;
                        sendAutomationHostCaps();
                        const queue = scenes.slice(0, 20);
                        automationSceneQueueRef.current = queue;
                        automationItemsPendingRef.current = queue.length;
                        const w = obsSocketRef.current;
                        if (w && w.readyState === WebSocket.OPEN) {
                            queue.forEach((sceneName, idx) => {
                                try {
                                    w.send(JSON.stringify({ op: 6, d: { requestType: "GetSceneItemList", requestData: { sceneName }, requestId: `automation_items_${gen}_${idx}` } }));
                                } catch { }
                            });
                        }
                        if (queue.length === 0) requestAutomationFilters(gen);
                    } else if (requestId === "automation_inputs" && Array.isArray(responseData.inputs)) {
                        const seen = new Set<string>();
                        const names: string[] = [];
                        for (const inp of responseData.inputs) {
                            const name = String(inp?.inputName || "").trim();
                            if (!name || seen.has(name)) continue;
                            seen.add(name);
                            names.push(name);
                            if (names.length >= 200) break;
                        }
                        automationAudioInputsRef.current = names;
                        sendAutomationHostCaps();
                        const gen = automationCapsGenRef.current;
                        // Input audio bisa punya filter juga; kalau filter sudah sempat diambil tanpa input, ambil ulang.
                        if (automationFiltersGenRef.current === gen && automationItemsPendingRef.current === 0) {
                            requestAutomationFilters(gen, true);
                        } else {
                            requestAutomationFilters(gen);
                        }
                    } else if (typeof requestId === "string" && /^automation_items_\d+_\d+$/.test(requestId)) {
                        const m = requestId.match(/^automation_items_(\d+)_(\d+)$/);
                        const gen = m ? Number(m[1]) : -1;
                        const idx = m ? Number(m[2]) : -1;
                        if (gen === automationCapsGenRef.current) {
                            const sceneName = automationSceneQueueRef.current[idx] || "";
                            const items = Array.isArray(responseData.sceneItems) ? responseData.sceneItems : [];
                            for (const it of items) {
                                const name = String(it?.sourceName || "").trim();
                                if (!name || !sceneName || name === sceneName) continue;
                                if (automationSourcesRef.current.some((s) => s.scene === sceneName && s.name === name)) continue;
                                if (automationSourcesRef.current.length >= 800) break;
                                automationSourcesRef.current.push({ scene: sceneName, name });
                            }
                            automationItemsPendingRef.current = Math.max(0, automationItemsPendingRef.current - 1);
                            sendAutomationHostCaps();
                            if (automationItemsPendingRef.current === 0) requestAutomationFilters(gen);
                        }
                    } else if (typeof requestId === "string" && /^automation_filters_\d+_\d+$/.test(requestId)) {
                        const m = requestId.match(/^automation_filters_(\d+)_(\d+)$/);
                        const gen = m ? Number(m[1]) : -1;
                        const idx = m ? Number(m[2]) : -1;
                        if (gen === automationCapsGenRef.current) {
                            const sourceName = automationFilterQueueRef.current[idx] || "";
                            const filters = Array.isArray(responseData.filters) ? responseData.filters : [];
                            for (const f of filters) {
                                const name = String(f?.filterName || "").trim();
                                if (!name || !sourceName) continue;
                                if (automationFiltersRef.current.some((x) => x.source === sourceName && x.name === name)) continue;
                                if (automationFiltersRef.current.length >= 1200) break;
                                automationFiltersRef.current.push({ source: sourceName, name });
                            }
                            automationFiltersPendingRef.current = Math.max(0, automationFiltersPendingRef.current - 1);
                            if (automationFiltersPendingRef.current === 0) sendAutomationHostCaps();
                        }
                    }

                    if (requestId === "get_fps" && responseData.fpsNumerator && responseData.fpsDenominator) {
                        const fps = responseData.fpsNumerator / responseData.fpsDenominator;
                        setStatus(prev => ({ ...prev, obsFps: String(Math.round(fps)), obsStatus: "CONNECTED" }));
                    }

                    if (requestId === "poll_stats") {
                        setStatus(prev => ({
                            ...prev,
                            cpuUsage: `${(responseData.cpuUsage ?? 0).toFixed(1)}%`,
                            obsFps: String(Math.round(responseData.activeFps ?? 0)),
                            obsMem: `${Math.round(responseData.memoryUsage ?? 0)}MB`,
                            obsStatus: "CONNECTED",
                        }));
                    }

                    if (requestId === "poll_stream_status" && responseData.outputBytes !== undefined) {
                        const currentBytes = Number(responseData.outputBytes);
                        const now = Date.now();
                        let kbpsNum: number;
                        let kbps: string;
                        if (prevStreamBytesRef.current === null) {
                            kbpsNum = 0;
                            kbps = "0 kbps";
                        } else {
                            let delta = currentBytes - (prevStreamBytesRef.current ?? 0);
                            if (delta < 0) delta = currentBytes;
                            const elapsed = Math.max(0.5, (now - prevStreamBytesTimeRef.current) / 1000);
                            kbpsNum = Math.max(0, Math.round((delta * 8 / elapsed) / 1000));
                            kbps = `${kbpsNum} kbps`;
                        }
                        prevStreamBytesRef.current = currentBytes;
                        prevStreamBytesTimeRef.current = now;
                        setStatus(prev => ({ ...prev, bitrate: kbps, obsStatus: "CONNECTED" }));
                        setStreamChartData(prev => {
                            const next = [...prev, { value: kbpsNum }];
                            return next.length > 8 ? next.slice(-8) : next;
                        });
                    }

                    if (requestId === "poll_record_status") {
                        const statusText = responseData.outputActive ? "RECORDING" : "STOPPED";
                        setStatus(prev => ({ ...prev, recordStatus: statusText, obsStatus: "CONNECTED" }));
                    }

                    if (requestId === "get_stream_status") {
                        const timecode = (responseData.outputTimecode as string | undefined) || "";
                        const active = !!responseData.outputActive;
                        const time = active && timecode ? timecode.slice(0, 8) : "00:00:00";
                        let kbps: string | undefined;
                        let kbpsNum: number | null = null;
                        if (responseData.outputBytes !== undefined) {
                            const currentBytes = Number(responseData.outputBytes);
                            const now = Date.now();
                            if (!active) {
                                kbps = "0 kbps";
                                kbpsNum = 0;
                                prevStreamBytesRef.current = null;
                                prevStreamBytesTimeRef.current = 0;
                            } else if (prevStreamBytesRef.current === null) {
                                // first sample after start -> 0 until next delta
                                kbps = "0 kbps";
                                kbpsNum = 0;
                                prevStreamBytesRef.current = currentBytes;
                                prevStreamBytesTimeRef.current = now;
                            } else {
                                const prevBytes = prevStreamBytesRef.current;
                                const prevTime = prevStreamBytesTimeRef.current;
                                let delta = currentBytes - prevBytes;
                                if (delta < 0) delta = currentBytes; // stream restarted
                                const elapsed = Math.max(0.5, (now - prevTime) / 1000);
                                const bitsPerSec = (delta * 8) / elapsed;
                                const calcKbps = Math.max(0, Math.round(bitsPerSec / 1000));
                                kbps = `${calcKbps} kbps`;
                                kbpsNum = calcKbps;
                                prevStreamBytesRef.current = currentBytes;
                                prevStreamBytesTimeRef.current = now;
                            }
                        } else if (!active) {
                            kbps = "0 kbps";
                            kbpsNum = 0;
                            prevStreamBytesRef.current = null;
                        }
                        setStatus(prev => ({
                            ...prev,
                            streamTime: time,
                            streamStatus: active ? "LIVE" : "STOPPED",
                            ...(kbps !== undefined ? { bitrate: kbps } : {}),
                            obsStatus: "CONNECTED",
                        }));
                        // Kirim durasi OBS ke overlay (room private key yang sama)
                        // supaya jam di Stream Bar identik dengan yang di dock.
                        // Hanya saat status live berubah + resync tiap 30 dtk;
                        // overlay menghitung detiknya sendiri di antara update.
                        {
                            const last = lastStreamTimeEmitRef.current;
                            const nowMs = Date.now();
                            if (active !== last.active || (active && nowMs - last.at >= 30000)) {
                                const parts = timecode.split(":").map(Number);
                                const tcSeconds = parts.length >= 3 && parts.every(Number.isFinite)
                                    ? parts[0] * 3600 + parts[1] * 60 + Math.floor(parts[2])
                                    : 0;
                                const durationMs = Number(responseData.outputDuration);
                                const seconds = active
                                    ? Math.max(0, Math.floor((Number.isFinite(durationMs) && durationMs > 0 ? durationMs : tcSeconds * 1000) / 1000))
                                    : 0;
                                last.active = active;
                                last.at = nowMs;
                                last.seconds = seconds;
                                pollSocketRef.current?.emit("stream-time", {
                                    privateKey: privateKey || readStoredDockKey() || '',
                                    active,
                                    seconds,
                                });
                            }
                        }
                        if (kbpsNum !== null) {
                            const chartVal = kbpsNum;
                            setStreamChartData(prev => {
                                const next = [...prev, { value: chartVal }];
                                return next.length > 8 ? next.slice(-8) : next;
                            });
                        } else if (!active) {
                            setStreamChartData(prev => {
                                const next = [...prev, { value: 0 }];
                                return next.length > 8 ? next.slice(-8) : next;
                            });
                        }
                    }

                    if (requestId === "get_record_status") {
                        const timecode = (responseData.outputTimecode as string | undefined) || "";
                        const active = !!responseData.outputActive;
                        const time = active && timecode ? timecode.slice(0, 8) : "00:00:00";
                        setStatus(prev => ({
                            ...prev,
                            recordTime: time,
                            recordStatus: active ? "RECORDING" : "STOPPED",
                            obsStatus: "CONNECTED",
                        }));
                    }

                    if (requestId === "get_studio_mode") {
                        setStatus(prev => ({ ...prev, obsStudioMode: !!responseData.studioModeEnabled, obsStatus: "CONNECTED" }));
                    }

                    if (requestId === "toggle_studio" && responseData.studioModeEnabled !== undefined) {
                        setStatus(prev => ({ ...prev, obsStudioMode: !!responseData.studioModeEnabled }));
                    }

                    if (requestId === "get_virtual_cam") {
                        const active = !!(responseData.outputActive ?? responseData.outputState === "OBS_WEBSOCKET_OUTPUT_STARTED");
                        setStatus(prev => ({ ...prev, virtualCamStatus: active ? "STARTED" : "STOPPED", obsStatus: "CONNECTED" }));
                    }

                    if (requestId === "get_replay_buffer") {
                        setStatus(prev => ({ ...prev, replayBufferStatus: responseData.outputActive ? "STARTED" : "STOPPED", obsStatus: "CONNECTED" }));
                    }

                    if (requestId === "toggle_virtual_cam") {
                        const active = !!(responseData.outputActive ?? responseData.outputState === "OBS_WEBSOCKET_OUTPUT_STARTED");
                        setStatus(prev => ({ ...prev, virtualCamStatus: active ? "STARTED" : "STOPPED" }));
                    }

                    if (requestId === "toggle_replay_buffer") {
                        const active = !!responseData.outputActive;
                        setStatus(prev => ({ ...prev, replayBufferStatus: active ? "STARTED" : "STOPPED" }));
                    }
                    if (data.d?.requestStatus?.code === 100) {
                        const errMsg = data.d?.requestStatus?.comment || "OBS request gagal";
                        // if (requestId.startsWith("toggle_")) gooeyToast.error(errMsg);
                    }
                }
            } catch (error) {
                console.error("OBS socket parse error:", error);
            }
        };

        socket.onerror = () => {
            if (obsPollIntervalRef.current) {
                clearInterval(obsPollIntervalRef.current);
                obsPollIntervalRef.current = null;
            }
            setStatus(prev => ({ ...prev, obsStatus: "ERROR" }));
        };

        socket.onclose = () => {
            if (obsRelayRoomRef.current) {
                pollSocketRef.current?.emit("obs-host-unregister", { privateKey: obsRelayRoomRef.current });
                obsRelayRoomRef.current = "";
            }
            rejectObsRelayPending("Koneksi OBS di dock host terputus.");
            // Tandai OBS offline untuk halaman /automation.
            try { sendAutomationHostCaps(); } catch { }
            if (obsPollIntervalRef.current) {
                clearInterval(obsPollIntervalRef.current);
                obsPollIntervalRef.current = null;
            }
            if (obsManualDisconnectRef.current || obsConfigDirtyRef.current) {
                obsManualDisconnectRef.current = false;
                setStatus(prev => ({ ...prev, obsStatus: "DISCONNECTED" }));
                return;
            }

            setStatus(prev => ({ ...prev, obsStatus: "DISCONNECTED" }));
            obsReconnectTimerRef.current = setTimeout(() => reconnectOBS(), 3000);
        };
    }

    const disconnectSB = () => {
        sbManualDisconnectRef.current = true;
        sbConfigDirtyRef.current = true;
        if (sbReconnectTimerRef.current) {
            clearTimeout(sbReconnectTimerRef.current);
            sbReconnectTimerRef.current = null;
        }
        if (sbSocketRef.current) {
            try {
                sbSocketRef.current.onclose = null;
                sbSocketRef.current.close();
            } catch (error) {
                console.warn("SB close warning:", error);
            }
        }
        setStatus(prev => ({ ...prev, sbotStatus: "DISCONNECTED" }));
        // Putus dari Streamer.bot = status live tidak lagi terkonfirmasi.
        setYoutubeLive(false);
        setTwitchLive(false);
    }

    const reconnectSB = () => {
        sbManualDisconnectRef.current = false;
        sbConfigDirtyRef.current = false;
        // Status live harus dikonfirmasi ulang dari event setelah (re)connect;
        // jangan bawa badge LIVE lama saat Streamer.bot reconnect.
        setYoutubeLive(false);
        setTwitchLive(false);
        if (sbReconnectTimerRef.current) {
            clearTimeout(sbReconnectTimerRef.current);
            sbReconnectTimerRef.current = null;
        }
        if (sbSocketRef.current) {
            try {
                sbSocketRef.current.onclose = null;
                sbSocketRef.current.close();
            } catch (error) {
                console.warn("SB reconnect close warning:", error);
            }
        }

        const endpoint = sbConfig.endpoint || "streamerbot";
        sbAutoSigRef.current = `${sbConfig.address}|${sbConfig.port}|${sbConfig.endpoint}|${sbConfig.password}`;
        const socket = new WebSocket(`ws://${sbConfig.address}:${sbConfig.port}/${endpoint}`);
        sbSocketRef.current = socket;
        let sbInitSent = false;
        let sbInitFallback: ReturnType<typeof setTimeout> | null = null;

        const sendSbInit = () => {
            if (sbInitSent) return;
            sbInitSent = true;
            if (sbInitFallback) {
                clearTimeout(sbInitFallback);
                sbInitFallback = null;
            }
            if (socket.readyState !== WebSocket.OPEN) return;
            setStatus(prev => ({ ...prev, sbotStatus: "CONNECTED" }));
            socket.send(JSON.stringify({
                request: "Subscribe",
                id: "dock",
                events: {
                    Twitch: ["ChatMessage", "Follow", "StreamOnline", "StreamOffline", "Cheer", "Sub", "ReSub", "GiftSub", "GiftBomb", "GiftPaidUpgrade", "PrimePaidUpgrade", "RewardRedemption", "PresentViewers"],
                    YouTube: ["Message", "BroadcastStarted", "BroadcastUpdated", "BroadcastEnded", "BroadcastAdded", "BroadcastMonitoringStarted", "BroadcastMonitoringEnded", "StatisticsUpdated", "PresentViewers", "SuperChat", "SuperSticker", "NewSponsor", "MembershipGift", "GiftMembershipReceived", "MemberMileStone", "NewSubscriber"],
                    Kick: ["ChatMessage", "Follow", "StreamOnline", "StreamOffline", "Subscription", "Resubscription", "GiftSubscription", "MassGiftSubscription", "ChannelUpdate", "PresentViewers"],
                },
            }));
            // Verifikasi akun YouTube terhubung di Streamer.bot + ambil viewer aktif awal.
            // Response-nya ditangani di onmessage (id dock-broadcaster / dock-viewers).
            try {
                socket.send(JSON.stringify({ request: "GetBroadcaster", id: "dock-broadcaster" }));
                socket.send(JSON.stringify({ request: "GetActiveViewers", id: "dock-viewers" }));
            } catch { }
            // Automation: ambil daftar Action Streamer.bot untuk dropdown + update status host.
            try {
                socket.send(JSON.stringify({ request: "GetActions", id: "automation-actions" }));
            } catch { }
            sendAutomationHostCaps();
            // Kirim aksi donasi yang sempat tertahan saat Streamer.bot belum tersambung.
            try {
                const now = Date.now();
                const pending = sbPendingDonationActionsRef.current.filter((p) => now - p.at < 60000);
                sbPendingDonationActionsRef.current = [];
                for (const p of pending) {
                    socket.send(JSON.stringify({
                        request: "DoAction",
                        action: { name: p.action },
                        args: p.args,
                        id: `ttp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    }));
                }
                if (pending.length > 0) {
                    gooeyToast.success(`${pending.length} aksi donasi Streamer.bot dikirim setelah tersambung.`);
                }
            } catch { }
        };

        socket.onopen = () => {
            setStatus(prev => ({ ...prev, sbotStatus: "CONNECTING" }));
            // Streamer.bot >= 0.2.5 mengirim Hello + info auth setelah open.
            // Tunggu Hello sebentar; jika versi lama tidak mengirim Hello, fallback init.
            sbInitFallback = setTimeout(() => {
                if (socket.readyState === WebSocket.OPEN) sendSbInit();
            }, 1500);
        };

        socket.onmessage = (event) => {
            try {
                const payload = JSON.parse(event.data);

                // --- Hello + Authenticate (Streamer.bot >= 0.2.5) ---
                // Subscribe sebenarnya tidak wajib auth (hanya SendMessage), tetapi
                // dokumen auth tetap dijalankan bila server memintanya agar konsisten.
                if (payload.request === "Hello" || (payload.authentication?.salt && payload.authentication?.challenge)) {
                    const auth = payload.authentication;
                    if (auth?.salt && auth?.challenge) {
                        // Beri waktu Authenticate selesai sebelum fallback Subscribe;
                        // jika tidak, Subscribe bisa dikirim sebelum auth (flaky).
                        if (sbInitFallback) clearTimeout(sbInitFallback);
                        sbInitFallback = setTimeout(() => {
                            if (!sbInitSent && socket.readyState === WebSocket.OPEN) sendSbInit();
                        }, 3000);
                        void (async () => {
                            try {
                                const secret = await sha256Base64(`${sbConfig.password ?? ""}${auth.salt}`);
                                const authentication = await sha256Base64(`${secret}${auth.challenge}`);
                                if (socket.readyState === WebSocket.OPEN) {
                                    socket.send(JSON.stringify({
                                        request: "Authenticate",
                                        id: "dock-auth",
                                        authentication,
                                    }));
                                }
                            } catch (e) {
                                console.warn("SB auth compute failed:", e);
                                sendSbInit();
                            }
                        })();
                    } else {
                        sendSbInit();
                    }
                    return;
                }
                if (payload.id === "dock-auth") {
                    const ok = String(payload.status || "").toLowerCase() === "ok";
                    if (!ok) {
                        console.warn("[SB] Authenticate gagal:", payload);
                        addSystemLog("⚠️ [SB] Autentikasi gagal — cek password WebSocket Streamer.bot", "error");
                    }
                    sendSbInit();
                    return;
                }

                // --- Automation: balasan DoAction & daftar Action Streamer.bot ---
                const autoSbId = payload?.id ? String(payload.id) : "";
                if (autoSbId && automationSbPendingRef.current.has(autoSbId)) {
                    const pending = automationSbPendingRef.current.get(autoSbId);
                    if (pending) {
                        clearTimeout(pending.timeout);
                        automationSbPendingRef.current.delete(autoSbId);
                        const ok = String(payload.status || "").toLowerCase() === "ok";
                        pending.resolve({
                            ok,
                            error: ok ? undefined : String(payload.message || payload.error || "Streamer.bot menolak aksi."),
                        });
                    }
                    return;
                }
                if (autoSbId === "automation-actions") {
                    if (payload.status === "ok" && Array.isArray(payload.actions)) {
                        automationSbActionsRef.current = payload.actions
                            .map((a: any) => ({ id: String(a?.id || ""), name: String(a?.name || "") }))
                            .filter((a: { name: string }) => !!a.name)
                            .slice(0, 500);
                        sendAutomationHostCaps();
                    }
                    return;
                }

                if (payload.id === "dock") {
                    if (String(payload.status || "").toLowerCase() !== "ok") {
                        console.warn("[SB] Subscribe gagal:", payload);
                        addSystemLog(`⚠️ [SB] Subscribe event gagal: ${payload.message || payload.error || payload.status || "unknown"}`, "error");
                    }
                    return;
                }

                // --- Response GetBroadcaster: tandai apakah YouTube terhubung di Streamer.bot ---
                if (payload.id === "dock-broadcaster" && payload.status === "ok") {
                    const connected: string[] = Array.isArray(payload.connected) ? payload.connected.map((s: any) => String(s).toLowerCase()) : [];
                    const hasYt = connected.includes("youtube") || !!payload.platforms?.youtube;
                    setSbYoutubeConnected(hasYt);
                    if (!hasYt) setYoutubeLive(false);
                    if (!hasYt) addSystemLog("⚠️ [SB] Akun YouTube belum terhubung di Streamer.bot (Settings → Platforms → YouTube)", "error");
                    else addSystemLog("✅ [SB] YouTube terhubung - chart menunggu event StatisticsUpdated", "success");
                    return;
                }

                // --- Response GetActiveViewers: seed awal chart YouTube/Twitch/Kick ---
                if (payload.id === "dock-viewers" && payload.status === "ok" && Array.isArray(payload.viewers)) {
                    const ytCount = payload.viewers.filter((v: any) => String(v?.type || "").toLowerCase() === "youtube").length;
                    const twCount = payload.viewers.filter((v: any) => String(v?.type || "").toLowerCase() === "twitch").length;
                    const kickCount = payload.viewers.filter((v: any) => String(v?.type || "").toLowerCase() === "kick").length;
                    if (ytCount > 0) {
                        trackSessionViewers("youtube", ytCount);
                        setYoutubeViewerCountSB(ytCount);
                        // JANGAN set youtubeLive dari daftar Active Viewers: daftar ini
                        // bisa berisi penonton dari sesi/stream sebelumnya, sehingga badge
                        // YouTube nyangkut "LIVE" padahal stream sudah berakhir.
                        setYoutubeChartData(prev => { const next = [...prev, { value: ytCount }]; return next.length > 20 ? next.slice(-20) : next; });
                        setYoutubeLastUpdate(new Date().toLocaleTimeString());
                    }
                    if (twCount > 0) {
                        trackSessionViewers("twitch", twCount);
                        setTwitchViewerCountSB(twCount);
                        setTwitchChartData(prev => { const next = [...prev, { value: twCount }]; return next.length > 20 ? next.slice(-20) : next; });
                    }
                    if (kickCount > 0) {
                        trackSessionViewers("kick", kickCount);
                        setKickViewerCountSB(kickCount);
                    }
                    return;
                }

                if (payload.event) {
                    const platform = payload.event.source?.toLowerCase?.() ?? "";
                    const type = payload.event.type;
                    const data = payload.data ?? payload.event.data ?? {};

                    const pushYoutubeViewers = (v: number) => {
                        const n = Math.max(0, Number(v) || 0);
                        trackSessionViewers("youtube", n);
                        setYoutubeViewerCountSB(n);
                        setYoutubeChartData(prev => { const next = [...prev, { value: n }]; return next.length > 20 ? next.slice(-20) : next; });
                        setYoutubeLastUpdate(new Date().toLocaleTimeString());
                        emitSbBridge("sb-viewers", { privateKey: getTimerRoom(), platform: "youtube", viewers: n });
                    };

                    // Status broadcast YouTube (jika ada di payload): "live" / "upcoming" / "completed".
                    // Payload event YouTube Streamer.bot membungkus data di `broadcast` (schema
                    // BroadcastStarted/Updated/Added/Ended), sedangkan StatisticsUpdated juga
                    // punya field statistik flat di root.
                    const ytStatus = String((data as any)?.broadcast?.status ?? (data as any)?.status ?? "").toLowerCase();
                    const ytBroadcastEnded = ["completed", "ended", "offline"].includes(ytStatus);

                    if (["StreamOnline", "BroadcastStarted", "BroadcastUpdated", "BroadcastAdded", "BroadcastMonitoringStarted", "StatisticsUpdated", "PresentViewers"].includes(type)) {
                        // Platform live flags untuk card YouTube/Twitch.
                        // Hanya event yang benar-benar menandakan siaran berlangsung
                        // (bukan BroadcastAdded/Updated/MonitoringStarted untuk jadwal/upcoming).
                        const ytLiveEvent =
                            type === "BroadcastStarted" ||
                            type === "StatisticsUpdated" ||
                            type === "PresentViewers" ||
                            (["BroadcastUpdated", "BroadcastAdded", "BroadcastMonitoringStarted"].includes(type) && ytStatus === "live");
                        const platformLiveEvent =
                            platform === "youtube"
                                ? ytLiveEvent && !ytBroadcastEnded
                                : platform === "twitch" || platform === "kick"
                                    ? ["StreamOnline", "PresentViewers"].includes(type)
                                    : type === "StreamOnline";
                        if (platformLiveEvent) {
                            setStatus(prev => ({
                                ...prev,
                                sbotStatus: "CONNECTED",
                                streamStatus: "LIVE",
                            }));
                        } else if (platform && ["youtube", "twitch", "kick"].includes(platform)) {
                            setStatus(prev => ({ ...prev, sbotStatus: "CONNECTED" }));
                        }
                        if (platform === "youtube" && ytLiveEvent && !ytBroadcastEnded) {
                            setYoutubeLive(true);
                            setSbYoutubeConnected(true);
                        }
                        if (platform === "youtube" && ytBroadcastEnded) {
                            setYoutubeLive(false);
                            setYoutubeViewerCountSB(0);
                        }
                        if (platform === "twitch" && ["StreamOnline", "PresentViewers"].includes(type)) {
                            setTwitchLive(true);
                        }

                        // Auto-log highlight hari ini (YouTube via StreamerBot BroadcastStarted, Twitch/Kick StreamOnline)
                        // Docs: https://docs.streamer.bot/api/websocket → YouTube BroadcastStarted = {broadcast:{id,title,...}}, Twitch StreamOnline = {title,userName,...}
                        if (platform === "youtube" && type === "BroadcastStarted") {
                            const b: any = (data as any).broadcast || data;
                            const vid = b.id || b.broadcastId || "";
                            const title = b.title || `YouTube Live ${vid}`.trim() || "YouTube Live";
                            const thumb = vid ? `https://img.youtube.com/vi/${vid}/hqdefault.jpg` : null;
                            const url = vid ? `https://www.youtube.com/watch?v=${vid}` : null;
                            enqueueHighlightLog("youtube", title, thumb, url, "streamerbot", { broadcast: b, platform: "youtube" });
                        }
                        if (platform === "twitch" && type === "StreamOnline") {
                            const tTitle = (data as any).title || `Twitch Live ${(data as any).userName || ""}`.trim() || "Twitch Live";
                            const tThumb = (data as any).thumbnailUrl || null;
                            const tUrl = (data as any).url || null;
                            enqueueHighlightLog("twitch", tTitle, tThumb, tUrl, "streamerbot", { data, platform: "twitch" });
                        }
                        if (platform === "kick" && type === "StreamOnline") {
                            const kTitle = (data as any).title || `Kick Live ${(data as any).userName || ""}`.trim() || "Kick Live";
                            enqueueHighlightLog("kick", kTitle, null, null, "streamerbot", { data, platform: "kick" });
                        }

                        // YouTube StatisticsUpdated: payload FLAT -> { concurrentViewers, likeCount, viewCount, ... }
                        // (lihat docs.streamer.bot/api/websocket/events/youtube/statistics-updated)
                        if (platform === "youtube" && type === "StatisticsUpdated") {
                            const rawV = (data as any).concurrentViewers ?? (data as any).viewerCount ?? (data as any).viewers;
                            if (rawV !== undefined && rawV !== null) pushYoutubeViewers(Number(rawV));
                            const rawLike = (data as any).likeCount;
                            if (rawLike !== undefined && rawLike !== null && !Number.isNaN(Number(rawLike))) setYoutubeLikeCount(Number(rawLike));
                            const rawView = (data as any).viewCount;
                            if (rawView !== undefined && rawView !== null && !Number.isNaN(Number(rawView))) {
                                const views = Number(rawView);
                                setYoutubeViewCount(views);
                                // viewCount YouTube adalah akumulasi penonton siaran ini.
                                trackSessionViewers("youtube", views);
                            }
                            // walau concurrentViewers 0, tetap update timestamp agar user tahu event jalan
                            setYoutubeLastUpdate(new Date().toLocaleTimeString());
                        }

                        // Fallback lama: beberapa versi kirim concurrentViewers di event lain
                        if (platform === "youtube" && type !== "StatisticsUpdated" && (data as any).concurrentViewers !== undefined) {
                            pushYoutubeViewers(Number((data as any).concurrentViewers));
                        }

                        if (type === "PresentViewers") {
                            // Twitch: data.viewers = array user; YouTube: array / count / concurrentViewers
                            const raw = (data as any).viewers;
                            const listLen = Array.isArray(raw) ? raw.length : undefined;
                            const countRaw = listLen ?? (data as any).concurrentViewers ?? (data as any).viewerCount ?? (typeof raw === "number" ? raw : NaN);
                            const count = Number(countRaw);
                            if (!Number.isNaN(count)) {
                                if (platform === "youtube") {
                                    pushYoutubeViewers(count);
                                } else if (platform === "twitch") {
                                    trackSessionViewers("twitch", count);
                                    setTwitchViewerCountSB(count);
                                    setTwitchChartData(prev => { const next = [...prev, { value: count }]; return next.length > 20 ? next.slice(-20) : next; });
                                    setTwitchLive(true);
                                    emitSbBridge("sb-viewers", { privateKey: getTimerRoom(), platform: "twitch", viewers: count });
                                } else {
                                    // Kick (dan platform lain) - simpan juga lokal agar total penonton realtime ikut terhitung.
                                    if (platform === "kick") {
                                        trackSessionViewers("kick", count);
                                        setKickViewerCountSB(count);
                                    }
                                    emitSbBridge("sb-viewers", { privateKey: getTimerRoom(), platform: platform || "twitch", viewers: count });
                                }
                            }
                        }

                        if (platform === "twitch" && data?.title) {
                            console.log("Twitch stream title:", data.title);
                        }
                    }

                    if (["StreamOffline", "BroadcastEnded", "BroadcastMonitoringEnded"].includes(type)) {
                        if (platform === "youtube" || platform === "twitch" || platform === "kick") {
                            flushSessionViewers(platform);
                        }
                        setStatus(prev => ({
                            ...prev,
                            sbotStatus: "CONNECTED",
                            streamStatus: "STOPPED",
                        }));
                        // BroadcastEnded / BroadcastMonitoringEnded adalah event YouTube
                        // (kadang source tidak terbaca "youtube"), jadi matikan LIVE tanpa
                        // bergantung pada nilai platform.
                        if (type === "BroadcastEnded" || type === "BroadcastMonitoringEnded" || (platform === "youtube" && type === "StreamOffline")) {
                            setYoutubeLive(false);
                            setYoutubeViewerCountSB(0);
                            setYoutubeChartData(prev => { const next = [...prev, { value: 0 }]; return next.length > 20 ? next.slice(-20) : next; });
                            setYoutubeLastUpdate(new Date().toLocaleTimeString());
                        }
                        if (platform === "twitch" && type === "StreamOffline") {
                            setTwitchLive(false);
                            setTwitchViewerCountSB(0);
                        }
                        if (platform === "kick" && type === "StreamOffline") {
                            setKickViewerCountSB(0);
                        }
                    }

                    if (["ChatMessage", "Message"].includes(type)) {
                        // Twitch ChatMessage: { user: {login,name,role,badges,color,subscribed,...}, text: "..." }
                        // YouTube Message:   { message: "string", user: {name,login,profileImageUrl,isOwner,isModerator,isSponsor,isVerified} }
                        const rawMsg: any = (data as any).message ?? (data as any).text ?? (data as any).comment;
                        const message = typeof rawMsg === "string" ? rawMsg
                            : (rawMsg?.text || rawMsg?.message || (data as any).text || (data as any).comment || "");
                        const sbUser: any = (data as any).user || (rawMsg && typeof rawMsg === "object" ? rawMsg.user : null) || {};
                        const user = rawMsg?.username || sbUser?.name || sbUser?.login || (data as any).userName || "User";
                        const userId = sbUser?.id || sbUser?.login || user;
                        const avatar = sbUser?.profileImageUrl || sbUser?.avatar || null;
                        const pf = (platform === "youtube" || platform === "kick" ? platform : "twitch") as ChatMessage["platform"];
                        if (!message) {
                            console.warn("[SB] Chat event tanpa teks (format tidak dikenal):", { platform, type, data });
                            return;
                        }
                        // Role/mod/sub + warna akun dari payload Streamer.bot
                        let badges: ChatBadge[] | undefined;
                        let color: string | undefined;
                        if (pf === "twitch") {
                            const meta = parseTwitchChatMeta(sbUser);
                            badges = meta.badges;
                            color = meta.color;
                        } else if (pf === "youtube") {
                            badges = parseYoutubeChatMeta(sbUser).badges;
                        }
                        // Emote: Twitch {Name, ImageUrl} / YouTube {name, imageUrl}
                        const rawEmotes: any[] = Array.isArray((data as any).emotes) ? (data as any).emotes : [];
                        const emotes = rawEmotes
                            .map((e: any) => ({ name: String(e?.Name ?? e?.name ?? ""), imageUrl: String(e?.ImageUrl ?? e?.imageUrl ?? "") }))
                            .filter((e) => e.name && e.imageUrl);
                        // tampil lokal + broadcast ke server agar overlay/widget kebagian
                        const finalColor = color || ((pf === "youtube" || pf === "twitch") ? chatColorFor(user) : undefined);
                        handleIncomingMessage(user, message, pf, avatar, emotes, { badges, color: finalColor });
                        emitSbBridge("sb-chat", {
                            privateKey: getTimerRoom(),
                            uniqueId: String(userId).toLowerCase().replace(/\s/g, "_"),
                            nickname: user,
                            comment: message,
                            profilePictureUrl: avatar,
                            platform: pf,
                            badges: badges && badges.length > 0 ? badges : undefined,
                            color: finalColor,
                            emotes: emotes.length > 0 ? emotes : undefined,
                        });
                    }

                    // Follow + subscribe (nama event persis docs Streamer.bot).
                    // Twitch: Follow/Sub/ReSub/GiftPaidUpgrade/PrimePaidUpgrade
                    // YouTube: NewSponsor/MembershipGift/GiftMembershipReceived/MemberMileStone/NewSubscriber
                    // Kick: Follow/Subscription/Resubscription
                    if (["Follow", "Sub", "ReSub", "GiftPaidUpgrade", "PrimePaidUpgrade", "NewSponsor", "MembershipGift", "GiftMembershipReceived", "MemberMileStone", "NewSubscriber", "Subscription", "Resubscription"].includes(type)) {
                        const user = data.user?.name || data.userName || data.user?.login || "User";
                        const avatar = data.user?.profileImageUrl || data.user?.avatar || null;
                        const pf = (platform === "youtube" || platform === "kick" ? platform : "twitch") as ChatMessage["platform"];
                        const subCount = (data as any).count ?? (data as any).total ?? 0;
                        const subMonths = (data as any).cumulativeMonths ?? (data as any).durationMonths ?? (data as any).duration_months ?? (data as any).months ?? 0;
                        const subTier = (data as any).subTier ?? (data as any).sub_tier ?? (data as any).tier ?? (data as any).subscriptionTier ?? "";
                        const tl = type.toLowerCase();
                        const detail = tl === "membershipgift" && Number(subCount) > 0 ? ` gift ${subCount}x` : (["resub", "resubscription", "membermilestone"].includes(tl) && Number(subMonths) > 0 ? ` ${subMonths} bln` : (subTier ? ` ${subTier}` : ""));
                        addActivityLog(`➕ ${user} ${tl === "follow" ? "mengikuti" : "subscribe"} (${type}${detail})`, pf);
                        bumpSessionStat(tl === "follow" ? "follows" : "subs", 1);
                        addSystemLog(`➕ [SB ${type?.toUpperCase()}] ${user}${detail}`, "success");
                        emitSbBridge("sb-event", {
                            privateKey: getTimerRoom(),
                            eventType: type,
                            uniqueId: String(user).toLowerCase().replace(/\s/g, "_"),
                            nickname: user,
                            profilePictureUrl: avatar,
                            platform: pf,
                            count: Number(subCount) || 0,
                            months: Number(subMonths) || 0,
                            tier: String(subTier || ""),
                        });
                    }

                    if (["Cheer", "GiftSub", "GiftBomb", "GiftSubscription", "MassGiftSubscription", "RewardRedemption", "SuperChat", "SuperSticker"].includes(type)) {
                        const user = data.user?.name || data.userName || data.user?.login || "User";
                        const avatar = data.user?.profileImageUrl || data.user?.avatar || null;
                        const amount = data.bits ?? data.amount ?? data.displayString ?? data.tier ?? "";
                        const giftCount = Number((data as any).totalGifts ?? (data as any).count ?? (data as any).repeatCount ?? 1) || 1;
                        const text = amount ? `${type}: ${amount}` : (giftCount > 1 ? `${type} ×${giftCount}` : type);
                        addGiftLog(user, text, platform || "twitch", { amount: String(amount), giftName: type, avatar: avatar || undefined });
                        bumpSessionStat("gifts", giftCount);
                        addSystemLog(`🎁 [GIFT ${platform}] ${user}: ${text}`, "info");
                        emitSbBridge("sb-event", {
                            privateKey: getTimerRoom(),
                            eventType: type,
                            uniqueId: String(user).toLowerCase().replace(/\s/g, "_"),
                            nickname: user,
                            profilePictureUrl: avatar,
                            platform: platform || "twitch",
                            giftName: text,
                            repeatCount: giftCount,
                        });
                    }
                }
            } catch (error) {
                console.error("SB socket parse error:", error);
            }
        };

        socket.onerror = () => {
            setStatus(prev => ({ ...prev, sbotStatus: "ERROR" }));
        };

        socket.onclose = () => {
            if (sbManualDisconnectRef.current || sbConfigDirtyRef.current) {
                sbManualDisconnectRef.current = false;
                setStatus(prev => ({ ...prev, sbotStatus: "DISCONNECTED" }));
                setYoutubeLive(false);
                setTwitchLive(false);
                try { sendAutomationHostCaps(); } catch { }
                return;
            }

            setStatus(prev => ({ ...prev, sbotStatus: "DISCONNECTED" }));
            // Tanpa koneksi Streamer.bot, status live tidak bisa dianggap valid.
            setYoutubeLive(false);
            setTwitchLive(false);
            try { sendAutomationHostCaps(); } catch { }
            sbReconnectTimerRef.current = setTimeout(() => reconnectSB(), 3000);
        };
    }

    // Cleanup semua koneksi saat halaman ditutup / unmount.
    useEffect(() => {
        return () => {
            if (sbReconnectTimerRef.current) {
                clearTimeout(sbReconnectTimerRef.current);
            }
            if (sbSocketRef.current) {
                sbSocketRef.current.close();
            }
            if (obsReconnectTimerRef.current) {
                clearTimeout(obsReconnectTimerRef.current);
            }
            if (obsPollIntervalRef.current) {
                clearInterval(obsPollIntervalRef.current);
                obsPollIntervalRef.current = null;
            }
            if (obsSocketRef.current) {
                obsSocketRef.current.close();
            }
            if (tkHighlightTimerRef.current) {
                clearTimeout(tkHighlightTimerRef.current);
                tkHighlightTimerRef.current = null;
            }
            for (const t of Object.values(sessionViewsTimerRef.current)) {
                if (t) clearTimeout(t);
            }
            sessionViewsTimerRef.current = {};
            if (tkSocketRef.current) {
                tkSocketRef.current.close();
            }
            // Reset signature agar StrictMode remount / buka ulang tetap auto-connect.
            sbAutoSigRef.current = "";
            obsAutoSigRef.current = "";
            tkAutoSigRef.current = "";
        };
    }, []);

    // Auto-connect Streamer.bot: jalan saat private key terverifikasi dan config
    // siap (localStorage maupun hasil fetch DB yang datang setelah mount).
    // Sebelumnya deps [] + flag initial membuat auto-connect tidak pernah terjadi
    // bila config DB/autoConnect baru tiba setelah render pertama.
    useEffect(() => {
        if (!privateKeyVerified || !sbConfig.autoConnect) return;
        if (sbManualDisconnectRef.current || sbConfigDirtyRef.current) return;
        const sig = `${sbConfig.address}|${sbConfig.port}|${sbConfig.endpoint}|${sbConfig.password}`;
        const sbAlive = () => !!sbSocketRef.current && (sbSocketRef.current.readyState === WebSocket.OPEN || sbSocketRef.current.readyState === WebSocket.CONNECTING);
        if (sbAutoSigRef.current === sig && sbAlive()) return;
        const timer = setTimeout(() => {
            if (!privateKeyVerified || !sbConfig.autoConnect) return;
            if (sbManualDisconnectRef.current || sbConfigDirtyRef.current) return;
            if (sbAutoSigRef.current === sig && sbAlive()) return;
            reconnectSB();
        }, 300);
        return () => clearTimeout(timer);
    }, [privateKeyVerified, sbConfig.autoConnect, sbConfig.address, sbConfig.port, sbConfig.endpoint, sbConfig.password]);

    useEffect(() => {
        if (!obsConfig.autoConnect) return;
        if (obsManualDisconnectRef.current || obsConfigDirtyRef.current) return;
        const sig = `${obsConfig.address}|${obsConfig.port}|${obsConfig.password}`;
        const obsAlive = () => !!obsSocketRef.current && (obsSocketRef.current.readyState === WebSocket.OPEN || obsSocketRef.current.readyState === WebSocket.CONNECTING);
        if (obsAutoSigRef.current === sig && obsAlive()) return;
        const timer = setTimeout(() => {
            if (!obsConfig.autoConnect) return;
            if (obsManualDisconnectRef.current || obsConfigDirtyRef.current) return;
            if (obsAutoSigRef.current === sig && obsAlive()) return;
            reconnectOBS();
        }, 300);
        return () => clearTimeout(timer);
    }, [obsConfig.autoConnect, obsConfig.address, obsConfig.port, obsConfig.password]);

    useEffect(() => {
        const username = tiktokConfig.username.trim();
        if (!privateKeyVerified || !username || !tiktokConfig.autoConnect) return;
        if (tkManualDisconnectRef.current) return;
        const sig = username.toLowerCase();
        const tkAlive = () => !!tkSocketRef.current?.connected;
        if (tkAutoSigRef.current === sig && tkAlive()) return;
        const timer = setTimeout(() => {
            if (tkManualDisconnectRef.current) return;
            if (tkAutoSigRef.current === sig && tkAlive()) return;
            connectTikTok();
        }, 500);
        return () => clearTimeout(timer);
    }, [privateKeyVerified, tiktokConfig.autoConnect, tiktokConfig.username]);


    return (
        <div className="dock-page h-screen bg-[#0a0a0a] p-3 max-w-[100vw] overflow-x-hidden flex flex-col">
            {!privateKeyVerified ? (
                <div className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-[#161616] border border-white/10 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
                        <div className="px-6 py-5 border-b border-white/5 bg-gradient-to-r from-blue-900/15 via-transparent to-cyan-900/10">
                            <h2 className="text-white font-black uppercase text-[13px] tracking-wide">Akses Dock Butuh Private Key</h2>
                            <p className="text-gray-500 text-[10px] mt-1">Private key sebagai <span className="text-cyan-400 font-bold">bypass tanpa login</span> - bisa fetch semua konfigurasi & data. Isolasi websocket per user.</p>
                        </div>
                        <div className="p-6 space-y-4">
                            {privateKey && (
                                <div className="bg-black/30 border border-white/10 rounded-xl p-3 space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[8px] font-black tracking-widest uppercase text-gray-500">Private Key Kamu</span>
                                        <button onClick={handleCopyPrivateKey} className="px-2 py-1 btn-secondary border rounded text-[9px] font-black uppercase ">Copy</button>
                                    </div>
                                    <code className="block text-[10px] break-all text-cyan-400 font-mono-custom bg-white/5 p-2 rounded border border-white/5">{privateKey}</code>
                                    <button onClick={handleRegeneratePrivateKey} className="text-[10px] font-bold text-red-400 hover:text-red-300">Regenerate private key</button>
                                    <button onClick={handleCopyKelunoUrl} className="block w-full h-9 rounded-xl btn-secondary font-black text-[10px] uppercase tracking-widest">Copy URL Dock OBS</button>
                                    <p className="text-[9px] text-gray-500 leading-relaxed">Paste ke OBS → View → Docks → Custom Browser Docks. URL berisi <code className="text-cyan-400">?key=</code> agar key tidak hilang saat OBS dibuka ulang.</p>
                                </div>
                            )}
                            <div>
                                <label className="block text-[8px] font-black tracking-widest uppercase text-gray-400 mb-1.5">Tempel Private Key</label>
                                <input type="text" value={privateKeyInput} onChange={(e) => setPrivateKeyInput(e.target.value)} placeholder="64-char hex..." className="w-full h-10 px-3 bg-white/5 border border-white/10 rounded-xl text-[11px] font-mono-custom text-white placeholder:text-gray-600 focus:outline-none focus:border-cyan-500/50" />
                            </div>
                            {privateKeyError && <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-[11px] font-bold px-3 py-2 rounded-lg">{privateKeyError}</div>}
                            <button onClick={handleVerifyPrivateKey} className="w-full h-10 rounded-xl btn-primary font-black text-[11px] uppercase tracking-widest">Verifikasi & Masuk Dock</button>
                            <button onClick={async () => { try { localStorage.removeItem("dock_private_key"); } catch { } await logoutToLogin(supabase); }} className="w-full h-8 rounded-xl btn-secondary border font-black text-[10px] uppercase tracking-widest">Logout</button>
                        </div>
                    </div>
                </div>
            ) : null}
            <header className="relative z-30 w-full max-w-[100vw] flex-none h-14 bg-[#121212] border-b border-white/5 flex items-center justify-between px-6 font-bold overflow-visible">
                <div className="flex items-center gap-4">
                    {(() => {
                        const isObsOk = status.obsStatus === "CONNECTED";
                        const isSbotOk = status.sbotStatus === "CONNECTED";
                        const isTiktokOk = tiktokStatus === "CONNECTED";
                        const allConnected = isObsOk && isSbotOk && isTiktokOk;
                        const noneConnected = !isObsOk && !isSbotOk && !isTiktokOk;
                        const dotClass = allConnected ? "bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]" : noneConnected ? "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)]" : "bg-yellow-500 shadow-[0_0_8px_rgba(234,179,8,0.5)]";
                        return (
                            <div className="relative group flex items-center gap-2 border-r border-white/10 pr-4 cursor-pointer">
                                <span className={`w-3 h-3 rounded-full shrink-0 ${dotClass}`}></span>
                                <span className="hidden sm:inline text-[9px] font-black uppercase tracking-widest text-gray-400 group-hover:text-white transition-colors">{allConnected ? "Connected" : noneConnected ? "Disconnected" : "Partial"}</span>
                                <div className="absolute left-0 top-full mt-2 hidden group-hover:block z-50 min-w-[200px] bg-[#1a1a1a] border border-white/10 rounded-xl shadow-2xl shadow-black/50 p-2">
                                    <div className="space-y-1">
                                        <div className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-white/5">
                                            <div className="flex items-center gap-2">
                                                <Image src="/assets/logo/obs.png" alt="OBS" width={14} height={14} className="dark:invert" />
                                                <span className="text-[10px] font-bold text-white">OBS</span>
                                            </div>
                                            <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${isObsOk ? "bg-green-500/20 text-green-400" : status.obsStatus === "SIMULATED" ? "bg-yellow-500/20 text-yellow-400" : "bg-red-500/20 text-red-400"}`}>{status.obsStatus}</span>
                                        </div>
                                        <div className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-white/5">
                                            <div className="flex items-center gap-2">
                                                <Image src="/assets/logo/sbot.png" alt="SBOT" width={14} height={14} className={`${isSbotOk ? "" : "grayscale opacity-60"}`} />
                                                <span className="text-[10px] font-bold text-white">SBOT</span>
                                            </div>
                                            <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${isSbotOk ? "bg-green-500/20 text-green-400" : status.sbotStatus === "SIMULATED" ? "bg-yellow-500/20 text-yellow-400" : "bg-red-500/20 text-red-400"}`}>{status.sbotStatus}</span>
                                        </div>
                                        <div className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-white/5">
                                            <div className="flex items-center gap-2">
                                                <Image src="/assets/logo/tik-tok.png" alt="TIKTOK" width={14} height={14} className="dark:invert" />
                                                <span className="text-[10px] font-bold text-white">TIKTOK</span>
                                            </div>
                                            <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${isTiktokOk ? "bg-green-500/20 text-green-400" : tiktokStatus === "CONNECTING" ? "bg-yellow-500/20 text-yellow-400" : "bg-red-500/20 text-red-400"}`}>{tiktokStatus}</span>
                                        </div>
                                        <div className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-white/5">
                                            <div className="flex items-center gap-2">
                                                <Terminal className="w-3.5 h-3.5 text-gray-400" />
                                                <span className="text-[10px] font-bold text-white">SERVER</span>
                                            </div>
                                            <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${serverConnected ? "bg-green-500/20 text-green-400" : "bg-red-500/20 text-red-400"}`}>{serverConnected ? "CONNECTED" : "DISCONNECTED"}</span>
                                        </div>
                                        <div className="border-t border-white/5 mt-1 pt-1 px-2">
                                            <span className="text-[8px] font-bold text-gray-500 uppercase">{allConnected ? "✓ Semua terhubung" : noneConnected ? "✗ Tidak ada yang terhubung" : "◐ Sebagian terhubung"}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        );
                    })()}

                    <div className="flex items-center gap-2">
                        {/* <button onClick={toggleSimulation} className={`${headerControlClass}`}>
                            <UserCog className="w-3 h-3" />
                            Simulasi
                        </button> */}
                        <button
                            onClick={toggleStudioMode}
                            aria-pressed={status.obsStudioMode}
                            title={status.obsStudioMode ? "Studio Mode Aktif" : "Studio Mode Nonaktif"}
                            className={`${headerControlClass} ${status.obsStudioMode ? "active" : ""}`}>
                            <Monitor className="w-3 h-3" />
                            Studio Mode
                        </button>
                        <button
                            onClick={triggerTransition}
                            disabled={!status.obsStudioMode}
                            title={!status.obsStudioMode ? "Aktifkan Studio Mode dulu" : "Jalankan Transition"}
                            className={`${headerControlClass} ${status.obsStudioMode ? "" : "opacity-50 cursor-not-allowed"} ${status.obsStudioMode ? "active" : ""}`}>
                            <MoveRight className="w-3 h-3" />
                            Transition
                        </button>
                        <button
                            onClick={toggleVirtualCam}
                            title={status.virtualCamStatus === "STARTED" ? "Virtual Camera Aktif" : "Virtual Camera Off"}
                            className={`${headerControlClass} ${status.virtualCamStatus === "STARTED" ? "active" : ""}`}>
                            <Video className="w-3 h-3" />
                            Virtual Cam
                        </button>
                        <button
                            onClick={toggleReplayBuffer}
                            title={status.replayBufferStatus === "STARTED" ? "Replay Buffer Aktif" : "Replay Buffer Off"}
                            className={`${headerControlClass} ${status.replayBufferStatus === "STARTED" ? "active" : ""}`}>
                            <Radio className="w-3 h-3" />
                            Replay Buffer
                        </button>
                    </div>
                </div>

                <div className="flex items-center gap-4">
                    <div className="relative z-40 inline-block text-left">
                        <button
                            onClick={() => setDropdownOpen({ ...dropdownOpen, streamTools: !dropdownOpen.streamTools })}
                            className={`${headerControlClass}`}>
                            <ToolCase className="w-3 h-3" />
                            Stream Tools
                            <ChevronDown className="w-3 h-3" />
                        </button>

                        <div className={`absolute right-0 top-full mt-2 w-48 origin-top-right rounded-xl bg-[#161616] border border-white/10 shadow-2xl shadow-black/50 ring-1 ring-black ring-opacity-5 focus:outline-none z-[200] transform transition-all duration-200 ${dropdownOpen.streamTools ? "block opacity-100 scale-100" : "hidden opacity-0 scale-95"}`} role="menu" aria-orientation="vertical" aria-labelledby="menu-button" tabIndex={-1}>
                            <div className="py-1">
                                <button onClick={() => {
                                    setLayout({ ...layout, updateTitle: true })
                                    setDropdownOpen({ ...dropdownOpen, streamTools: false })
                                }} className="group flex items-center gap-2 w-full px-4 py-2 text-[10px] font-bold uppercase hover:bg-white/5 transition-colors">
                                    <PenLine className="w-4 h-4" />
                                    Update Title
                                </button>
                                <button onClick={() => {
                                    setLayout({ ...layout, createPoll: true })
                                    setDropdownOpen({ ...dropdownOpen, streamTools: false })
                                }} className="group flex items-center gap-2 w-full px-4 py-2 text-[10px] font-bold uppercase hover:bg-white/5 transition-colors">
                                    <BarChart2 className="w-4 h-4" />
                                    Create Poll
                                </button>
                                {/* <button onClick={() => {
                                    setLayout({ ...layout, createTask: true })
                                    setDropdownOpen({ ...dropdownOpen, streamTools: false })
                                }} className="group flex items-center gap-2 w-full px-4 py-2 text-[10px] font-bold uppercase hover:bg-white/5 transition-colors">
                                    <ListChecks className="w-4 h-4" />
                                    Create Task
                                </button> */}
                            </div>
                        </div>
                    </div>
                    <div className="flex gap-4 text-gray-400 font-mono-custom text-[9px] border-l border-white/10 pl-4">
                        <span>CPU: <span className="text-white">{status.cpuUsage}</span></span>
                        <span>FPS: <span className="text-white">{status.obsFps}</span></span>
                        <span>MEM: <span className="text-white">{status.obsMem}</span></span>
                    </div>
                    <button onClick={reloadPage} className="p-2 hover:bg-white/5 rounded-full transition-colors">
                        <RefreshCcw className="w-4 h-4" />
                    </button>
                </div>
            </header>

            <main className="flex-1 flex p-4 gap-4 overflow-hidden min-h-0">
                <div className="flex-1 flex flex-col gap-4">
                    {sectionVisible.streaming && (
                        <div className="grid grid-cols-2 gap-3 flex-none">
                            <div className="stat-card border-l-4 border-l-gray-600 cursor-pointer py-2 px-2.5" onClick={toggleStream}>
                                <div className="flex justify-between items-start relative z-10">
                                    <div>
                                        <h3 className="text-gray-500 text-[8px] font-black uppercase mb-0.5">Streaming</h3>
                                        <div className={`flex items-center gap-1.5 text-[13px] font-black font-mono-custom ${status.streamStatus === "STOPPED" ? "text-gray-700" : "text-red-700"}`}>
                                            <span>{status.streamStatus === "STOPPED" ? "NOT STREAMING" : "STREAMING"}</span>
                                        </div>
                                    </div>
                                    <div className="flex flex-col gap-0.5">
                                        <div className="text-right">
                                            <div className="text-[7px] text-gray-500 font-bold uppercase">Time</div>
                                            <span className="font-mono-custom text-[15px] leading-none">{status.streamTime}</span>
                                        </div>
                                        <div className="flex gap-3">
                                            <div className="text-right">
                                                <div className="text-[7px] text-gray-500 font-bold uppercase">Dropped</div>
                                                <div className="font-mono-custom text-[9px]">0</div>
                                            </div>
                                            <div className="text-right">
                                                <div className="text-[7px] text-gray-500 font-bold uppercase">Bitrate</div>
                                                <div className="font-mono-custom text-[9px]">{status.bitrate ?? "0 kbps"}</div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                                <div className="h-10 w-full -mt-6 relative">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <AreaChart data={streamChartData} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
                                            <defs>
                                                <linearGradient id="stream-fill" x1="0" x2="0" y1="0" y2="1">
                                                    <stop offset="0%" stopColor="#60a5fa" stopOpacity={0.7} />
                                                    <stop offset="100%" stopColor="#60a5fa" stopOpacity={0.05} />
                                                </linearGradient>
                                            </defs>
                                            <Area type="monotone" dataKey="value" stroke="#60a5fa" fill="url(#stream-fill)" strokeWidth={2} isAnimationActive={false} />
                                        </AreaChart>
                                    </ResponsiveContainer>
                                </div>
                            </div>
                            <div className="stat-card border-l-4 border-l-gray-600 cursor-pointer py-2 px-2.5" onClick={toggleRecord}>
                                <div className="flex justify-between items-start">
                                    <div>
                                        <h3 className="text-gray-500 text-[8px] font-black uppercase mb-0.5">Recording</h3>
                                        <div className={`flex items-center gap-1.5 text-[13px] font-black font-mono-custom ${status.recordStatus === "STOPPED" ? "text-gray-500" : "text-red-500"}`}>
                                            <span>{status.recordStatus === "STOPPED" ? "IDLE" : "RECORDING"}</span>
                                        </div>
                                    </div>
                                    <div className="flex flex-col gap-0.5">
                                        <div className="text-right">
                                            <div className="text-[7px] text-gray-500 font-bold uppercase">Time</div>
                                            <span className="font-mono-custom text-[15px] leading-none text-white">{status.recordTime}</span>
                                        </div>
                                        <div className="text-right">
                                            <div className="text-[7px] text-gray-500 font-bold uppercase">Disk Space</div>
                                            <div className="font-mono-custom text-[9px]">{status.diskSpace ?? "200 GB"}</div>
                                        </div>
                                    </div>
                                </div>
                                {/* <div className="mt-1.5 h-6 w-full">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <AreaChart data={recordingChartData} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
                                            <defs>
                                                <linearGradient id="record-fill" x1="0" x2="0" y1="0" y2="1">
                                                    <stop offset="0%" stopColor="#a78bfa" stopOpacity={0.7} />
                                                    <stop offset="100%" stopColor="#a78bfa" stopOpacity={0.06} />
                                                </linearGradient>
                                            </defs>
                                            <Area type="monotone" dataKey="value" stroke="#a78bfa" fill="url(#record-fill)" strokeWidth={2} isAnimationActive={false} />
                                        </AreaChart>
                                    </ResponsiveContainer>
                                </div> */}
                            </div>
                        </div>
                    )}

                    <div className="flex flex-col lg:flex-row gap-4">
                        {sectionVisible.activity && (
                            <div className="bg-[#161616] border border-white/5 rounded-xl p-4 flex flex-col gap-3 flex-1 min-w-0">
                                <h3 className="text-blue-400 text-[9px] font-black uppercase flex items-center gap-2">
                                    <Zap className="w-3 h-3" /> Aktivitas Terbaru
                                </h3>
                                <div className="space-y-2 text-[11px] overflow-y-auto custom-scrollbar max-h-37.5 pr-2">
                                    {activityLogs.length === 0 ? (
                                        <div className="text-gray-500 italic">Menunggu aktivitas...</div>
                                    ) : (
                                        activityLogs.map(log => {
                                            const logoSrc = log.platform === "twitch" ? "/assets/logo/twitch.png" : log.platform === "tiktok" ? "/assets/logo/tik-tok.png" : "/assets/logo/youtube.png";
                                            return (
                                                <div key={log.id} className="flex items-center gap-2 text-gray-300 bg-white/5 px-2 py-1.5 rounded border border-white/5 animate-in fade-in">
                                                    <span className="text-gray-500 text-[10px] font-mono-custom">{log.time}</span>
                                                    <Image src={logoSrc} alt={log.platform || ""} width={12} height={12} className="w-3 h-3 object-contain dark:invert" />
                                                    {/* <span className={`text-[9px] font-black uppercase px-1 py-0.5 rounded ${log.platform === "tiktok" ? "bg-[#FE2C55]/20 text-[#FE2C55]" : log.platform === "youtube" ? "bg-red-500/20 text-red-400" : "bg-purple-500/20 text-purple-400"}`}>{log.platform}</span> */}
                                                    <span className="flex-1 truncate">{log.text}</span>
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                            </div>
                        )}
                        {sectionVisible.gift && (
                            <div className="bg-[#161616] border border-white/5 rounded-xl p-4 flex flex-col gap-3 flex-1 min-w-0">
                                <h3 className="text-pink-400 text-[9px] font-black uppercase flex items-center gap-2">
                                    <Share2 className="w-3 h-3" /> Gift &amp; Superchat
                                </h3>
                                <div className="space-y-2 text-[11px] overflow-y-auto custom-scrollbar max-h-37.5 pr-2">
                                    {giftLogs.length === 0 ? (
                                        <div className="text-gray-500 italic">Belum ada gift / superchat...</div>
                                    ) : (
                                        giftLogs.map(log => {
                                            const _v = (log.platform || '').toLowerCase();
                                            const logoSrc = _v === 'twitch' ? "/assets/logo/twitch.png" : _v === 'tiktok' ? "/assets/logo/tik-tok.png" : _v === 'youtube' ? "/assets/logo/youtube.png" : _v === 'tiptap' ? "/assets/logo/tiptap.ico" : _v === 'saweria' ? "/assets/logo/saweria.png" : _v === 'trakteer' ? "/assets/logo/trakteer.png" : _v === 'bagibagi' ? "/assets/logo/bagibagi.png" : _v === 'socialbuzz' ? "/assets/logo/sociabuzz.png" : _v === 'tako' ? "/assets/logo/tako.png" : _v === 'sibagi' ? "/assets/logo/sibagi.webp" : "/assets/logo/tik-tok.png";
                                            return (
                                                <div key={log.id} className="flex items-start gap-2 text-gray-200 bg-gradient-to-r from-pink-500/10 to-purple-500/10 px-2 py-1.5 rounded border border-pink-500/20 animate-in fade-in">
                                                    <span className="text-gray-500 text-[10px] font-mono-custom shrink-0 mt-0.5">{log.time}</span>
                                                    <Image src={logoSrc} alt={log.platform} width={14} height={14} className="w-3.5 h-3.5 object-contain dark:invert shrink-0 mt-0.5" />
                                                    <span className="font-black text-white text-[10px] truncate shrink-0 max-w-[80px]">{log.user}</span>
                                                    <span className="flex-1 min-w-0 break-words whitespace-normal text-gray-300 leading-snug">{log.text}</span>
                                                    {log.count ? <span className="text-pink-400 font-black text-[10px] shrink-0 mt-0.5">x{log.count}</span> : null}
                                                    {log.amount ? <span className="text-yellow-400 font-bold text-[10px] shrink-0 mt-0.5 break-words">{log.amount}</span> : null}
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                            </div>
                        )}
                    </div>

                    {sectionVisible.chat && (
                        <div className="flex-1 bg-black/30 border border-white/5 rounded-xl overflow-hidden flex flex-col">
                            <div className="px-3 py-2.5 border-b border-white/5 bg-white/5 flex items-center gap-3">
                                <div className="flex items-center gap-2 shrink-0">
                                    <MessageSquare className="w-4 h-4 text-green-400" />
                                    <h3 className="text-gray-200 text-[9px] font-black uppercase whitespace-nowrap">Live Stream Chat</h3>
                                </div>
                                <div className="flex-1 flex items-center gap-2 justify-end min-w-0">
                                    <div className="relative flex-1 max-w-[260px]">
                                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-500" />
                                        <input
                                            type="text"
                                            value={chatSearch}
                                            onChange={(e) => setChatSearch(e.target.value)}
                                            placeholder="Cari chat..."
                                            className="w-full h-8 pl-8 pr-7 bg-black/30 border border-white/10 rounded-full text-[11px] text-white placeholder:text-gray-500 focus:outline-none focus:border-white/20 focus:bg-black/40"
                                        />
                                        {chatSearch && (
                                            <button onClick={() => setChatSearch("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-white">
                                                <X className="w-3 h-3" />
                                            </button>
                                        )}
                                    </div>
                                    <span className="text-[8px] font-mono-custom text-gray-500 shrink-0">{filteredChatMessages.length}/{chatMessages.length}</span>
                                    <button
                                        onClick={() => setAutoPinChat(v => !v)}
                                        className={`shrink-0 relative p-1.5 rounded transition-colors ${autoPinChat ? "text-yellow-300 bg-yellow-500/15 hover:bg-yellow-500/25" : "text-gray-500 hover:text-white hover:bg-white/10"}`}
                                        title={autoPinChat ? `Auto Pin Chat: ON (rotasi ${autoPinInterval >= 60 ? `${Math.round(autoPinInterval / 60)} mnt` : `${autoPinInterval} dtk`}), klik untuk mematikan` : "Auto Pin Chat: OFF, klik untuk mengaktifkan"}
                                        aria-label="Toggle auto pin chat"
                                        aria-pressed={autoPinChat}
                                    >
                                        <Pin className="w-3.5 h-3.5" />
                                        {autoPinChat && <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-yellow-400 shadow" />}
                                    </button>
                                    {autoPinChat && (
                                        <select
                                            value={autoPinInterval}
                                            onChange={(e) => setAutoPinInterval(Number(e.target.value))}
                                            className="h-6 bg-black/40 border border-yellow-500/30 text-yellow-300 rounded px-1 text-[9px] font-bold focus:outline-none cursor-pointer"
                                            title="Interval otomatis lanjut ke chat berikutnya"
                                        >
                                            <option value={30} className="bg-[#1a1a1a] text-white">30 dtk</option>
                                            <option value={60} className="bg-[#1a1a1a] text-white">1 mnt</option>
                                            <option value={120} className="bg-[#1a1a1a] text-white">2 mnt</option>
                                            <option value={180} className="bg-[#1a1a1a] text-white">3 mnt</option>
                                            <option value={300} className="bg-[#1a1a1a] text-white">5 mnt</option>
                                        </select>
                                    )}
                                    <button
                                        onClick={() => pinNextChat()}
                                        className="shrink-0 p-1.5 text-gray-500 hover:text-white hover:bg-white/10 rounded transition-colors"
                                        title="Pin chat berikutnya (terbaru)"
                                        aria-label="Pin chat berikutnya"
                                    >
                                        <SkipForward className="w-3.5 h-3.5" />
                                    </button>
                                    <button onClick={() => { if (chatMessages.length === 0) setChatMessages([]); else showConfirm({ title: "Bersihkan chat sesi ini?", description: "Semua chat sesi ini akan dihapus.", variant: "danger", onConfirm: () => setChatMessages([]) }); }} className="shrink-0 p-1.5 text-gray-500 hover:text-red-400 hover:bg-white/10 rounded transition-colors" title="Bersihkan chat sesi ini">
                                        <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            </div>
                            {process.env.NODE_ENV === "development" && (
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        const username = testChatUsername.trim();
                                        const text = testChatText.trim();
                                        if (!username || !text) {
                                            gooeyToast.error("Isi username dan pesan untuk chat tes.");
                                            return;
                                        }
                                        setChatSearch("");
                                        handleIncomingMessage(username, text, "tiktok");
                                        setTestChatText("");
                                    }}
                                    className="flex items-center gap-2 px-3 py-2 border-b border-white/5 bg-emerald-500/[0.03]"
                                >
                                    <input
                                        type="text"
                                        value={testChatUsername}
                                        onChange={(e) => setTestChatUsername(e.target.value)}
                                        placeholder="Username tes"
                                        aria-label="Username chat tes"
                                        className="h-8 w-28 shrink-0 bg-black/30 border border-white/10 rounded-lg px-2 text-[10px] text-white placeholder:text-gray-500 focus:outline-none focus:border-emerald-500/50"
                                    />
                                    <input
                                        type="text"
                                        value={testChatText}
                                        onChange={(e) => setTestChatText(e.target.value)}
                                        placeholder="Tulis pesan chat tes..."
                                        aria-label="Pesan chat tes"
                                        className="h-8 flex-1 min-w-0 bg-black/30 border border-white/10 rounded-lg px-2 text-[10px] text-white placeholder:text-gray-500 focus:outline-none focus:border-emerald-500/50"
                                    />
                                    <button
                                        type="submit"
                                        className="h-8 shrink-0 px-2.5 text-[9px] font-bold text-emerald-300 hover:text-white hover:bg-emerald-500/20 border border-emerald-500/20 rounded-lg transition-colors"
                                        title="Tambahkan chat tes"
                                    >
                                        Chat Tes
                                    </button>
                                </form>
                            )}
                            {pinnedChat && (
                                <div
                                    className="px-4 py-3 bg-white/10 border-b border-white/5 relative shadow-lg"
                                    style={{ opacity: pinnedExiting ? 0 : 1, transition: "opacity 0.3s ease" }}
                                >
                                    <div className="flex gap-2 items-start">
                                        <Pin className="w-3 h-3 text-yellow-400 mt-1 flex-none drop-shadow" />
                                        <div className="flex-1 min-w-0 pr-4">
                                            <div className="font-bold text-[10px] text-white flex items-center gap-1">
                                                <span className="truncate max-w-25">{pinnedChat.user}</span>
                                                <span className="text-[8px] text-gray-400 uppercase flex-none">({pinnedChat.platform})</span>
                                            </div>
                                            <div className="text-[11px] text-gray-300 italic line-clamp-3">{pinnedChat.text}</div>
                                        </div>
                                    </div>
                                    <button onClick={unpinMessage} className="absolute top-2 right-2 text-gray-400 hover:text-white p-1 hover:bg-white/10 rounded transition-colors">
                                        <X className="w-3 h-3" />
                                    </button>
                                </div>
                            )}
                            {speakingChat && (
                                <div
                                    className="px-4 py-3 bg-emerald-500/10 border-b border-emerald-500/10 relative shadow-lg"
                                    style={{ opacity: speakingExiting ? 0 : 1, transition: "opacity 0.3s ease" }}
                                >
                                    <div className="flex gap-2 items-start">
                                        <Volume2 className="w-3 h-3 text-emerald-400 mt-1 flex-none drop-shadow" />
                                        <div className="flex-1 min-w-0 pr-4">
                                            <div className="font-bold text-[10px] text-white flex items-center gap-1">
                                                <span className="truncate max-w-25">{speakingChat.user}</span>
                                                <span className="text-[8px] text-gray-400 uppercase flex-none">({speakingChat.platform})</span>
                                                <span className="text-[8px] text-emerald-400 font-black uppercase tracking-widest flex-none">speaking</span>
                                            </div>
                                            <div className="text-[11px] text-gray-300 italic line-clamp-3">{speakingChat.text}</div>
                                        </div>
                                    </div>
                                    <button onClick={stopSpeaking} className="absolute top-2 right-2 text-gray-400 hover:text-emerald-400 p-1 hover:bg-white/10 rounded transition-colors" title="Stop Speak">
                                        <VolumeX className="w-3 h-3" />
                                    </button>
                                </div>
                            )}
                            <div className="flex-1 overflow-y-auto p-4 text-[12px] space-y-3 custom-scrollbar">
                                {chatMessages.length === 0 ? null : null}
                                {chatMessages.length > 0 && filteredChatMessages.length === 0 && <div className="text-gray-500 italic">Tidak ada hasil untuk &quot;{chatSearch}&quot;</div>}
                                {filteredChatMessages.map(message => {
                                    const getPlatformLogo = (p: string) => {
                                        const v = (p || '').toLowerCase();
                                        if (v === 'twitch') return "/assets/logo/twitch.png";
                                        if (v === 'tiktok') return "/assets/logo/tik-tok.png";
                                        if (v === 'youtube' || v === 'yt') return "/assets/logo/youtube.png";
                                        if (v === 'tiptap') return "/assets/logo/tiptap.ico";
                                        if (v === 'saweria') return "/assets/logo/saweria.png";
                                        if (v === 'trakteer') return "/assets/logo/trakteer.png";
                                        if (v === 'bagibagi') return "/assets/logo/bagibagi.png";
                                        if (v === 'socialbuzz' || v === 'sociabuzz') return "/assets/logo/sociabuzz.png";
                                        if (v === 'tako') return "/assets/logo/tako.png";
                                        if (v === 'sibagi') return "/assets/logo/sibagi.webp";
                                        if (v === 'kick') return "/assets/logo/sbot.png";
                                        return "/assets/logo/tik-tok.png";
                                    };
                                    const logoSrc = getPlatformLogo(message.platform);
                                    const avatarInitials = message.user.substring(0, 2).toUpperCase();

                                    return (
                                        <div key={message.id} className="flex gap-3 animate-in fade-in slide-in-from-left-2 group relative">
                                            <div className={`w-8 h-8 flex-none rounded-full flex items-center justify-center font-bold text-[10px] text-white shadow-lg ${message.platform === "twitch" ? "bg-purple-600" : message.platform === "tiktok" ? "bg-[#FE2C55]" : message.platform === "youtube" ? "bg-red-600" : ["tiptap", "saweria", "trakteer", "bagibagi", "socialbuzz", "tako", "sibagi", "donation"].includes(message.platform) ? "bg-amber-500" : "bg-zinc-600"}`}>
                                                {message.avatar ? <img src={message.avatar} alt={message.user} className="w-8 h-8 rounded-full object-cover" /> : avatarInitials}
                                            </div>
                                            <div className="flex-1 min-w-0 pr-16">
                                                <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
                                                    <Image src={logoSrc} alt={message.platform} width={10} height={10} className="w-2.5 h-2.5 object-contain dark:invert" />
                                                    {(message.badges || []).map((b) => (
                                                        <span key={b} className={`px-1 py-px rounded text-[7px] font-black uppercase tracking-wider ${chatBadgeClass(message.platform, b)}`}>{chatBadgeLabel(b)}</span>
                                                    ))}
                                                    <span className="font-black text-[10px] uppercase" style={{ color: resolveChatNameColor(message.color) }}>{message.user}</span>
                                                </div>
                                                <div className="text-gray-300 leading-relaxed">
                                                    {Array.isArray(parseEmotes(message.text, message.emotes))
                                                        ? (parseEmotes(message.text, message.emotes) as Array<string | { type: "img"; src: string; alt: string }>).map((part, index) => typeof part === "string" ? <span key={`${message.id}-${index}`}>{part}</span> : <img key={`${message.id}-${index}`} src={part.src} alt={part.alt} title={part.alt} className="chat-emote inline-block w-4 h-4 align-text-bottom mx-0.5" />)
                                                        : message.text}
                                                </div>
                                            </div>
                                            <div className="opacity-0 group-hover:opacity-100 absolute top-0 right-0 flex items-center gap-1 transition-opacity">
                                                <button onClick={() => speakMessage(message.user, message.text, message.platform, message.avatar)} className="p-1.5 btn-secondary rounded transition-all shadow-md" title="Speak Chat (AI/TTS)">
                                                    <Volume2 className="w-3 h-3" />
                                                </button>
                                                <button onClick={() => pinMessage(message.user, message.text, message.platform, message.avatar)} className="p-1.5 btn-secondary rounded transition-all shadow-md" title="Pin Chat">
                                                    <Pin className="w-3 h-3" />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                </div>

                <aside className="w-[18rem] max-w-[18rem] flex flex-col gap-4 min-h-0">
                    <div className="flex bg-[#161616] rounded-lg p-1 border border-white/5">
                        <button onClick={() => setActiveTab("stats")} className={`tab-btn flex-1 py-1.5 rounded font-black text-[9px] uppercase tracking-widest transition-all ${activeTab === "stats" ? "active" : ""}`}>Statistik</button>
                        <button onClick={() => setActiveTab("briefing")} className={`tab-btn flex-1 py-1.5 rounded font-black text-[9px] uppercase tracking-widest transition-all ${activeTab === "briefing" ? "active" : ""}`}>Briefing</button>
                        <button onClick={() => setActiveTab("system")} className={`tab-btn flex-1 py-1.5 rounded font-black text-[9px] uppercase tracking-widest transition-all ${activeTab === "system" ? "active" : ""}`}>Sistem</button>
                    </div>

                    <div className="flex-1 flex flex-col gap-4 min-h-0">
                        {activeTab === "stats" && (
                            <div className="flex-1 flex flex-col gap-4 overflow-y-auto custom-scrollbar min-h-0">
                                <div className="space-y-3">
                                    <h4 className="text-gray-500 text-[9px] font-black uppercase px-1">Penonton Real-time</h4>

                                    {sectionVisible.cardYt && (
                                        <div className="stat-card border border-red-500/20 group relative overflow-visible py-2 px-2.5">
                                            <div className="flex justify-between items-start mb-1 relative z-10">
                                                <div className="flex items-center gap-1.5">
                                                    <Image src="/assets/logo/youtube.png" alt="YouTube Logo" width={14} height={14} className="w-3.5 h-3.5 dark:invert" />
                                                    <span className="font-black text-[9px] uppercase">YouTube</span>
                                                    <span className={`w-1.5 h-1.5 rounded-full ${status.sbotStatus === "CONNECTED" && sbYoutubeConnected ? "bg-green-500" : status.sbotStatus === "CONNECTED" ? "bg-yellow-500" : "bg-gray-600"}`} title={status.sbotStatus !== "CONNECTED" ? "Streamer.bot belum konek" : sbYoutubeConnected ? "Streamer.bot + YouTube tersambung" : "Streamer.bot konek, YouTube belum terdeteksi"} />
                                                </div>
                                                <span className={`text-[7px] font-bold uppercase ${youtubeLive ? "text-green-500 pulse-live" : "text-gray-500"}`}>{youtubeLive ? "LIVE" : "Offline"}</span>
                                            </div>
                                            {status.sbotStatus === "CONNECTED" && sbYoutubeConnected === false && (
                                                <div className="text-[8px] font-bold text-yellow-400 bg-yellow-500/10 border border-yellow-500/20 rounded-lg px-2 py-1 mb-1">YouTube belum terhubung di Streamer.bot → Settings → Platforms → YouTube</div>
                                            )}
                                            <div className="flex items-end justify-between relative z-10">
                                                <div>
                                                    <span className="text-xl font-bold font-mono-custom tracking-tighter leading-none">{youtubeViewerCountSB ?? 0}</span>
                                                    <div className="flex gap-2 mt-0.5 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                                                        <div className="flex items-center gap-1 text-[8px] text-gray-400">
                                                            <ThumbsUp className="w-2.5 h-2.5" /> <span>{youtubeLikeCount ?? 0}</span>
                                                        </div>
                                                        <div className="flex items-center gap-1 text-[8px] text-gray-400">
                                                            <Eye className="w-2.5 h-2.5" /> <span>{youtubeViewCount ?? youtubeViewerCountSB ?? 0}</span>
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="text-right">
                                                    <div className="text-[7px] text-red-500 font-bold uppercase">Current Viewers</div>
                                                    <div className="text-[7px] text-gray-500 font-bold uppercase mt-0.5">Likes: <span className="text-white">{youtubeLikeCount ?? 0}</span> • Views: <span className="text-white">{youtubeViewCount ?? 0}</span></div>
                                                    <div className="text-[7px] text-gray-600 font-bold uppercase">Sync SB{youtubeLastUpdate ? ` • ${youtubeLastUpdate}` : " • menunggu event…"}</div>
                                                </div>
                                            </div>
                                            <div className="h-10 w-full -mt-6 relative">
                                                <ResponsiveContainer width="100%" height="100%">
                                                    <AreaChart data={youtubeChartData} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
                                                        <defs>
                                                            <linearGradient id="youtube-fill" x1="0" x2="0" y1="0" y2="1">
                                                                <stop offset="0%" stopColor="#f87171" stopOpacity={0.7} />
                                                                <stop offset="100%" stopColor="#f87171" stopOpacity={0.05} />
                                                            </linearGradient>
                                                        </defs>
                                                        <Area type="monotone" dataKey="value" stroke="#f87171" fill="url(#youtube-fill)" strokeWidth={2} isAnimationActive={false} />
                                                    </AreaChart>
                                                </ResponsiveContainer>
                                            </div>
                                        </div>
                                    )}

                                    {sectionVisible.cardTw && (
                                        <div className="stat-card border border-purple-500/30 py-2 px-2.5">
                                            <div className="flex justify-between items-start mb-1 relative z-10">
                                                <div className="flex items-center gap-1.5">
                                                    <Image src="/assets/logo/twitch.png" alt="Twitch Logo" width={14} height={14} className="w-3.5 h-3.5 dark:invert" />
                                                    <span className="font-black text-[9px] uppercase">Twitch</span>
                                                </div>
                                                <span className={`text-[7px] font-bold uppercase ${twitchLive ? "text-green-500 pulse-live" : "text-gray-500"}`}>{twitchLive ? "LIVE" : "Offline"}</span>
                                            </div>
                                            <div className="flex items-end justify-between relative z-10">
                                                <span className="text-xl font-bold font-mono-custom tracking-tighter leading-none">{twitchViewerCountSB ?? twitchViewerCount}</span>
                                                <div className="text-right">
                                                    <div className="text-[7px] text-purple-400 font-bold uppercase">Current Viewers</div>
                                                    <div className="text-[7px] text-gray-500 font-bold uppercase mt-0.5">Chatters: <span className="text-white">{twitchViewerCount}</span></div>
                                                </div>
                                            </div>
                                            {(twitchViewerCountSB != null && twitchViewerCountSB > 0) && (
                                                <div className="h-10 w-full -mt-6 relative">
                                                    <ResponsiveContainer width="100%" height="100%">
                                                        <AreaChart data={twitchChartData} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
                                                            <defs>
                                                                <linearGradient id="twitch-fill" x1="0" x2="0" y1="0" y2="1">
                                                                    <stop offset="0%" stopColor="#a78bfa" stopOpacity={0.7} />
                                                                    <stop offset="100%" stopColor="#a78bfa" stopOpacity={0.05} />
                                                                </linearGradient>
                                                            </defs>
                                                            <Area type="monotone" dataKey="value" stroke="#a78bfa" fill="url(#twitch-fill)" strokeWidth={2} isAnimationActive={false} />
                                                        </AreaChart>
                                                    </ResponsiveContainer>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {sectionVisible.cardTt && (
                                        <div className="stat-card border border-[#FE2C55]/30 py-2 px-2.5 group relative overflow-hidden">
                                            <div className="flex justify-between items-start mb-1 relative z-10">
                                                <div className="flex items-center gap-1.5">
                                                    <Image src="/assets/logo/tik-tok.png" alt="TikTok Logo" width={14} height={14} className="w-3.5 h-3.5 dark:invert" />
                                                    <span className="font-black text-[9px] uppercase text-[#FE2C55]">TikTok</span>
                                                </div>
                                                <span className={`text-[7px] font-bold uppercase ${tiktokStatus === "CONNECTED" ? "text-green-500 pulse-live" : "text-gray-500"}`}>{tiktokStatus === "CONNECTED" ? "LIVE" : "Offline"}</span>
                                            </div>
                                            {tiktokLiveTitle && (
                                                <div className="relative z-10 mb-1 text-[9px] font-semibold text-gray-300 truncate" title={tiktokLiveTitle}>
                                                    {tiktokLiveTitle}
                                                </div>
                                            )}
                                            <div className="flex items-end justify-between relative z-10">
                                                <div>
                                                    <span className="text-xl font-bold font-mono-custom tracking-tighter leading-none">{tiktokRoomViewerCount ?? tiktokViewerCount}</span>
                                                    <div className="flex gap-1.5 mt-0.5 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                                                        <div className="flex items-center gap-1 text-[8px] text-gray-400">
                                                            <Eye className="w-2.5 h-2.5" /> <span>{tiktokRoomViewerCount ?? tiktokViewerCount}</span>
                                                        </div>
                                                        <div className="flex items-center gap-1 text-[8px] text-gray-400">
                                                            <Users className="w-2.5 h-2.5" /> <span>{tiktokTotalUser ?? 0}</span>
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="text-right">
                                                    <div className="text-[7px] text-[#25F4EE] font-bold uppercase">Realtime Penonton</div>
                                                    <div className="text-[7px] text-gray-500 font-bold uppercase mt-0.5">Total User: <span className="text-white">{tiktokTotalUser ?? 0}</span></div>
                                                </div>
                                            </div>
                                            {((tiktokRoomViewerCount ?? tiktokViewerCount ?? 0) > 0) && (
                                                <div className="h-10 w-full -mt-6 relative">
                                                    <ResponsiveContainer width="100%" height="100%">
                                                        <AreaChart data={tiktokChartData} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
                                                            <defs>
                                                                <linearGradient id="tiktok-fill" x1="0" x2="0" y1="0" y2="1">
                                                                    <stop offset="0%" stopColor="#FE2C55" stopOpacity={0.45} />
                                                                    <stop offset="100%" stopColor="#25F4EE" stopOpacity={0.05} />
                                                                </linearGradient>
                                                            </defs>
                                                            <Area type="monotone" dataKey="value" stroke="#FE2C55" fill="url(#tiktok-fill)" strokeWidth={2} isAnimationActive={false} />
                                                        </AreaChart>
                                                    </ResponsiveContainer>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {(sectionVisible as any).summary !== false && (
                                    <div className="bg-[#161616] border border-white/5 rounded-xl p-4">
                                        <div className="flex items-center justify-between mb-3">
                                            <h3 className="text-gray-400 text-[9px] font-black uppercase">Ringkasan Sesi</h3>
                                            <button onClick={() => setSessionStats({ follows: 0, subs: 0, gifts: 0, likes: 0, chats: 0 })} className="text-[8px] font-black uppercase text-gray-500 hover:text-white transition-colors" title="Nolkan semua counter sesi">Reset</button>
                                        </div>
                                        <div className="grid grid-cols-3 gap-2">
                                            <div className="bg-white/5 rounded-lg p-2 text-center">
                                                <div className="text-lg font-black font-mono-custom leading-none text-white">{sessionStats.follows.toLocaleString("id-ID")}</div>
                                                <div className="text-[7px] font-bold uppercase text-gray-500 mt-1">Follow</div>
                                            </div>
                                            <div className="bg-white/5 rounded-lg p-2 text-center">
                                                <div className="text-lg font-black font-mono-custom leading-none text-white">{sessionStats.subs.toLocaleString("id-ID")}</div>
                                                <div className="text-[7px] font-bold uppercase text-gray-500 mt-1">Sub / Member</div>
                                            </div>
                                            <div className="bg-white/5 rounded-lg p-2 text-center">
                                                <div className="text-lg font-black font-mono-custom leading-none text-white">{sessionStats.gifts.toLocaleString("id-ID")}</div>
                                                <div className="text-[7px] font-bold uppercase text-gray-500 mt-1">Gift</div>
                                            </div>
                                            <div className="bg-white/5 rounded-lg p-2 text-center">
                                                <div className="text-lg font-black font-mono-custom leading-none text-white">{sessionStats.likes.toLocaleString("id-ID")}</div>
                                                <div className="text-[7px] font-bold uppercase text-gray-500 mt-1">Like TT</div>
                                            </div>
                                            <div className="bg-white/5 rounded-lg p-2 text-center col-span-2">
                                                <div className="text-lg font-black font-mono-custom leading-none text-white">{sessionStats.chats.toLocaleString("id-ID")}</div>
                                                <div className="text-[7px] font-bold uppercase text-gray-500 mt-1">Chat Masuk</div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {(sectionVisible as any).musicQueue !== false && (
                                    <MusicQueueList getRoom={() => privateKey || readStoredDockKey(true) || ''} />
                                )}

                                {(sectionVisible as any).arrivals !== false && (
                                    <div className="flex-1 bg-[#161616] border border-white/5 rounded-xl p-4 flex flex-col overflow-hidden min-h-62.5">
                                        <div className="flex items-center justify-between mb-4">
                                            <h3 className="text-gray-400 text-[9px] font-black uppercase">Siapa yang Datang</h3>
                                            <span className="bg-blue-500/20 text-blue-400 px-1.5 py-0.5 rounded text-[8px] font-bold">{arrivalsList.length.toLocaleString("id-ID")} user</span>
                                        </div>
                                        <div className="flex-1 overflow-y-auto space-y-2 custom-scrollbar">
                                            {arrivalsList.length === 0 ? (
                                                <div className="h-full flex flex-col items-center justify-center text-center gap-1 py-6">
                                                    <Users className="w-5 h-5 text-gray-600" />
                                                    <div className="text-[8px] font-bold uppercase text-gray-600">Belum ada yang datang</div>
                                                    <div className="text-[7px] text-gray-700">Menunggu chat &amp; join TikTok…</div>
                                                </div>
                                            ) : arrivalsList.map((arrival) => {
                                                const avatarBg = arrival.platform === "twitch" ? "bg-purple-600 text-white"
                                                    : arrival.platform === "tiktok" ? "bg-[#FE2C55] text-white"
                                                        : arrival.platform === "youtube" ? "bg-red-600 text-white"
                                                            : arrival.platform === "kick" ? "bg-[#53FC18] text-black"
                                                                : "bg-zinc-600 text-white";
                                                return (
                                                    <div key={arrival.user} className="flex items-center gap-3 bg-white/5 p-2 rounded-lg border border-white/5 animate-in slide-in-from-right-2">
                                                        <div className={`w-8 h-8 flex-none rounded-full flex items-center justify-center font-black text-[10px] overflow-hidden ${avatarBg}`}>
                                                            {arrival.avatar
                                                                ? <img src={arrival.avatar} alt={arrival.user} className="w-8 h-8 rounded-full object-cover" />
                                                                : arrival.initials}
                                                        </div>
                                                        <div className="min-w-0 flex-1">
                                                            <div className="font-bold text-white text-[10px] truncate">{arrival.user}</div>
                                                            <div className="flex items-center gap-1 text-[8px] text-gray-500 uppercase">
                                                                <Image src={platformLogoFor(arrival.platform)} alt={arrival.platform} width={10} height={10} className="w-2.5 h-2.5 object-contain" />
                                                                <span className="truncate">{arrival.platform}</span>
                                                                <span className={`ml-auto px-1 py-px rounded text-[6px] font-black shrink-0 ${arrival.source === "join" ? "bg-emerald-500/20 text-emerald-300" : "bg-white/10 text-gray-400"}`}>
                                                                    {arrival.source === "join" ? "Join" : "Chat"}
                                                                </span>
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                        <div className="mt-4 bg-blue-600 rounded-xl p-4 shadow-lg shadow-blue-900/20">
                                            <div className="flex items-center justify-between">
                                                <div>
                                                    <div className="text-[8px] font-black uppercase opacity-70">Total Penonton Chat</div>
                                                    <div className="text-3xl font-black font-mono-custom leading-none mt-1">{totalRealtimeViewers.toLocaleString("id-ID")}</div>
                                                </div>
                                                <Users className="w-8 h-8 opacity-30" />
                                            </div>
                                            <div className="mt-3 grid grid-cols-4 gap-1.5">
                                                <div className="bg-black/20 rounded-md px-1 py-1 text-center">
                                                    <div className="text-[6px] font-black uppercase tracking-wide opacity-70">YouTube</div>
                                                    <div className="text-[11px] font-black font-mono-custom leading-none mt-0.5">{(youtubeViewerCountSB ?? 0).toLocaleString("id-ID")}</div>
                                                </div>
                                                <div className="bg-black/20 rounded-md px-1 py-1 text-center">
                                                    <div className="text-[6px] font-black uppercase tracking-wide opacity-70">Twitch</div>
                                                    <div className="text-[11px] font-black font-mono-custom leading-none mt-0.5">{(twitchViewerCountSB ?? 0).toLocaleString("id-ID")}</div>
                                                </div>
                                                <div className="bg-black/20 rounded-md px-1 py-1 text-center">
                                                    <div className="text-[6px] font-black uppercase tracking-wide opacity-70">Kick</div>
                                                    <div className="text-[11px] font-black font-mono-custom leading-none mt-0.5">{(kickViewerCountSB ?? 0).toLocaleString("id-ID")}</div>
                                                </div>
                                                <div className="bg-black/20 rounded-md px-1 py-1 text-center">
                                                    <div className="text-[6px] font-black uppercase tracking-wide opacity-70">TikTok</div>
                                                    <div className="text-[11px] font-black font-mono-custom leading-none mt-0.5">{(tiktokRoomViewerCount ?? 0).toLocaleString("id-ID")}</div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {activeTab === "briefing" && (
                            <div className="flex-1 flex flex-col gap-4 overflow-y-auto custom-scrollbar pr-2">
                                <div className="flex items-center justify-between px-1">
                                    <h4 className="text-gray-500 text-[9px] font-black uppercase">Stream Briefing</h4>
                                    <button onClick={requestAIBriefing} className="flex items-center gap-1.5 px-2 py-1 rounded-md btn-primary text-[8px] font-black uppercase transition-all">
                                        <Sparkles className="w-3 h-3" />
                                        AI Sync
                                    </button>
                                </div>

                                <div className="briefing-card space-y-3">
                                    <div>
                                        <label className="text-[8px] font-black text-blue-400 uppercase block mb-1">Session Title</label>
                                        <input
                                            type="text"
                                            className="briefing-input text-[13px] font-black"
                                            placeholder="Judul Stream Hari Ini..."
                                            value={briefing.title}
                                            onChange={handleBriefingTitleChange}
                                        />
                                    </div>
                                    <div className="border-t border-white/5 pt-2">
                                        <label className="text-[8px] font-black text-purple-400 uppercase block mb-1">Main Objective</label>
                                        <textarea
                                            className="briefing-input text-gray-300 w-full h-16 resize-none leading-relaxed"
                                            placeholder="Apa tujuan utama stream kali ini?"
                                            value={briefing.goal}
                                            onChange={handleBriefingGoalChange}
                                        />
                                    </div>
                                </div>

                                <div className="briefing-card flex-1 flex flex-col min-h-[200px]">
                                    <div className="flex items-center justify-between mb-2">
                                        <label className="text-[8px] font-black text-green-400 uppercase">Stream Outline</label>
                                        <button onClick={handleAddOutlineItem} className="text-gray-500 hover:text-white">
                                            <Plus className="w-3 h-3" />
                                        </button>
                                    </div>
                                    <div className="space-y-1 overflow-y-auto custom-scrollbar flex-1">
                                        {briefing.outline.map((item, index) => (
                                            <div key={index} className="outline-item flex items-center gap-2 bg-white/5 p-2 rounded">
                                                <input
                                                    type="checkbox"
                                                    className="outline-checkbox w-4 h-4"
                                                    checked={item.checked}
                                                    onChange={() => handleToggleOutlineItem(index)}
                                                />
                                                <input
                                                    type="text"
                                                    className="briefing-input flex-1 text-[9px]"
                                                    placeholder="New point..."
                                                    value={item.text}
                                                    onChange={(e) => handleUpdateOutlineItem(index, e.target.value)}
                                                />
                                                <button
                                                    onClick={() => handleRemoveOutlineItem(index)}
                                                    className="text-gray-500 hover:text-red-400 p-1"
                                                >
                                                    <X className="w-3 h-3" />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                <div className="briefing-card">
                                    <div className="flex items-center justify-between mb-2">
                                        <label className="text-[8px] font-black text-orange-400 uppercase block">Quick Notes</label>
                                        <button onClick={toggleNotesMode} className="text-gray-500 hover:text-white transition-colors">
                                            {isNotesPreview ? <Edit3 className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                        </button>
                                    </div>
                                    <div>
                                        <textarea
                                            className="briefing-input w-full h-32 resize-none text-[10px] leading-relaxed"
                                            placeholder="Catatan tambahan, link, atau info penting..."
                                            value={briefing.notes}
                                            onChange={handleBriefingNotesChange}
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                    <button onClick={copyBriefingToChat} className="py-2 btn-secondary border rounded-lg text-[8px] font-black uppercase transition-all flex items-center justify-center gap-2">
                                        <Share2 className="w-3 h-3" /> Share to Chat
                                    </button>
                                    <button onClick={clearBriefing} className="py-2 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 rounded-lg text-[8px] font-black uppercase text-red-400 transition-all">
                                        Clear All
                                    </button>
                                </div>
                            </div>
                        )}

                        {activeTab === "system" && (
                            <div className="flex-1 flex flex-col gap-4 overflow-y-auto custom-scrollbar pr-2 min-h-0">
                                <h4 className="text-gray-500 text-[9px] font-black uppercase px-1">Tampilan</h4>
                                <div className="stat-card flex items-center justify-between py-3">
                                    <div>
                                        <span className="text-white font-black uppercase text-[11px]">Tema</span>
                                        <p className="text-gray-500 text-[10px] mt-0.5">Light / Dark - tersimpan otomatis</p>
                                    </div>
                                    <ThemeToggle />
                                </div>

                                <h4 className="text-gray-500 text-[9px] font-black uppercase px-1">Dashboard Layout</h4>
                                <div className="stat-card space-y-3">
                                    <div className="flex justify-between items-center py-1">
                                        <span className="text-gray-400 uppercase font-bold text-[8px]">Streaming Cards</span>
                                        <input type="checkbox" checked={sectionVisible.streaming} onChange={(e) => toggleSection("streaming", e.target.checked)} className="w-3 h-3 accent-blue-500 cursor-pointer" />
                                    </div>
                                    <div className="flex justify-between items-center py-1 border-t border-white/5">
                                        <span className="text-gray-400 uppercase font-bold text-[8px]">Activity Log</span>
                                        <input type="checkbox" checked={sectionVisible.activity} onChange={(e) => toggleSection("activity", e.target.checked)} className="w-3 h-3 accent-blue-500 cursor-pointer" />
                                    </div>
                                    <div className="flex justify-between items-center py-1 border-t border-white/5">
                                        <span className="text-gray-400 uppercase font-bold text-[8px]">Gift / Superchat</span>
                                        <input type="checkbox" checked={sectionVisible.gift} onChange={(e) => toggleSection("gift", e.target.checked)} className="w-3 h-3 accent-blue-500 cursor-pointer" />
                                    </div>
                                    <div className="flex justify-between items-center py-1 border-t border-white/5">
                                        <span className="text-gray-400 uppercase font-bold text-[8px]">Live Chat</span>
                                        <input type="checkbox" checked={sectionVisible.chat} onChange={(e) => toggleSection("chat", e.target.checked)} className="w-3 h-3 accent-blue-500 cursor-pointer" />
                                    </div>
                                    <div className="flex justify-between items-center py-1 border-t border-white/5">
                                        <span className="text-gray-400 uppercase font-bold text-[8px]">YouTube Chart</span>
                                        <input type="checkbox" checked={sectionVisible.cardYt} onChange={(e) => toggleSection("cardYt", e.target.checked)} className="w-3 h-3 accent-blue-500 cursor-pointer" />
                                    </div>
                                    <div className="flex justify-between items-center py-1 border-t border-white/5">
                                        <span className="text-gray-400 uppercase font-bold text-[8px]">Twitch Chart</span>
                                        <input type="checkbox" checked={sectionVisible.cardTw} onChange={(e) => toggleSection("cardTw", e.target.checked)} className="w-3 h-3 accent-blue-500 cursor-pointer" />
                                    </div>
                                    <div className="flex justify-between items-center py-1 border-t border-white/5">
                                        <span className="text-gray-400 uppercase font-bold text-[8px]">TikTok Graph</span>
                                        <input type="checkbox" checked={sectionVisible.cardTt} onChange={(e) => toggleSection("cardTt", e.target.checked)} className="w-3 h-3 accent-blue-500 cursor-pointer" />
                                    </div>
                                    <div className="flex justify-between items-center py-1 border-t border-white/5">
                                        <span className="text-gray-400 uppercase font-bold text-[8px]">Siapa yang Datang</span>
                                        <input type="checkbox" checked={(sectionVisible as any).arrivals !== false} onChange={(e) => toggleSection("arrivals" as any, e.target.checked)} className="w-3 h-3 accent-blue-500 cursor-pointer" />
                                    </div>
                                    <div className="flex justify-between items-center py-1 border-t border-white/5">
                                        <span className="text-gray-400 uppercase font-bold text-[8px]">Ringkasan Sesi</span>
                                        <input type="checkbox" checked={(sectionVisible as any).summary !== false} onChange={(e) => toggleSection("summary" as any, e.target.checked)} className="w-3 h-3 accent-blue-500 cursor-pointer" />
                                    </div>
                                    <div className="flex justify-between items-center py-1 border-t border-white/5">
                                        <span className="text-gray-400 uppercase font-bold text-[8px]">Music Queue</span>
                                        <input type="checkbox" checked={(sectionVisible as any).musicQueue !== false} onChange={(e) => toggleSection("musicQueue" as any, e.target.checked)} className="w-3 h-3 accent-blue-500 cursor-pointer" />
                                    </div>
                                </div>

                                <h4 className="text-gray-500 text-[9px] font-black uppercase px-1">OBS System Info</h4>
                                <div className="stat-card space-y-3">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <input
                                            type="text"
                                            value={obsConfig.address}
                                            onChange={(e) => {
                                                obsConfigDirtyRef.current = true;
                                                if (obsReconnectTimerRef.current) {
                                                    clearTimeout(obsReconnectTimerRef.current);
                                                    obsReconnectTimerRef.current = null;
                                                }
                                                setObsConfig({ ...obsConfig, address: e.target.value });
                                            }}
                                            placeholder="Address"
                                            className="h-[36px] flex-1 min-w-0 bg-white/5 border border-white/10 rounded px-2 text-[10px] text-white font-bold focus:outline-none focus:border-blue-500"
                                        />
                                        <input
                                            type="text"
                                            value={obsConfig.port}
                                            onChange={(e) => {
                                                obsConfigDirtyRef.current = true;
                                                if (obsReconnectTimerRef.current) {
                                                    clearTimeout(obsReconnectTimerRef.current);
                                                    obsReconnectTimerRef.current = null;
                                                }
                                                setObsConfig({ ...obsConfig, port: e.target.value });
                                            }}
                                            placeholder="Port"
                                            className="h-[36px] w-14 min-w-0 bg-white/5 border border-white/10 rounded px-2 text-[10px] text-white font-bold focus:outline-none focus:border-blue-500"
                                        />
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="password"
                                            value={obsConfig.password}
                                            autoComplete="new-password"
                                            data-lpignore="true"
                                            data-form-type="other"
                                            onChange={(e) => {
                                                obsConfigDirtyRef.current = true;
                                                if (obsReconnectTimerRef.current) {
                                                    clearTimeout(obsReconnectTimerRef.current);
                                                    obsReconnectTimerRef.current = null;
                                                }
                                                setObsConfig({ ...obsConfig, password: e.target.value });
                                            }}
                                            placeholder="Password (opsional)"
                                            className="flex-1 bg-white/5 border border-white/10 rounded px-2 py-1.5 text-[10px] text-white font-bold focus:outline-none focus:border-blue-500"
                                        />
                                    </div>
                                    <button
                                        onClick={status.obsStatus === "CONNECTED" ? disconnectOBS : reconnectOBS}
                                        className={systemUniformBtn}
                                    >
                                        {status.obsStatus === "CONNECTED" ? "Disconnect" : status.obsStatus === "CONNECTING" ? "Connecting" : "Connect"}
                                    </button>
                                    <div className="flex justify-between items-center py-1 border-t border-white/5">
                                        <span className="text-gray-400 uppercase font-bold text-[8px]">Status</span>
                                        <span className={`${status.obsStatus === "CONNECTED" ? "text-green-400" : "text-gray-500"} font-black uppercase text-[10px]`}>{status.obsStatus}</span>
                                    </div>
                                    <div className="flex justify-between items-center py-1 border-t border-white/5">
                                        <span className="text-gray-400 uppercase font-bold text-[8px]">Auto Connect</span>
                                        <input
                                            type="checkbox"
                                            checked={obsConfig.autoConnect}
                                            onChange={(e) => {
                                                if (e.target.checked) {
                                                    obsManualDisconnectRef.current = false;
                                                    obsConfigDirtyRef.current = false;
                                                } else {
                                                    obsConfigDirtyRef.current = true;
                                                }
                                                if (obsReconnectTimerRef.current) {
                                                    clearTimeout(obsReconnectTimerRef.current);
                                                    obsReconnectTimerRef.current = null;
                                                }
                                                setObsConfig({ ...obsConfig, autoConnect: e.target.checked });
                                            }}
                                            className="w-3 h-3 accent-blue-500 cursor-pointer"
                                        />
                                    </div>
                                </div>

                                <h4 className="text-gray-500 text-[9px] font-black uppercase px-1 mt-2">OBS Outputs</h4>
                                <div className="stat-card space-y-3">
                                    <div className="flex items-center justify-between py-1.5">
                                        <div className="flex items-center gap-2">
                                            <Video className="w-3 h-3 text-blue-400" />
                                            <span className="text-white font-black uppercase text-[10px]">Virtual Camera</span>
                                            <span className={`text-[8px] font-black uppercase px-1.5 py-0.5 rounded ${status.virtualCamStatus === "STARTED" ? "bg-green-500/20 text-green-400" : "bg-gray-500/20 text-gray-400"}`}>{status.virtualCamStatus || "STOPPED"}</span>
                                        </div>
                                        <button
 onClick={toggleVirtualCam}
 aria-label={status.virtualCamStatus === "STARTED" ? "Matikan Virtual Camera" : "Aktifkan Virtual Camera"}
 title={status.virtualCamStatus === "STARTED" ? "Matikan" : "Aktifkan"}
 className={`relative inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/20 ${status.virtualCamStatus === "STARTED" ? "btn-primary" : "btn-secondary border "}`}
 >
                                            <span className={`inline-flex h-4 w-4 items-center justify-center rounded-full bg-white shadow-sm transition-transform duration-200 ${status.virtualCamStatus === "STARTED" ? "translate-x-4" : "translate-x-0"}`}>
                                                <Power className={`w-2.5 h-2.5 ${status.virtualCamStatus === "STARTED" ? "text-[#005ea6]" : "text-gray-500"}`} />
                                            </span>
                                        </button>
                                    </div>
                                    <div className="flex items-center justify-between py-1.5 border-t border-white/5">
                                        <div className="flex items-center gap-2">
                                            <Radio className="w-3 h-3 text-cyan-400" />
                                            <span className="text-white font-black uppercase text-[10px]">Replay Buffer</span>
                                            <span className={`text-[8px] font-black uppercase px-1.5 py-0.5 rounded ${status.replayBufferStatus === "STARTED" ? "bg-green-500/20 text-green-400" : "bg-gray-500/20 text-gray-400"}`}>{status.replayBufferStatus || "STOPPED"}</span>
                                        </div>
                                        <button
 onClick={toggleReplayBuffer}
 aria-label={status.replayBufferStatus === "STARTED" ? "Matikan Replay Buffer" : "Aktifkan Replay Buffer"}
 title={status.replayBufferStatus === "STARTED" ? "Matikan" : "Aktifkan"}
 className={`relative inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/20 ${status.replayBufferStatus === "STARTED" ? "btn-primary" : "btn-secondary border "}`}
 >
                                            <span className={`inline-flex h-4 w-4 items-center justify-center rounded-full bg-white shadow-sm transition-transform duration-200 ${status.replayBufferStatus === "STARTED" ? "translate-x-4" : "translate-x-0"}`}>
                                                <Power className={`w-2.5 h-2.5 ${status.replayBufferStatus === "STARTED" ? "text-[#005ea6]" : "text-gray-500"}`} />
                                            </span>
                                        </button>
                                    </div>
                                    <p className="text-[9px] text-gray-600 leading-relaxed">Virtual Camera & Replay Buffer butuh diaktifkan di OBS Settings → Output. Tombol di header juga bisa.</p>
                                </div>

                                <h4 className="text-gray-500 text-[9px] font-black uppercase px-1 mt-2">Streamer.bot System Info</h4>
                                <div className="stat-card space-y-3">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <input
                                            type="text"
                                            value={sbConfig.address}
                                            onChange={(e) => {
                                                sbConfigDirtyRef.current = true;
                                                if (sbReconnectTimerRef.current) {
                                                    clearTimeout(sbReconnectTimerRef.current);
                                                    sbReconnectTimerRef.current = null;
                                                }
                                                setSbConfig({ ...sbConfig, address: e.target.value });
                                            }}
                                            placeholder="Address"
                                            className="h-[36px] flex-1 min-w-0 bg-white/5 border border-white/10 rounded px-2 text-[10px] text-white font-bold focus:outline-none focus:border-purple-500"
                                        />
                                        <input
                                            type="text"
                                            value={sbConfig.port}
                                            onChange={(e) => {
                                                sbConfigDirtyRef.current = true;
                                                if (sbReconnectTimerRef.current) {
                                                    clearTimeout(sbReconnectTimerRef.current);
                                                    sbReconnectTimerRef.current = null;
                                                }
                                                setSbConfig({ ...sbConfig, port: e.target.value });
                                            }}
                                            placeholder="Port"
                                            className="h-[36px] w-14 min-w-0 bg-white/5 border border-white/10 rounded px-2 text-[10px] text-white font-bold focus:outline-none focus:border-purple-500"
                                        />
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="password"
                                            value={sbConfig.password}
                                            autoComplete="new-password"
                                            data-lpignore="true"
                                            data-form-type="other"
                                            onChange={(e) => {
                                                sbConfigDirtyRef.current = true;
                                                if (sbReconnectTimerRef.current) {
                                                    clearTimeout(sbReconnectTimerRef.current);
                                                    sbReconnectTimerRef.current = null;
                                                }
                                                setSbConfig({ ...sbConfig, password: e.target.value });
                                            }}
                                            placeholder="Password (opsional)"
                                            className="flex-1 bg-white/5 border border-white/10 rounded px-2 py-1.5 text-[10px] text-white font-bold focus:outline-none focus:border-purple-500"
                                        />
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="text"
                                            value={sbConfig.endpoint}
                                            onChange={(e) => {
                                                sbConfigDirtyRef.current = true;
                                                if (sbReconnectTimerRef.current) {
                                                    clearTimeout(sbReconnectTimerRef.current);
                                                    sbReconnectTimerRef.current = null;
                                                }
                                                setSbConfig({ ...sbConfig, endpoint: e.target.value });
                                            }}
                                            placeholder="Endpoint (opsional)"
                                            className="flex-1 bg-white/5 border border-white/10 rounded px-2 py-1.5 text-[10px] text-white font-bold focus:outline-none focus:border-purple-500"
                                        />
                                    </div>
                                    <button
                                        onClick={status.sbotStatus === "CONNECTED" ? disconnectSB : reconnectSB}
                                        className={systemUniformBtn}
                                    >
                                        {status.sbotStatus === "CONNECTED" ? "Disconnect" : status.sbotStatus === "CONNECTING" ? "Connecting" : "Connect"}
                                    </button>
                                    <div className="flex justify-between items-center py-1 border-t border-white/5">
                                        <span className="text-gray-400 uppercase font-bold text-[8px]">Status</span>
                                        <span className={`${status.sbotStatus === "CONNECTED" ? "text-green-400" : "text-gray-500"} font-black uppercase text-[10px]`}>{status.sbotStatus}</span>
                                    </div>
                                    <div className="flex justify-between items-center py-1 border-t border-white/5">
                                        <span className="text-gray-400 uppercase font-bold text-[8px]">Auto Connect</span>
                                        <input
                                            type="checkbox"
                                            checked={sbConfig.autoConnect}
                                            onChange={(e) => {
                                                if (e.target.checked) {
                                                    sbManualDisconnectRef.current = false;
                                                    sbConfigDirtyRef.current = false;
                                                }
                                                setSbConfig({ ...sbConfig, autoConnect: e.target.checked });
                                            }}
                                            className="w-3 h-3 cursor-pointer"
                                        />
                                    </div>
                                </div>

                                <h4 className="text-gray-500 text-[9px] font-black uppercase px-1 mt-2">TikTok Connection</h4>
                                <div className="stat-card space-y-3">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <span className="text-white text-xs font-bold pl-1">@</span>
                                        <input
                                            id="tiktok-username"
                                            type="text"
                                            value={tiktokConfig.username}
                                            onChange={(e) => setTiktokConfig({ ...tiktokConfig, username: e.target.value })}
                                            placeholder="username"
                                            className="h-[36px] flex-1 min-w-0 bg-white/5 border border-white/10 rounded px-2 text-[10px] text-white font-bold focus:outline-none focus:border-[#FE2C55]"
                                        />
                                    </div>
                                    <button
                                        id="btn-tiktok-connect"
                                        onClick={tiktokStatus === "CONNECTED" ? disconnectTikTok : connectTikTok}
                                        disabled={tiktokStatus === "CONNECTING"}
                                        className={systemUniformBtn}
                                    >
                                        {getTiktokButtonText()}
                                    </button>
                                    {tiktokStatus === "ERROR" && tiktokError && (
                                        <div className="bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
                                            <span className="text-red-400 text-[10px] font-bold leading-tight break-words">{tiktokError}</span>
                                        </div>
                                    )}
                                    <div className="flex justify-between items-center py-1 border-t border-white/5">
                                        <span className="text-gray-400 uppercase font-bold text-[8px]">Status</span>
                                        <span id="tiktok-connection-state" className={`${getTiktokStatusColor()} font-black text-[10px] ${tiktokStatus === "ERROR" ? "normal-case max-w-[180px] text-right leading-tight break-words" : "uppercase"}`}>{tiktokStatus === "ERROR" && tiktokError ? tiktokError : tiktokStatus}</span>
                                    </div>
                                    <div className="flex justify-between items-center py-1 border-t border-white/5">
                                        <span className="text-gray-400 uppercase font-bold text-[8px]">Auto Connect</span>
                                        <input
                                            type="checkbox"
                                            checked={tiktokConfig.autoConnect}
                                            onChange={(e) => {
                                                if (e.target.checked) tkManualDisconnectRef.current = false;
                                                setTiktokConfig({ ...tiktokConfig, autoConnect: e.target.checked });
                                            }}
                                            className="w-3 h-3 cursor-pointer"
                                        />
                                    </div>
                                </div>

                                <h4 className="text-gray-500 text-[9px] font-black uppercase px-1 mt-2">TikTok → Streamer.bot</h4>
                                <div className="stat-card space-y-2">
                                    <p className="text-[9px] text-gray-600 leading-relaxed">Pemetaan event dikelola di halaman Streamer.bot (tersimpan di database).</p>
                                    <Link href="/integrations" className="h-9 flex items-center justify-center gap-1.5 btn-secondary border rounded-xl text-[10px] font-black uppercase ">
                                        <Zap className="w-3 h-3" /> Kelola Streamer.bot
                                    </Link>
                                    <div className="flex justify-between items-center py-1 border-t border-white/5">
                                        <span className="text-gray-400 uppercase font-bold text-[8px]">Event TikTok aktif</span>
                                        <span className="text-white font-black uppercase text-[10px]">
                                            {(["chat", "gift", "like", "follow", "member"] as const).filter((k) => ttSbMap[k].enabled).length}/5
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center py-1 border-t border-white/5">
                                        <span className="text-gray-400 uppercase font-bold text-[8px]">Event Widget aktif</span>
                                        <span className="text-white font-black uppercase text-[10px]">
                                            {Object.values(widgetSbMap).filter((e: any) => e?.enabled).length}/{Object.keys(widgetSbMap).length}
                                        </span>
                                    </div>
                                </div>

                                <h4 className="text-gray-500 text-[9px] font-black uppercase px-1 mt-2">Valorant</h4>
                                <div className="stat-card space-y-3">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <div className="text-white font-black uppercase text-[10px] flex items-center gap-2"><Gamepad2 className="w-3 h-3 text-red-400" /> Party Code</div>
                                            <div className="text-gray-500 text-[9px]">Live ke widget Valorant (rolling slide-up)</div>
                                        </div>
                                        <span className={`text-[8px] font-black uppercase px-1.5 py-0.5 rounded ${valorantPartyCode ? "bg-green-500/20 text-green-400" : "bg-white/5 text-gray-500"}`}>{valorantPartyCode ? "AKTIF" : "KOSONG"}</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="text"
                                            value={valorantPartyCode}
                                            onChange={(e) => setValorantPartyCode(e.target.value.toUpperCase().slice(0, 16))}
                                            placeholder="ABCDE"
                                            maxLength={16}
                                            className="flex-1 h-9 min-w-0 bg-white/5 border border-white/10 rounded-xl px-3 text-sm text-white font-mono tracking-[0.2em] focus:outline-none focus:border-red-500/50"
                                        />
                                        <button onClick={() => setValorantPartyCode("")} className="h-9 px-3 btn-secondary border rounded-xl text-[9px] font-black uppercase">Clear</button>
                                    </div>
                                    <label className="flex items-center justify-between p-2.5 bg-white/5 border border-white/10 rounded-xl cursor-pointer">
                                        <span className="text-[10px] font-bold text-white">Tampilkan Party Code</span>
                                        <input type="checkbox" checked={valorantShowPartyCode} onChange={(e) => setValorantShowPartyCode(e.target.checked)} className="w-4 h-4 accent-red-500 cursor-pointer" />
                                    </label>
                                    <p className="text-[9px] text-gray-600 leading-relaxed">Perubahan langsung dikirim ke widget lewat socket - tidak perlu reload OBS. Kosongkan kode untuk menyembunyikan badge.</p>
                                </div>

                                <h4 className="text-gray-500 text-[9px] font-black uppercase px-1 mt-2">Dock Auto Minimize</h4>
                                <div className="stat-card space-y-3">
                                    <label className="flex items-center justify-between p-2.5 bg-white/5 border border-white/10 rounded-xl cursor-pointer">
                                        <div>
                                            <div className="text-white font-black uppercase text-[10px] flex items-center gap-2"><Minimize2 className="w-3 h-3 text-violet-400" /> Auto Minimize</div>
                                            <div className="text-gray-500 text-[9px]">Minimize Poll/Task/Timer/Swiper otomatis setelah delay</div>
                                        </div>
                                        <input type="checkbox" checked={autoMinimizeEnabled} onChange={e => setAutoMinimizeEnabled(e.target.checked)} className="w-4 h-4 accent-violet-500 cursor-pointer" />
                                    </label>
                                    <div className="flex items-center justify-between gap-3">
                                        <span className="text-gray-400 uppercase font-bold text-[8px]">Delay (detik)</span>
                                        <div className="flex items-center gap-2">
                                            <input type="range" min={2} max={60} step={1} value={autoMinimizeDelay} onChange={e => setAutoMinimizeDelay(parseInt(e.target.value) || 5)} disabled={!autoMinimizeEnabled} className="w-24 accent-violet-500 cursor-pointer disabled:opacity-30" />
                                            <span className="text-white font-black text-[11px] w-8 text-center">{autoMinimizeDelay}s</span>
                                        </div>
                                    </div>
                                    <p className="text-[9px] text-gray-600 leading-relaxed">Jika Auto Minimize ON, panel yang dibuka manual akan minimize setelah {autoMinimizeDelay}s tanpa aktivitas. Chat, game, poll, task, atau timer baru tidak akan membuka panel secara otomatis.</p>
                                </div>

                                <div className="flex-1 bg-black border border-white/5 rounded-xl p-4 flex flex-col overflow-hidden">
                                    <h3 className="text-blue-400 text-[9px] font-black uppercase flex items-center gap-2 mb-3">
                                        <Terminal className="w-3 h-3" /> Log Sistem
                                    </h3>
                                    <div className="flex-1 font-mono-custom text-[10px] space-y-1 overflow-y-auto custom-scrollbar">
                                        <div><span className="text-gray-600">[05:49:49 PM]</span> <span className="text-green-400">Streamer.bot Terhubung</span></div>
                                        <div><span className="text-gray-600">[05:49:49 PM]</span> <span className="text-green-400">Events Subscribed: Twitch &amp; YouTube</span></div>
                                        <div><span className="text-gray-600">[05:49:49 PM]</span> <span className="text-green-400">OBS Terhubung!</span></div>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </aside>
            </main>


            {/* Update Title Modal */}
            <div
                className={`fixed inset-0 z-[9999] flex items-center justify-center p-4 transition-all duration-300 ${layout.updateTitle ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
                    }`}
            >
                <div
                    className={`absolute inset-0 bg-black/60 transition-opacity duration-300 ${layout.updateTitle ? "opacity-100" : "opacity-0"
                        }`}
                    onClick={closeUpdateTitle}
                />
                <div className={`relative title-modal-content bg-[#161616] border border-white/10 rounded-2xl w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-hidden flex flex-col transition-all duration-300 ${layout.updateTitle ? "scale-100 opacity-100" : "scale-95 opacity-0"
                    }`}>
                    <div className="px-5 sm:px-6 py-4 border-b border-white/10 bg-gradient-to-r from-blue-900/20 to-transparent flex items-center justify-between gap-3 shrink-0">
                        <div className="flex min-w-0 items-center gap-3">
                            <div className="p-2 bg-blue-500/20 rounded-lg shrink-0">
                                <Edit3 className="w-5 h-5 text-blue-400" />
                            </div>
                            <div className="min-w-0">
                                <h2 className="text-white font-black uppercase text-sm truncate">Update Stream Info</h2>
                                <p className="text-gray-500 text-[10px] truncate">Broadcast to Twitch &amp; YouTube</p>
                            </div>
                        </div>
                        <button
                            onClick={closeUpdateTitle}
                            aria-label="Tutup"
                            className="-mr-2 grid h-9 w-9 shrink-0 place-items-center rounded-lg text-gray-500 transition-colors hover:bg-white/10 hover:text-white active:bg-white/15"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>


                    <div className="p-5 sm:p-6 space-y-4 flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar">
                        <div>
                            <Label className="block text-gray-400 font-bold uppercase text-[9px] mb-1.5">Stream Title</Label>
                            <TextArea
                                rows={2}
                                className="w-full rounded-lg px-3 py-2 text-sm font-medium resize-none bg-transparent border border-gray-600 text-white"
                                value={titleValue}
                                onChange={(e) => setTitleValue(e.target.value)}
                                placeholder="Masukkan judul stream yang menarik..."
                            />
                        </div>

                        <div>
                            <Label className="block text-gray-400 font-bold uppercase text-[9px] mb-1.5">Category / Game (Opsional)</Label>
                            <TextArea
                                rows={2}
                                className="w-full rounded-lg px-3 py-2 text-sm font-medium resize-none bg-transparent border border-gray-600 text-white"
                                value={gameValue}
                                onChange={(e) => setGameValue(e.target.value)}
                                placeholder="Contoh: Just Chatting, Valorant"
                            />
                        </div>
                    </div>

                    <div className="px-5 sm:px-6 py-4 border-t border-white/10 bg-black/20 flex gap-3 justify-end shrink-0">
                        <button onClick={closeUpdateTitle} className="px-4 py-2 rounded-lg font-bold text-gray-400 text-[10px] uppercase hover:bg-white/5 transition-colors">
                            Batal
                        </button>
                        <button onClick={handleUpdateTitle} className="px-6 py-2 rounded-lg font-black text-[10px] uppercase btn-primary transition-all flex items-center gap-2">
                            Update
                        </button>
                    </div>

                </div>
            </div>

            {/* Dock Control Swiper - Poll / Task / Timer swipeable, tidak menumpuk - card asli tetap */}
            {(() => {
                const hasPoll = !!activePoll;
                const hasTaskItems = (activeTasks as { items?: unknown[] })?.items?.length || 0;
                const hasTimer = true;
                const gameActive = activeWidgets.some((widget) => widget.widgetId === 'games');
                const tabs: Array<{ id: 'poll' | 'task' | 'timer' | 'game' | 'music'; label: string; icon: React.ReactNode; count?: number; show: boolean }> = [
                    { id: 'poll', label: 'POLL', icon: <BarChart2 className="w-3 h-3" />, count: hasPoll ? (activePoll as { total: number }).total : undefined, show: hasPoll },
                    { id: 'task', label: 'TASK', icon: <ListChecks className="w-3 h-3" />, count: hasTaskItems ? hasTaskItems : undefined, show: true },
                    { id: 'timer', label: 'TIMER', icon: <Clock className="w-3 h-3" />, show: hasTimer },
                    { id: 'game', label: 'GAME', icon: <Gamepad2 className="w-3 h-3" />, show: gameActive },
                    { id: 'music', label: 'MUSIC', icon: <Music className="w-3 h-3" />, show: true },
                ];
                const visibleTabs = tabs.filter(t => t.show);
                const selectedIndex = visibleTabs.findIndex((tab) => tab.id === dockSwiperTab);
                const safeIndex = selectedIndex >= 0 ? selectedIndex : 0;
                if (visibleTabs.length === 0) return null;
                const go = (dir: number) => setDockSwiperTab(visibleTabs[(safeIndex + dir + visibleTabs.length) % visibleTabs.length].id);
                const gameTopic = gameStatus?.topic ? getTopicById(gameStatus.topic) : null;
                const gamePhase = gameStatus?.phase ? GAME_PHASE_LABEL[gameStatus.phase] || gameStatus.phase : 'Belum berjalan';
                const gameSettingsHref = `/games/trivia${privateKey ? `?key=${encodeURIComponent(privateKey)}` : ''}`;
                const sendGameCommand = (action: 'start' | 'stop' | 'skip' | 'reset') => {
                    gameSocketRef.current?.emit('game-command', {
                        privateKey: privateKey || readStoredDockKey() || '',
                        gameId: TRIVIA_GAME_ID,
                        action,
                    });
                    if (action === 'reset') setGameStatus(null);
                };
                return (
                    <div className={dockSwiperMinimized ? 'fixed z-[110] backdrop-blur-xl border border-white/10 shadow-[0_20px_60px_rgba(0,0,0,0.6)] overflow-hidden will-change-transform transform-gpu transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] bottom-3 left-1/2 -translate-x-1/2 w-fit max-w-[min(680px,96vw)] rounded-[20px]' : 'fixed z-[110] bg-[#0f0f0f]/95 backdrop-blur-xl border border-white/10 shadow-[0_20px_60px_rgba(0,0,0,0.6)] overflow-hidden will-change-transform transform-gpu transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] bottom-4 left-1/2 -translate-x-1/2 w-[96%] max-w-[720px] rounded-2xl'}>
                        <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-white/[0.03] border-b border-white/5 w-full">
                            {/* Tab strip: scrollable horizontal bila viewport sempit, tidak pernah mendorong tombol kontrol di kanan */}
                            <div className="flex-1 min-w-0 overflow-x-auto no-scrollbar scroll-smooth">
                                <div className="flex items-center gap-1 w-max pr-1">
                                    {visibleTabs.map((t, i) => (
                                        <button key={t.id} onClick={() => setDockSwiperTab(t.id)} className={`h-7 px-3 rounded-full text-[10px] font-black uppercase flex items-center gap-1.5 border transition-all shrink-0 ${i === safeIndex ? 'btn-primary shadow-sm' : 'btn-secondary '}`}>
                                            {t.icon} {t.label} {t.count !== undefined && <span className={`px-1 py-0.5 rounded-full text-[9px] ${i === safeIndex ? 'bg-black text-white' : 'bg-white/10 text-white'}`}>{t.count}</span>}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0 z-10 pl-1.5 border-l border-white/10 ml-auto backdrop-blur-sm">
                                <button onClick={() => setDockSwiperMinimized(!dockSwiperMinimized)} className="w-7 h-7 grid place-items-center rounded-full btn-secondary border shrink-0 transition-colors" title={dockSwiperMinimized ? 'Expand' : 'Minimize'}>{dockSwiperMinimized ? <Maximize2 className="w-3 h-3" /> : <Minimize2 className="w-3 h-3" />}</button>
                                <button onClick={() => go(-1)} className="w-7 h-7 grid place-items-center rounded-full btn-secondary border shrink-0 transition-colors" title="Page sebelumnya"><ChevronDown className="w-3 h-3 rotate-90" /></button>
                                <button onClick={() => go(1)} className="w-7 h-7 grid place-items-center rounded-full btn-secondary border shrink-0 transition-colors" title="Page berikutnya"><ChevronDown className="w-3 h-3 -rotate-90" /></button>
                            </div>
                        </div>
                        <div className={dockSwiperMinimized ? 'overflow-hidden transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform max-h-0 opacity-0 -translate-y-1 scale-[0.98]' : 'overflow-hidden transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform max-h-[500px] opacity-100 translate-y-0 scale-100'}>
                            <div className="overflow-hidden" onTouchStart={(e) => setDockTouchStart(e.touches[0].clientX)} onTouchEnd={(e) => { if (dockTouchStart === null) return; const diff = e.changedTouches[0].clientX - dockTouchStart; if (Math.abs(diff) > 40) go(diff > 0 ? -1 : 1); setDockTouchStart(null); }}>
                                <div className="flex transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform" style={{ transform: `translateX(-${safeIndex * 100}%)` }}>
                                    {visibleTabs.map((tab) => (
                                        <div key={tab.id} className="w-full shrink-0">
                                            {tab.id === 'poll' && activePoll && (
                                                <div>
                                                    <div className="px-4 py-2.5 bg-gradient-to-r from-violet-600/20 to-indigo-600/20 border-b border-white/10 flex items-center justify-between gap-3">
                                                        <div className="flex items-center gap-2 min-w-0">
                                                            <span className={`w-2 h-2 rounded-full shrink-0 ${activePoll.ended ? 'bg-gray-500' : activePoll.paused ? 'bg-yellow-500' : 'bg-green-500 animate-pulse'}`} />
                                                            <span className="text-white font-black uppercase text-[11px] tracking-widest truncate max-w-[200px]">{activePoll.question}</span>
                                                            <span className="hidden sm:inline text-gray-400 text-[10px] font-bold">{activePoll.total} votes</span>
                                                        </div>
                                                        <div className="flex items-center gap-1.5 shrink-0">
                                                            <button onClick={handleStopPoll} className="h-6 px-2 bg-red-500/20 hover:bg-red-500/30 border border-red-500/30 rounded-full text-red-400 text-[10px] font-black uppercase flex items-center gap-1"><Square className="w-3 h-3" /> Stop</button>
                                                            <button onClick={handleClearPoll} className="w-6 h-6 grid place-items-center rounded-full btn-secondary "><Trash2 className="w-3 h-3" /></button>
                                                            <button onClick={() => setActivePoll(null)} className="w-6 h-6 grid place-items-center rounded-full btn-secondary "><X className="w-3 h-3" /></button>
                                                        </div>
                                                    </div>
                                                    <div className="p-3 space-y-1.5 max-h-[220px] overflow-y-auto custom-scrollbar">
                                                        {activePoll.options.map((opt: string, i: number) => {
                                                            const v = activePoll.votes[i] || 0; const pct = activePoll.total ? Math.round((v / activePoll.total) * 100) : 0; const colors = ['#8b5cf6', '#06b6d4', '#f59e0b', '#ec4899', '#10b981', '#f43f5e']; return (
                                                                <div key={i} className="relative overflow-hidden rounded-xl border flex items-center gap-2 px-2.5 py-1.5" style={{ borderColor: 'rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.04)' }}>
                                                                    <div className="absolute inset-y-0 left-0" style={{ width: `${pct}%`, background: colors[i % colors.length], opacity: 0.9 }} />
                                                                    <span className="relative w-5 h-5 rounded-full bg-white text-black grid place-items-center font-black text-[10px] shrink-0">{i + 1}</span>
                                                                    <span className="relative flex-1 text-white font-bold text-[11px] truncate">{opt}</span>
                                                                    <span className="relative text-white font-black text-[10px]">{pct}%</span>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            )}
                                            {tab.id === 'task' && (
                                                <div className="p-3 flex flex-col gap-2 h-[380px] max-h-[55vh] min-h-[240px]">
                                                    {/* header */}
                                                    <div className="flex items-center justify-between gap-2 shrink-0">
                                                        <div className="flex items-center gap-2">
                                                            <ListChecks className="w-4 h-4 text-cyan-400" />
                                                            <span className="text-white font-black text-[11px] tracking-widest uppercase">Task Control</span>
                                                            <span className="px-1.5 py-0.5 bg-white/10 border border-white/10 rounded-full text-[10px] font-black text-white">{(activeTasks as { items?: unknown[] })?.items?.length || 0} tasks</span>
                                                        </div>
                                                        <div className="flex items-center gap-1">
                                                            <button onClick={handleClearTasks} disabled={!((activeTasks as { items?: unknown[] })?.items?.length)} className="h-6 px-2 bg-white/5 hover:bg-red-500/20 border border-white/10 hover:border-red-500/30 rounded-full text-gray-400 hover:text-red-400 text-[10px] font-black uppercase flex items-center gap-1 disabled:opacity-30"><Trash2 className="w-3 h-3" /> Clear</button>
                                                            <button onClick={() => setLayout({ ...layout, createTask: true })} className="w-6 h-6 grid place-items-center rounded-full btn-secondary border " title="Buka modal"><Plus className="w-3 h-3" /></button>
                                                        </div>
                                                    </div>
                                                    {/* list - full card, scroll */}
                                                    <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-0.5">
                                                        {((activeTasks as { items?: any[] })?.items?.length || 0) > 0 ? (
                                                            <div className="space-y-1.5">
                                                                {activeTasks.items.map((t: any, i: number) => (
                                                                    <div
                                                                        key={t.id}
                                                                        onDragOver={(e) => {
                                                                            e.preventDefault();
                                                                            setTaskDragOver(i);
                                                                        }}
                                                                        onDrop={(e) => {
                                                                            e.preventDefault();
                                                                            if (taskDragFrom !== null) handleMoveTask(taskDragFrom, i);
                                                                            setTaskDragFrom(null);
                                                                            setTaskDragOver(null);
                                                                        }}
                                                                        className={`group flex gap-1.5 items-center px-2 py-2 rounded-xl border text-[11px] font-bold transition-all ${t.completed ? 'bg-white/5 border-white/5 opacity-60 line-through text-gray-400' : 'bg-white/[0.06] border-white/10 text-white hover:border-white/15'} ${taskDragOver === i ? 'ring-1 ring-cyan-400 border-cyan-400' : ''} ${taskDragFrom === i ? 'opacity-50' : ''}`}
                                                                        title="Drag handle / tombol ↑↓ untuk sort"
                                                                    >
                                                                        <span
                                                                            draggable
                                                                            onDragStart={(e) => {
                                                                                e.stopPropagation();
                                                                                setTaskDragFrom(i);
                                                                                e.dataTransfer.effectAllowed = 'move';
                                                                            }}
                                                                            onDragEnd={() => {
                                                                                setTaskDragFrom(null);
                                                                                setTaskDragOver(null);
                                                                            }}
                                                                            className="shrink-0 p-1 -ml-1 cursor-grab active:cursor-grabbing text-gray-600 hover:text-white touch-none"
                                                                            title="Drag untuk sort"
                                                                        >
                                                                            <GripVertical className="w-3.5 h-3.5" />
                                                                        </span>
                                                                        <span className="text-[9px] font-mono w-4 shrink-0 text-gray-600">{String(i + 1).padStart(2, '0')}</span>
                                                                        <button onClick={() => handleToggleTask(t.id)} className={`w-5 h-5 rounded-full border-2 grid place-items-center shrink-0 transition-colors ${t.completed ? 'bg-white border-white text-[#1a2233]' : 'border-white/30 hover:border-white/50'}`}>{t.completed && <Check className="w-3 h-3" />}</button>
                                                                        <span className="flex-1 truncate">{t.text}</span>
                                                                        <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-black uppercase ${t.completed ? 'bg-green-500/20 text-green-400' : 'bg-yellow-500/20 text-yellow-400'}`}>{t.completed ? 'done' : 'todo'}</span>
                                                                        <span className="shrink-0 flex flex-col">
                                                                            <button
                                                                                onClick={() => handleMoveTask(i, i - 1)}
                                                                                disabled={i === 0}
                                                                                className="p-0.5 text-gray-600 hover:text-white disabled:opacity-20 disabled:cursor-not-allowed"
                                                                                title="Naik"
                                                                            >
                                                                                <ChevronUp className="w-3 h-3" />
                                                                            </button>
                                                                            <button
                                                                                onClick={() => handleMoveTask(i, i + 1)}
                                                                                disabled={i >= activeTasks.items.length - 1}
                                                                                className="p-0.5 text-gray-600 hover:text-white disabled:opacity-20 disabled:cursor-not-allowed"
                                                                                title="Turun"
                                                                            >
                                                                                <ChevronDown className="w-3 h-3" />
                                                                            </button>
                                                                        </span>
                                                                        <button onClick={() => handleRemoveTask(t.id)} className="opacity-0 group-hover:opacity-100 w-6 h-6 grid place-items-center rounded-full hover:bg-red-500/20 text-red-400 transition-opacity"><X className="w-3 h-3" /></button>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        ) : (
                                                            <div className="h-full min-h-[120px] flex flex-col items-center justify-center gap-2 text-center border border-dashed border-white/10 rounded-xl bg-white/[0.02]">
                                                                <ListChecks className="w-6 h-6 text-gray-600" />
                                                                <span className="text-gray-500 text-[11px] font-bold">Belum ada task - tambah di bawah</span>
                                                            </div>
                                                        )}
                                                    </div>
                                                    {/* input - nempel di bawah list */}
                                                    <div className="flex gap-2 pt-2 shrink-0 border-t border-white/5">
                                                        <input value={newTaskText} onChange={(e) => setNewTaskText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') handleAddTask(); }} placeholder="Tambah task..." className="flex-1 h-8 bg-white/5 border border-white/10 rounded-full px-3 text-[11px] text-white placeholder:text-gray-500 focus:outline-none focus:border-cyan-500/50" />
                                                        <button onClick={handleAddTask} className="h-8 px-4 btn-primary rounded-full text-white text-[11px] font-black uppercase flex items-center gap-1"><Plus className="w-3 h-3" /> Add</button>
                                                    </div>
                                                    {/* <div className="text-[10px] text-gray-500 leading-relaxed">Sinkron ke OBS via <code className="bg-white/10 px-1 rounded text-white">task widget</code> - toggle/hapus langsung update overlay.</div> */}
                                                </div>
                                            )}
                                            {tab.id === 'timer' && (
                                                <div className="p-3 space-y-2">
                                                    <div className="flex items-center justify-between">
                                                        <div className="flex items-center gap-2">
                                                            <Clock className="w-4 h-4 text-violet-400" />
                                                            <span className="text-white font-mono font-black text-[14px]">{(() => { const base = activeTimer?.totalSeconds ?? 50 * 60; void timerTick; const sec = activeTimer?.isRunning && activeTimer?.updatedAt ? Math.max(0, base - Math.floor((Date.now() - activeTimer.updatedAt) / 1000)) : base; const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60; return `${d}:${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`; })()}</span>
                                                            <span className={`w-2 h-2 rounded-full ${activeTimer?.isRunning ? 'bg-green-500 animate-pulse' : 'bg-yellow-500'}`} />
                                                        </div>
                                                        <span className="text-gray-400 text-[10px] font-bold">{activeTimer?.currentSession || 1}/{activeTimer?.totalSessions || 3} {activeTimer?.mode || 'powerup'}</span>
                                                    </div>
                                                    <div className="grid grid-cols-2 gap-1.5">
                                                        <button onClick={() => handleTimerControl(activeTimer?.isRunning ? 'stop' : 'start')} className={`h-7 rounded-full text-[10px] font-black uppercase border flex items-center justify-center gap-1 ${activeTimer?.isRunning ? 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30' : 'bg-green-600 text-white border-green-500'}`}>{activeTimer?.isRunning ? <><Pause className="w-3 h-3" />Stop</> : <><Play className="w-3 h-3" />Start</>}</button>
                                                        <button onClick={() => handleTimerControl('reset')} className="h-7 btn-secondary border rounded-full text-[10px] font-bold flex items-center justify-center gap-1"><RefreshCcw className="w-3 h-3" />Reset</button>
                                                    </div>
                                                    <div className="flex flex-col gap-1.5">
                                                        <div className="flex items-center gap-1 bg-white/[0.04] border border-white/10 rounded-xl p-1.5">
                                                            <span className="text-[9px] font-black uppercase text-gray-500 w-6 shrink-0">Set</span>
                                                            <input type="number" min={0} max={365} value={timerCustomDays} onChange={(e) => setTimerCustomDays(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') handleTimerSetCustom(); }} placeholder="0" className="w-[44px] h-7 bg-black/40 border border-white/10 rounded-full px-1 text-center text-[11px] font-mono font-black text-white placeholder:text-gray-500 focus:outline-none focus:border-white/20 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
                                                            <span className="text-[9px] font-black text-gray-400">h</span>
                                                            <input type="number" min={0} max={23} value={timerCustomHours} onChange={(e) => setTimerCustomHours(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') handleTimerSetCustom(); }} placeholder="0" className="w-[44px] h-7 bg-black/40 border border-white/10 rounded-full px-1 text-center text-[11px] font-mono font-black text-white placeholder:text-gray-500 focus:outline-none focus:border-white/20 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
                                                            <span className="text-[9px] font-black text-gray-400">j</span>
                                                            <input type="number" min={0} max={59} value={timerCustomMin} onChange={(e) => setTimerCustomMin(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') handleTimerSetCustom(); }} placeholder="0" className="w-[44px] h-7 bg-black/40 border border-white/10 rounded-full px-1 text-center text-[11px] font-mono font-black text-white placeholder:text-gray-500 focus:outline-none focus:border-white/20 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
                                                            <span className="text-[9px] font-black text-gray-400">m</span>
                                                            <input type="number" min={0} max={59} value={timerCustomSec} onChange={(e) => setTimerCustomSec(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') handleTimerSetCustom(); }} placeholder="0" className="w-[44px] h-7 bg-black/40 border border-white/10 rounded-full px-1 text-center text-[11px] font-mono font-black text-white placeholder:text-gray-500 focus:outline-none focus:border-white/20 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
                                                            <span className="text-[9px] font-black text-gray-400">d</span>
                                                            <button onClick={handleTimerSetCustom} className="ml-auto h-7 px-3 btn-primary border rounded-full text-[10px] font-black uppercase flex items-center gap-1 shrink-0"><Clock className="w-3 h-3" />Set</button>
                                                        </div>
                                                        <div className="flex items-center gap-1 bg-white/[0.04] border border-white/10 rounded-xl p-1.5">
                                                            <span className="text-[9px] font-black uppercase text-green-400 w-6 shrink-0">Add</span>
                                                            <input type="number" min={0} max={365} value={timerAddDays} onChange={(e) => setTimerAddDays(e.target.value)} placeholder="0" className="w-[44px] h-7 bg-black/40 border border-white/10 rounded-full px-1 text-center text-[11px] font-mono font-black text-white placeholder:text-gray-500 focus:outline-none focus:border-white/20 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
                                                            <span className="text-[9px] font-black text-gray-400">h</span>
                                                            <input type="number" min={0} max={23} value={timerAddHours} onChange={(e) => setTimerAddHours(e.target.value)} placeholder="0" className="w-[44px] h-7 bg-black/40 border border-white/10 rounded-full px-1 text-center text-[11px] font-mono font-black text-white placeholder:text-gray-500 focus:outline-none focus:border-white/20 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
                                                            <span className="text-[9px] font-black text-gray-400">j</span>
                                                            <input type="number" min={0} max={59} value={timerAddMin} onChange={(e) => setTimerAddMin(e.target.value)} placeholder="0" className="w-[44px] h-7 bg-black/40 border border-white/10 rounded-full px-1 text-center text-[11px] font-mono font-black text-white placeholder:text-gray-500 focus:outline-none focus:border-white/20 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
                                                            <span className="text-[9px] font-black text-gray-400">m</span>
                                                            <input type="number" min={0} max={59} value={timerAddSec} onChange={(e) => setTimerAddSec(e.target.value)} placeholder="0" className="w-[44px] h-7 bg-black/40 border border-white/10 rounded-full px-1 text-center text-[11px] font-mono font-black text-white placeholder:text-gray-500 focus:outline-none focus:border-white/20 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
                                                            <span className="text-[9px] font-black text-gray-400">d</span>
                                                            <button onClick={() => { const c = (parseInt(timerAddDays) || 0) * 86400 + (parseInt(timerAddHours) || 0) * 3600 + (parseInt(timerAddMin) || 0) * 60 + (parseInt(timerAddSec) || 0); if (c > 0) handleTimerAdd(c); else { handleTimerAdd(300); } }} className="ml-auto h-7 px-3 btn-primary border rounded-full text-[10px] font-black uppercase flex items-center gap-1 shrink-0"><Plus className="w-3 h-3" />+ {timerAddDays && parseInt(timerAddDays) ? `${timerAddDays}h ` : ''}{timerAddHours && parseInt(timerAddHours) ? `${timerAddHours}j ` : ''}{timerAddMin || 5}:{String(timerAddSec || 0).padStart(2, '0')}</button>
                                                        </div>
                                                        <div className="flex items-center gap-1 bg-white/[0.04] border border-white/10 rounded-xl p-1.5">
                                                            <span className="text-[9px] font-black uppercase text-red-400 w-6 shrink-0">Sub</span>
                                                            <input type="number" min={0} max={365} value={timerSubDays} onChange={(e) => setTimerSubDays(e.target.value)} placeholder="0" className="w-[44px] h-7 bg-black/40 border border-white/10 rounded-full px-1 text-center text-[11px] font-mono font-black text-white placeholder:text-gray-500 focus:outline-none focus:border-white/20 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
                                                            <span className="text-[9px] font-black text-gray-400">h</span>
                                                            <input type="number" min={0} max={23} value={timerSubHours} onChange={(e) => setTimerSubHours(e.target.value)} placeholder="0" className="w-[44px] h-7 bg-black/40 border border-white/10 rounded-full px-1 text-center text-[11px] font-mono font-black text-white placeholder:text-gray-500 focus:outline-none focus:border-white/20 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
                                                            <span className="text-[9px] font-black text-gray-400">j</span>
                                                            <input type="number" min={0} max={59} value={timerSubMin} onChange={(e) => setTimerSubMin(e.target.value)} placeholder="0" className="w-[44px] h-7 bg-black/40 border border-white/10 rounded-full px-1 text-center text-[11px] font-mono font-black text-white placeholder:text-gray-500 focus:outline-none focus:border-white/20 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
                                                            <span className="text-[9px] font-black text-gray-400">m</span>
                                                            <input type="number" min={0} max={59} value={timerSubSec} onChange={(e) => setTimerSubSec(e.target.value)} placeholder="0" className="w-[44px] h-7 bg-black/40 border border-white/10 rounded-full px-1 text-center text-[11px] font-mono font-black text-white placeholder:text-gray-500 focus:outline-none focus:border-white/20 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
                                                            <span className="text-[9px] font-black text-gray-400">d</span>
                                                            <button onClick={() => { const c = (parseInt(timerSubDays) || 0) * 86400 + (parseInt(timerSubHours) || 0) * 3600 + (parseInt(timerSubMin) || 0) * 60 + (parseInt(timerSubSec) || 0); if (c > 0) handleTimerSub(c); else { handleTimerSub(300); } }} className="ml-auto h-7 px-3 btn-primary border rounded-full text-[10px] font-black uppercase flex items-center gap-1 shrink-0"><Square className="w-3 h-3" />- {timerSubDays && parseInt(timerSubDays) ? `${timerSubDays}h ` : ''}{timerSubHours && parseInt(timerSubHours) ? `${timerSubHours}j ` : ''}{timerSubMin || 5}:{String(timerSubSec || 0).padStart(2, '0')}</button>
                                                        </div>
                                                        <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2 space-y-2">
                                                            <div className="flex items-center justify-between">
                                                                <span className="text-[9px] font-black uppercase text-violet-400 flex items-center gap-1">
                                                                    <Calendar className="w-3 h-3" /> Base Time dari Date
                                                                </span>
                                                                {timerToDate && (
                                                                    <span className="text-[9px] font-mono font-bold text-gray-400">
                                                                        {(() => {
                                                                            const sec = getTimerDateDiffSec(timerFromDate, timerToDate);
                                                                            const d = Math.floor(sec / 86400);
                                                                            const h = Math.floor((sec % 86400) / 3600);
                                                                            const m = Math.floor((sec % 3600) / 60);
                                                                            const s = sec % 60;
                                                                            return sec > 0 ? `${d > 0 ? `${d}h ` : ''}${h}j ${m}m ${s}d` : '0s';
                                                                        })()}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="space-y-1.5">
                                                                <div className="flex items-center gap-1.5">
                                                                    <span className="text-[9px] font-bold text-gray-400 w-8 shrink-0">From</span>
                                                                    <input
                                                                        type="datetime-local"
                                                                        value={timerFromDate}
                                                                        onChange={(e) => setTimerFromDate(e.target.value)}
                                                                        className="flex-1 min-w-0 h-6 bg-black/40 border border-white/10 rounded px-1.5 text-[10px] text-white font-mono focus:outline-none focus:border-white/20"
                                                                    />
                                                                    <button
 type="button"
 onClick={() => setTimerFromDate(toDatetimeLocalString())}
 className="h-6 px-1.5 btn-secondary border rounded text-[8px] font-black uppercase "
 title="Isi From dengan waktu saat ini"
 >
                                                                        Now
                                                                    </button>
                                                                </div>
                                                                <div className="flex items-center gap-1.5">
                                                                    <span className="text-[9px] font-bold text-gray-400 w-8 shrink-0">To</span>
                                                                    <input
                                                                        type="datetime-local"
                                                                        value={timerToDate}
                                                                        onChange={(e) => setTimerToDate(e.target.value)}
                                                                        className="flex-1 min-w-0 h-6 bg-black/40 border border-white/10 rounded px-1.5 text-[10px] text-white font-mono focus:outline-none focus:border-white/20"
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        onClick={handleTimerSetFromDates}
                                                                        className="h-6 px-2.5 btn-secondary rounded text-[9px] font-black uppercase flex items-center gap-1 shrink-0 shadow cursor-pointer"
                                                                        title="Hitung durasi dan set ke timer"
                                                                    >
                                                                        <Check className="w-3 h-3" /> Set
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="flex gap-1.5">
                                                        {['powerup', 'sleep', 'locked', 'paused'].map((m) => (
                                                            <button key={m} onClick={() => handleTimerControl('mode', { mode: m })} className={`flex-1 h-6 rounded-full text-[9px] font-black uppercase border ${activeTimer?.mode === m ? 'btn-primary ' : 'btn-secondary '}`}>{m}</button>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                            {tab.id === 'game' && (
                                                <div className="p-3 space-y-3 max-h-[380px] overflow-y-auto custom-scrollbar">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="flex items-center gap-2 min-w-0">
                                                            <Gamepad2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                                            <span className="text-white font-black text-[11px] uppercase tracking-widest">Trivia</span>
                                                        </div>
                                                        <div className="flex items-center gap-1.5 shrink-0">
                                                            <button
 onClick={() => gameSocketRef.current?.emit('game-get', { privateKey: privateKey || readStoredDockKey() || '', gameId: TRIVIA_GAME_ID })}
 className="w-7 h-7 grid place-items-center rounded-full btn-secondary border "
 title="Refresh status game"
 >
                                                                <RefreshCcw className="w-3 h-3" />
                                                            </button>
                                                            <a href={gameSettingsHref} className="h-7 px-2.5 rounded-full btn-primary text-[9px] font-black uppercase flex items-center">
                                                                Settings
                                                            </a>
                                                        </div>
                                                    </div>
                                                    <div className="grid grid-cols-4 gap-1.5">
                                                        <button onClick={() => sendGameCommand('start')} className="h-8 rounded-lg btn-primary text-[9px] font-black uppercase flex items-center justify-center gap-1">
                                                            <Play className="w-3 h-3" /> Start
                                                        </button>
                                                        <button onClick={() => sendGameCommand('stop')} className="h-8 rounded-lg btn-secondary border text-[9px] font-black uppercase flex items-center justify-center gap-1">
                                                            <Square className="w-3 h-3" /> Stop
                                                        </button>
                                                        <button onClick={() => sendGameCommand('skip')} className="h-8 rounded-lg btn-secondary border text-[9px] font-black uppercase flex items-center justify-center gap-1">
                                                            <SkipForward className="w-3 h-3" /> Skip
                                                        </button>
                                                        <button onClick={() => sendGameCommand('reset')} className="h-8 rounded-lg btn-secondary border text-[9px] font-black uppercase flex items-center justify-center gap-1">
                                                            <RotateCcw className="w-3 h-3" /> Reset
                                                        </button>
                                                    </div>
                                                    {gameStatus?.phase ? (
                                                        <>
                                                            <div className="flex items-center justify-between gap-2">
                                                                <span className="text-white font-black text-[12px] uppercase truncate">{gamePhase}</span>
                                                                <span className="shrink-0 px-2 py-1 rounded-md bg-white/10 text-[9px] font-black text-gray-300">{gameTopic?.label || gameStatus.topic || '-'}</span>
                                                            </div>
                                                            <div className="grid grid-cols-3 gap-1.5 text-center">
                                                                <div className="bg-white/5 rounded-lg py-2">
                                                                    <div className="text-white font-black text-[13px] leading-none">{gameStatus.qIndex || 0}<span className="text-gray-500 text-[9px]">/{gameStatus.total || 0}</span></div>
                                                                    <div className="text-gray-500 text-[8px] font-bold uppercase mt-1">Soal</div>
                                                                </div>
                                                                <div className="bg-white/5 rounded-lg py-2">
                                                                    <div className="text-white font-black text-[13px] leading-none">{gameStatus.players || 0}</div>
                                                                    <div className="text-gray-500 text-[8px] font-bold uppercase mt-1">Pemain</div>
                                                                </div>
                                                                <div className="bg-white/5 rounded-lg py-2">
                                                                    <div className="text-white font-black text-[13px] leading-none">{gameStatus.round || 1}</div>
                                                                    <div className="text-gray-500 text-[8px] font-bold uppercase mt-1">Ronde</div>
                                                                </div>
                                                            </div>
                                                            {gameStatus.question && (
                                                                <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-white text-[15px] font-bold leading-snug line-clamp-3">
                                                                    {gameStatus.question}
                                                                </div>
                                                            )}
                                                            {gameStatus.leaderboard && gameStatus.leaderboard.length > 0 && (
                                                                <div className="space-y-1.5">
                                                                    <div className="text-gray-500 text-[9px] font-black uppercase tracking-widest">Leaderboard</div>
                                                                    {gameStatus.leaderboard.map((player, index) => (
                                                                        <div key={`${player.username}-${index}`} className="flex items-center gap-2 rounded-lg border border-white/5 bg-white/[0.03] px-2.5 py-1.5">
                                                                            <span className={`w-5 h-5 rounded-full grid place-items-center text-[9px] font-black ${index === 0 ? 'bg-amber-400 text-black' : 'bg-white/10 text-gray-300'}`}>
                                                                                {index + 1}
                                                                            </span>
                                                                            <span className="flex-1 min-w-0 truncate text-gray-200 text-[11px] font-bold">{player.username}</span>
                                                                            <span className="text-emerald-300 text-[10px] font-black tabular-nums">{player.score.toLocaleString('id-ID')}</span>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                            {gameStatus.fallback && <div className="text-amber-400 text-[9px] font-bold">Menggunakan soal demo</div>}
                                                        </>
                                                    ) : (
                                                        <div className="min-h-[72px] flex items-center justify-center rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-4 text-center text-gray-500 text-[10px] leading-relaxed">
                                                            Belum ada game aktif. Mulai Trivia dari Settings untuk melihat status di sini.
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                            {tab.id === 'music' && (
                                                <div className="p-3 max-h-[380px] overflow-y-auto custom-scrollbar">
                                                    <MusicControl
                                                        getRoom={() => privateKey || readStoredDockKey(true) || ''}
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>
                            <div className="flex items-center justify-center gap-1.5 py-1.5 bg-black/20 border-t border-white/5">
                                {visibleTabs.map((_, i) => <span key={i} className={`h-1.5 rounded-full transition-all ${i === safeIndex ? 'w-6 bg-white' : 'w-1.5 bg-white/30'}`} />)}
                                <span className="ml-2 text-[10px] text-gray-500 font-bold hidden sm:inline">swipe ↔</span>
                            </div>
                        </div>
                    </div>
                );
            })()}

            {/* Create Poll Modal */}
            <div
                className={`fixed inset-0 z-[9999] flex items-center justify-center p-4 transition-all duration-300 ${layout.createPoll ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
                    }`}
            >
                <div
                    className={`absolute inset-0 bg-black/60 transition-opacity duration-300 ${layout.createPoll ? "opacity-100" : "opacity-0"
                        }`}
                    onClick={closeCreatePoll}
                />
                <div className={`relative poll-modal-content bg-[#161616] border border-white/10 rounded-2xl w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-hidden flex flex-col transition-all duration-300 ${layout.createPoll ? "scale-100 opacity-100" : "scale-95 opacity-0"
                    }`}>
                    <div className="px-5 sm:px-6 py-4 border-b border-white/10 bg-gradient-to-r from-purple-900/20 to-transparent flex items-center justify-between gap-3 shrink-0">
                        <div className="flex min-w-0 items-center gap-3">
                            <div className="p-2 bg-purple-500/20 rounded-lg shrink-0">
                                <ChartBar className="w-5 h-5 text-purple-400" />
                            </div>
                            <div className="min-w-0">
                                <h2 className="text-white font-black uppercase text-sm truncate">Create New Poll</h2>
                                <p className="text-gray-500 text-[10px] truncate">Broadcast to Twitch &amp; YouTube</p>
                            </div>
                        </div>
                        <button
                            onClick={closeCreatePoll}
                            aria-label="Tutup"
                            className="-mr-2 grid h-9 w-9 shrink-0 place-items-center rounded-lg text-gray-500 transition-colors hover:bg-white/10 hover:text-white active:bg-white/15"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>

                    <div className="p-5 sm:p-6 space-y-4 flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar">
                        <Polling ref={pollingRef} />
                        <div>
                            <Label className="block text-gray-400 font-bold uppercase text-[9px] mb-1.5">Durasi (Detik)</Label>
                            <input
                                type="number"
                                className="w-full rounded-lg px-3 py-2 text-sm font-medium"
                                value={pollDuration}
                                onChange={(e) => setPollDuration(parseInt(e.target.value) || 0)}
                                min="15"
                                max="3600"
                            />
                        </div>
                    </div>

                    <div className="px-5 sm:px-6 py-4 border-t border-white/10 bg-black/20 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between shrink-0">
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                            <input type="checkbox" checked={showPoll} onChange={handleToggleShowPoll} className="w-4 h-4 accent-violet-600" />
                            <span className="text-[11px] font-bold text-gray-300 flex items-center gap-1">{showPoll ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />} Show poll di OBS</span>
                        </label>
                        <div className="flex w-full gap-3 sm:w-auto">
                            <button onClick={closeCreatePoll} className="flex-1 px-4 py-2 rounded-lg font-bold text-gray-400 text-[10px] uppercase hover:bg-white/5 transition-colors sm:flex-none">
                                Batal
                            </button>
                            <button onClick={handleCreatePoll} className="flex-1 px-6 py-2 rounded-lg font-black text-[10px] uppercase btn-primary transition-all flex items-center justify-center gap-2 sm:flex-none">
                                Start Poll
                            </button>
                        </div>
                    </div>
                </div>
            </div>
            <ConfirmModal open={confirmState.open} onClose={() => setConfirmState(s => ({ ...s, open: false }))} onConfirm={() => { confirmState.onConfirm(); setConfirmState(s => ({ ...s, open: false })) }} title={confirmState.title} description={confirmState.description} variant={confirmState.variant} />
        </div>
    );
}
