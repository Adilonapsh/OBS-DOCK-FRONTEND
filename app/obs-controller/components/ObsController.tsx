'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { io, type Socket } from "socket.io-client";
import {
    AlertCircle,
    Camera,
    Check,
    ChevronLeft,
    Circle,
    Eye,
    EyeOff,
    Film,
    Folder,
    Gamepad2,
    Globe,
    Image as ImageIcon,
    Layers,
    LayoutGrid,
    List,
    Loader2,
    Monitor,
    Music,
    RefreshCcw,
    Repeat,
    Search,
    Settings2,
    SlidersHorizontal,
    Type,
    Video,
    Wifi,
    WifiOff,
    X,
} from "lucide-react";
import { gooeyToast } from "goey-toast";
import ThemeToggle from "@/app/components/ThemeToggle";
import ConfirmModal from "@/app/components/ConfirmModal";
import { getSocketUrl } from "@/app/widgets/_shared/utils/socket";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

type ObsScene = {
    name: string;
    index: number;
};

type ObsSource = {
    id: number;
    name: string;
    enabled: boolean;
    index: number;
    kind?: string;
    isGroup: boolean;
};

type BackendStatus = "DISCONNECTED" | "CONNECTING" | "CONNECTED";
type ConnectionStatus = "DISCONNECTED" | "CONNECTING" | "WAITING" | "CONNECTED";
type ViewMode = "list" | "grid";

type ControllerState = {
    streamActive: boolean;
    streamTime: string;
    recordActive: boolean;
    recordTime: string;
    virtualCamActive: boolean;
    replayBufferActive: boolean;
    studioMode: boolean;
    programScene: string;
    previewScene: string;
    scenes: ObsScene[];
    sources: ObsSource[];
};

type PendingRequest = {
    resolve: (value: unknown) => void;
    reject: (reason?: unknown) => void;
    timer: ReturnType<typeof setTimeout>;
};

type ObsSceneListResponse = {
    scenes?: Array<Record<string, unknown>>;
    currentProgramSceneName?: string;
    currentPreviewSceneName?: string;
};

type ObsSceneItemListResponse = {
    sceneItems?: Array<Record<string, unknown>>;
};

type ObsOutputStatusResponse = {
    outputActive?: boolean;
    outputTimecode?: string;
    outputDuration?: number;
};

type OutputClock = {
    active: boolean;
    baseSeconds: number;
    syncedAt: number;
};

type ObsStudioModeResponse = {
    studioModeEnabled?: boolean;
};

type ObsEventPayload = {
    eventType?: string;
    eventData?: Record<string, unknown>;
};

type ObsResponsePayload = {
    requestId?: string;
    response?: unknown;
    error?: string;
};

type ObsScreenshotResponse = {
    imageData?: string;
};

// Preferensi toggle live preview (per perangkat).
const PREVIEW_LS = "obs-controller:live-preview";
const PREVIEW_REFRESH_MS = 5000;

function readPreviewPref(): boolean {
    if (typeof window === "undefined") return true;
    try {
        return localStorage.getItem(PREVIEW_LS) !== "0";
    } catch {
        return true;
    }
}

const INITIAL_STATE: ControllerState = {
    streamActive: false,
    streamTime: "00:00:00",
    recordActive: false,
    recordTime: "00:00:00",
    virtualCamActive: false,
    replayBufferActive: false,
    studioMode: false,
    programScene: "",
    previewScene: "",
    scenes: [],
    sources: [],
};

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function readRoomKey(): string {
    if (typeof window === "undefined") return "";
    try {
        const params = new URLSearchParams(window.location.search);
        const fromUrl = (params.get("key") || params.get("privateKey") || "").trim();
        if (fromUrl) return fromUrl;
        return (
            sessionStorage.getItem("dock_private_verified") ||
            sessionStorage.getItem("bypass_private_key") ||
            localStorage.getItem("dock_private_key") ||
            ""
        );
    } catch {
        return "";
    }
}

function shortKey(key: string): string {
    if (!key) return "-";
    if (key.length <= 14) return key;
    return `${key.slice(0, 6)}…${key.slice(-4)}`;
}

function parseTimecodeSeconds(value?: string, durationMs?: number): number {
    if (typeof durationMs === "number" && Number.isFinite(durationMs) && durationMs >= 0) {
        return Math.floor(durationMs / 1000);
    }
    if (!value) return 0;
    const parts = value.split(":");
    if (parts.length < 3) return 0;
    const h = parseInt(parts[0], 10) || 0;
    const m = parseInt(parts[1], 10) || 0;
    const s = Math.floor(parseFloat(parts[2]) || 0);
    return Math.max(0, h * 3600 + m * 60 + s);
}

function formatSeconds(totalSeconds: number): string {
    const sec = Math.max(0, Math.floor(totalSeconds));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function normalizeScenes(raw: Array<Record<string, unknown>>): ObsScene[] {
    return [...raw]
        .map((scene) => ({
            name: String(scene?.sceneName ?? ""),
            index: Number(scene?.sceneIndex ?? 0),
        }))
        .filter((scene) => scene.name)
        .sort((a, b) => b.index - a.index);
}

function normalizeSources(raw: Array<Record<string, unknown>>): ObsSource[] {
    return [...raw]
        .map((item) => ({
            id: Number(item?.sceneItemId),
            name: String(item?.sourceName ?? ""),
            enabled: item?.sceneItemEnabled !== false,
            index: Number(item?.sceneItemIndex ?? 0),
            kind: typeof item?.inputKind === "string" ? item.inputKind : undefined,
            isGroup: !!item?.isGroup,
        }))
        .filter((item) => Number.isFinite(item.id) && item.name)
        .sort((a, b) => b.index - a.index);
}

function toastError(error: unknown) {
    const message = error instanceof Error ? error.message : String(error || "Terjadi kesalahan");
    gooeyToast.error(message);
}

function SourceIcon({ kind, isGroup }: { kind?: string; isGroup: boolean }) {
    const k = (kind || "").toLowerCase();
    const cls = "w-3.5 h-3.5";

    if (isGroup || k === "group") return <Folder className={cls} />;
    if (k.includes("browser") || k.includes("web")) return <Globe className={cls} />;
    if (k.includes("image")) return <ImageIcon className={cls} />;
    if (k.includes("text") || k.includes("caption")) return <Type className={cls} />;
    if (k.includes("game")) return <Gamepad2 className={cls} />;
    if (k.includes("monitor") || k.includes("display") || k.includes("window")) return <Monitor className={cls} />;
    if (k.includes("camera")) return <Camera className={cls} />;
    if (k.includes("ffmpeg") || k.includes("vlc") || k.includes("media")) return <Film className={cls} />;
    if (
        k.includes("audio") ||
        k.startsWith("wasapi") ||
        k.startsWith("coreaudio") ||
        k.startsWith("pulse") ||
        k.startsWith("alsa") ||
        k.includes("input_capture")
    ) {
        return <Music className={cls} />;
    }
    return <Layers className={cls} />;
}

/* -------------------------------------------------------------------------- */
/* Small UI pieces                                                            */
/* -------------------------------------------------------------------------- */

function OutputCard({
    title,
    active,
    activeText,
    time,
    icon,
    accent,
    onClick,
    disabled,
}: {
    title: string;
    active: boolean;
    activeText: string;
    time?: string;
    icon: ReactNode;
    accent: "red" | "rose" | "blue" | "amber";
    onClick: () => void;
    disabled?: boolean;
}) {
    const tones = {
        red: {
            card: "border-red-500/35 bg-red-500/[0.07]",
            icon: "bg-red-500/15 text-red-400",
            text: "text-red-400",
            badge: "bg-red-500/15 text-red-400",
        },
        rose: {
            card: "border-rose-500/35 bg-rose-500/[0.07]",
            icon: "bg-rose-500/15 text-rose-400",
            text: "text-rose-400",
            badge: "bg-rose-500/15 text-rose-400",
        },
        blue: {
            card: "border-cyan-500/35 bg-cyan-500/[0.07]",
            icon: "bg-cyan-500/15 text-cyan-400",
            text: "text-cyan-400",
            badge: "bg-cyan-500/15 text-cyan-400",
        },
        amber: {
            card: "border-amber-500/35 bg-amber-500/[0.07]",
            icon: "bg-amber-500/15 text-amber-400",
            text: "text-amber-400",
            badge: "bg-amber-500/15 text-amber-400",
        },
    }[accent];

    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            className={`group relative overflow-hidden rounded-2xl border p-4 text-left transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${
                active ? tones.card : "border-white/5 bg-[#161616] hover:border-white/15"
            }`}
        >
            <div className="flex items-start justify-between gap-2">
                <span className={`grid h-9 w-9 place-items-center rounded-xl ${active ? tones.icon : "bg-white/5 text-gray-400"}`}>
                    {icon}
                </span>
                <span className={`rounded-full px-2 py-1 text-[8px] font-black uppercase tracking-widest ${active ? tones.badge : "bg-white/5 text-gray-500"}`}>
                    {active ? activeText : "OFF"}
                </span>
            </div>
            <h3 className="mt-3 text-[9px] font-black uppercase tracking-widest text-gray-400">{title}</h3>
            <div className="mt-1 flex items-end justify-between gap-2">
                <span className={`font-mono-custom text-[13px] font-black ${active ? tones.text : "text-gray-600"}`}>
                    {active ? activeText : "STOPPED"}
                </span>
                {time ? <span className="font-mono-custom text-[11px] text-gray-400">{time}</span> : null}
            </div>
        </button>
    );
}

function EmptyState({ title, hint }: { title: string; hint: string }) {
    return (
        <div className="grid min-h-[180px] place-items-center px-6 py-10 text-center">
            <div>
                <p className="text-[11px] font-black uppercase tracking-widest text-gray-400">{title}</p>
                <p className="mt-1 text-[10px] leading-relaxed text-gray-600">{hint}</p>
            </div>
        </div>
    );
}

function ViewToggle({ value, onChange }: { value: ViewMode; onChange: (value: ViewMode) => void }) {
    const buttonClass = "grid h-6 w-6 place-items-center rounded-md transition-colors";

    return (
        <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-white/10 bg-white/5 p-0.5">
            <button
                type="button"
                onClick={() => onChange("list")}
                aria-pressed={value === "list"}
                title="Tampilan list"
                className={`${buttonClass} ${value === "list" ? "bg-blue-500/20 text-blue-300" : "text-gray-500 hover:text-white"}`}
            >
                <List className="h-3 w-3" />
            </button>
            <button
                type="button"
                onClick={() => onChange("grid")}
                aria-pressed={value === "grid"}
                title="Tampilan grid"
                className={`${buttonClass} ${value === "grid" ? "bg-blue-500/20 text-blue-300" : "text-gray-500 hover:text-white"}`}
            >
                <LayoutGrid className="h-3 w-3" />
            </button>
        </div>
    );
}

function SceneButton({
    scene,
    programScene,
    previewScene,
    studioMode,
    view,
    onSelect,
}: {
    scene: ObsScene;
    programScene: string;
    previewScene: string;
    studioMode: boolean;
    view: ViewMode;
    onSelect: (sceneName: string) => void;
}) {
    const isProgram = scene.name === programScene;
    const isPreview = scene.name === previewScene;
    const isActive = studioMode ? isPreview : isProgram;
    const label = isProgram && studioMode ? "PGM" : isPreview && studioMode ? "PVW" : scene.index + 1;
    const showLive = studioMode && isProgram && !isPreview;
    const cardClass = isActive
        ? "border-blue-500/60 bg-blue-500/15 text-white ring-1 ring-inset ring-blue-500/30"
        : "border-white/5 bg-white/[0.03] text-gray-300 hover:border-blue-500/40 hover:bg-blue-500/10";
    const badgeClass = isActive ? "bg-blue-500/25 text-blue-200" : "bg-white/5 text-gray-500";

    if (view === "grid") {
        return (
            <button
                type="button"
                onClick={() => onSelect(scene.name)}
                title={scene.name}
                className={`flex min-h-[74px] w-full flex-col items-start justify-between gap-2 rounded-xl border p-2.5 text-left transition-colors ${cardClass}`}
            >
                <div className="flex w-full items-center justify-between gap-1">
                    <span className={`grid h-5 min-w-5 place-items-center rounded-md px-1 text-[7px] font-black ${badgeClass}`}>
                        {label}
                    </span>
                    {isActive ? (
                        <Check className="h-3 w-3 shrink-0 text-blue-300" />
                    ) : showLive ? (
                        <span className="rounded-full bg-white/10 px-1 py-0.5 text-[6px] font-black uppercase tracking-widest text-gray-400">
                            Live
                        </span>
                    ) : null}
                </div>
                <span className="line-clamp-2 w-full break-words text-[10px] font-bold leading-tight">{scene.name}</span>
            </button>
        );
    }

    return (
        <button
            type="button"
            onClick={() => onSelect(scene.name)}
            title={scene.name}
            className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${cardClass}`}
        >
            <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-lg text-[8px] font-black ${badgeClass}`}>
                {label}
            </span>
            <span className="min-w-0 flex-1 truncate text-[11px] font-bold">{scene.name}</span>
            {isActive ? <Check className="h-3.5 w-3.5 shrink-0 text-blue-300" /> : null}
            {showLive ? (
                <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[7px] font-black uppercase tracking-widest text-gray-400">
                    Live
                </span>
            ) : null}
        </button>
    );
}

function SourceButton({
    source,
    view,
    onToggle,
}: {
    source: ObsSource;
    view: ViewMode;
    onToggle: (source: ObsSource) => void;
}) {
    const cardClass = source.enabled
        ? "border-white/5 bg-white/[0.03] text-gray-200 hover:border-blue-500/40 hover:bg-blue-500/10"
        : "border-white/5 bg-black/20 text-gray-500 hover:border-blue-500/30 hover:bg-blue-500/[0.06]";
    const title = source.enabled ? `Sembunyikan ${source.name}` : `Tampilkan ${source.name}`;

    if (view === "grid") {
        return (
            <button
                type="button"
                onClick={() => onToggle(source)}
                title={title}
                className={`flex min-h-[74px] w-full flex-col items-start justify-between gap-2 rounded-xl border p-2.5 text-left transition-colors ${cardClass}`}
            >
                <div className="flex w-full items-center justify-between">
                    <span className={`grid h-7 w-7 place-items-center rounded-lg ${source.enabled ? "bg-white/5 text-gray-300" : "bg-white/[0.02] text-gray-600"}`}>
                        <SourceIcon kind={source.kind} isGroup={source.isGroup} />
                    </span>
                    <span className={`grid h-6 w-6 place-items-center rounded-md ${source.enabled ? "bg-green-500/10 text-green-400" : "bg-white/5 text-gray-600"}`}>
                        {source.enabled ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                    </span>
                </div>
                <span className={`line-clamp-2 w-full break-words text-[10px] font-bold leading-tight ${source.enabled ? "" : "line-through decoration-gray-600"}`}>
                    {source.name}
                </span>
            </button>
        );
    }

    return (
        <button
            type="button"
            onClick={() => onToggle(source)}
            title={title}
            className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${cardClass}`}
        >
            <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${source.enabled ? "bg-white/5 text-gray-300" : "bg-white/[0.02] text-gray-600"}`}>
                <SourceIcon kind={source.kind} isGroup={source.isGroup} />
            </span>
            <span className={`min-w-0 flex-1 truncate text-[11px] font-bold ${source.enabled ? "" : "line-through decoration-gray-600"}`}>
                {source.name}
            </span>
            <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${source.enabled ? "bg-green-500/10 text-green-400" : "bg-white/5 text-gray-600"}`}>
                {source.enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            </span>
        </button>
    );
}

function SearchField({
    value,
    onChange,
    placeholder,
}: {
    value: string;
    onChange: (value: string) => void;
    placeholder: string;
}) {
    return (
        <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-gray-500" />
            <input
                type="text"
                value={value}
                onChange={(event) => onChange(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key === "Escape") onChange("");
                }}
                placeholder={placeholder}
                className="h-8 w-full rounded-xl border border-white/10 bg-white/5 pl-7 pr-7 text-[10px] font-bold text-white outline-none transition-colors placeholder:text-gray-600 focus:border-cyan-500/50"
            />
            {value ? (
                <button
                    type="button"
                    onClick={() => onChange("")}
                    title="Bersihkan pencarian"
                    className="absolute right-1.5 top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded-md text-gray-500 transition-colors hover:bg-white/10 hover:text-white"
                >
                    <X className="h-3 w-3" />
                </button>
            ) : null}
        </div>
    );
}

/* -------------------------------------------------------------------------- */
/* Main component                                                             */
/* -------------------------------------------------------------------------- */

export default function ObsController() {
    const [state, setState] = useState<ControllerState>(INITIAL_STATE);
    const [room, setRoom] = useState("");
    const [roomInput, setRoomInput] = useState("");
    const [backendStatus, setBackendStatus] = useState<BackendStatus>("DISCONNECTED");
    const [hostOnline, setHostOnline] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [sceneQuery, setSceneQuery] = useState("");
    const [sourceQuery, setSourceQuery] = useState("");
    const [sceneView, setSceneView] = useState<ViewMode>("list");
    const [sourceView, setSourceView] = useState<ViewMode>("list");
    const [previewOn, setPreviewOn] = useState<boolean>(() => readPreviewPref());
    const [previewSrc, setPreviewSrc] = useState("");
    const [previewUpdatedAt, setPreviewUpdatedAt] = useState(0);
    const [previewLoading, setPreviewLoading] = useState(false);
    const [previewError, setPreviewError] = useState<string | null>(null);
    const [confirm, setConfirm] = useState<{ open: boolean; title: string; description: string; onConfirm: () => void }>({
        open: false,
        title: "",
        description: "",
        onConfirm: () => { },
    });

    const socketRef = useRef<Socket | null>(null);
    const pendingRef = useRef<Map<string, PendingRequest>>(new Map());
    const requestSeqRef = useRef(0);
    const mountedRef = useRef(true);
    const hostOnlineRef = useRef(false);
    const roomRef = useRef("");
    const previewBusyRef = useRef(false);

    // Clock lokal untuk counter streaming & recording (tidak perlu emit tiap detik)
    const streamClockRef = useRef<OutputClock>({ active: false, baseSeconds: 0, syncedAt: 0 });
    const recordClockRef = useRef<OutputClock>({ active: false, baseSeconds: 0, syncedAt: 0 });

    const studioModeRef = useRef(false);
    const programSceneRef = useRef("");
    const previewSceneRef = useRef("");
    const activeSceneRef = useRef("");

    const syncStreamClock = useCallback((active: boolean, baseSeconds = 0) => {
        streamClockRef.current = { active, baseSeconds: Math.max(0, baseSeconds), syncedAt: Date.now() };
    }, []);

    const syncRecordClock = useCallback((active: boolean, baseSeconds = 0) => {
        recordClockRef.current = { active, baseSeconds: Math.max(0, baseSeconds), syncedAt: Date.now() };
    }, []);

    /* ----------------------------- state helpers ---------------------------- */

    const applyState = useCallback((updater: (prev: ControllerState) => ControllerState) => {
        if (!mountedRef.current) return;
        setState((prev) => {
            const next = updater(prev);
            studioModeRef.current = next.studioMode;
            programSceneRef.current = next.programScene;
            previewSceneRef.current = next.previewScene;
            activeSceneRef.current = next.studioMode ? next.previewScene : next.programScene;
            return next;
        });
    }, []);

    /* --------------------------- relay request ------------------------------ */

    const sendRequest = useCallback(<T,>(requestType: string, requestData?: Record<string, unknown>, timeoutMs = 8000): Promise<T> => {
        return new Promise<T>((resolve, reject) => {
            const socket = socketRef.current;
            if (!socket || !socket.connected) {
                reject(new Error("Backend belum terhubung"));
                return;
            }
            if (!hostOnlineRef.current) {
                // Minta backend memeriksa ulang / memicu Dock mendaftar ulang
                // sebagai host (mis. entri host hilang setelah controller refresh).
                socket.emit("obs-host-status-get", { privateKey: roomRef.current });
                reject(new Error("Dock host belum terhubung. Buka /dock di komputer yang menjalankan OBS."));
                return;
            }

            const requestId = `obs_ctrl_${Date.now()}_${++requestSeqRef.current}`;
            const timer = setTimeout(() => {
                pendingRef.current.delete(requestId);
                reject(new Error(`Request ${requestType} timeout`));
            }, timeoutMs);

            pendingRef.current.set(requestId, {
                resolve: (value) => resolve(value as T),
                reject,
                timer,
            });

            socket.emit("obs-command", {
                privateKey: roomRef.current,
                requestId,
                requestType,
                requestData,
            });
        });
    }, []);

    const rejectPending = useCallback((reason: string) => {
        for (const [, pending] of pendingRef.current) {
            clearTimeout(pending.timer);
            pending.reject(new Error(reason));
        }
        pendingRef.current.clear();
    }, []);

    const handleResponse = useCallback((payload: ObsResponsePayload | undefined) => {
        const requestId = String(payload?.requestId || "");
        if (!requestId) return;

        const pending = pendingRef.current.get(requestId);
        if (!pending) return;

        clearTimeout(pending.timer);
        pendingRef.current.delete(requestId);

        if (payload?.error) {
            pending.reject(new Error(payload.error));
        } else {
            pending.resolve(payload?.response ?? {});
        }
    }, []);

    /* --------------------------- scenes and sources ------------------------- */

    const loadSources = useCallback(async (sceneName: string) => {
        if (!sceneName) {
            applyState((prev) => ({ ...prev, sources: [] }));
            return;
        }

        try {
            const response = await sendRequest<ObsSceneItemListResponse>("GetSceneItemList", { sceneName });
            if (activeSceneRef.current !== sceneName) return;
            const sources = normalizeSources(response.sceneItems ?? []);
            applyState((prev) => ({ ...prev, sources }));
        } catch {
            // active scene may have changed while the request was in flight
        }
    }, [applyState, sendRequest]);

    const refreshScenes = useCallback(async () => {
        try {
            const response = await sendRequest<ObsSceneListResponse>("GetSceneList");
            const scenes = normalizeScenes(response.scenes ?? []);
            const programScene = String(response.currentProgramSceneName || "");
            const previewScene = String(response.currentPreviewSceneName || "");

            programSceneRef.current = programScene;
            previewSceneRef.current = previewScene;
            applyState((prev) => ({ ...prev, scenes, programScene, previewScene }));

            const active = studioModeRef.current ? previewScene : programScene;
            if (active) await loadSources(active);
        } catch {
            // ignore refresh errors, connection status already reflects the state
        }
    }, [applyState, loadSources, sendRequest]);

    const bootstrap = useCallback(async () => {
        try {
            const [sceneRes, streamRes, recordRes, vcamRes, replayRes, studioRes] = await Promise.all([
                sendRequest<ObsSceneListResponse>("GetSceneList"),
                sendRequest<ObsOutputStatusResponse>("GetStreamStatus"),
                sendRequest<ObsOutputStatusResponse>("GetRecordStatus"),
                sendRequest<ObsOutputStatusResponse>("GetVirtualCamStatus"),
                sendRequest<ObsOutputStatusResponse>("GetReplayBufferStatus"),
                sendRequest<ObsStudioModeResponse>("GetStudioModeEnabled"),
            ]);

            const scenes = normalizeScenes(sceneRes.scenes ?? []);
            const programScene = String(sceneRes.currentProgramSceneName || "");
            const previewScene = String(sceneRes.currentPreviewSceneName || "");
            const studioMode = !!studioRes.studioModeEnabled;
            const streamActive = !!streamRes.outputActive;
            const recordActive = !!recordRes.outputActive;
            const streamSec = streamActive ? parseTimecodeSeconds(streamRes.outputTimecode, streamRes.outputDuration) : 0;
            const recordSec = recordActive ? parseTimecodeSeconds(recordRes.outputTimecode, recordRes.outputDuration) : 0;

            syncStreamClock(streamActive, streamSec);
            syncRecordClock(recordActive, recordSec);

            studioModeRef.current = studioMode;
            programSceneRef.current = programScene;
            previewSceneRef.current = previewScene;
            activeSceneRef.current = studioMode ? previewScene : programScene;

            applyState((prev) => ({
                ...prev,
                scenes,
                programScene,
                previewScene,
                studioMode,
                streamActive,
                streamTime: streamActive ? formatSeconds(streamSec) : "00:00:00",
                recordActive,
                recordTime: recordActive ? formatSeconds(recordSec) : "00:00:00",
                virtualCamActive: !!vcamRes.outputActive,
                replayBufferActive: !!replayRes.outputActive,
            }));

            setError(null);
            if (activeSceneRef.current) await loadSources(activeSceneRef.current);
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    }, [applyState, loadSources, sendRequest, syncRecordClock, syncStreamClock]);

    /* ------------------------------- events --------------------------------- */

    const handleEvent = useCallback((payload: ObsEventPayload | undefined) => {
        const eventType = payload?.eventType;
        const eventData = payload?.eventData ?? {};

        switch (eventType) {
            case "StreamStateChanged": {
                const active = !!eventData.outputActive;
                const outputState = String(eventData.outputState || "");
                if (active) {
                    if (outputState === "OBS_WEBSOCKET_OUTPUT_STARTED") {
                        syncStreamClock(true, 0);
                        applyState((prev) => ({ ...prev, streamActive: true, streamTime: "00:00:00" }));
                    } else {
                        applyState((prev) => ({ ...prev, streamActive: true }));
                        void sendRequest<ObsOutputStatusResponse>("GetStreamStatus")
                            .then((res) => {
                                const sec = res.outputActive ? parseTimecodeSeconds(res.outputTimecode, res.outputDuration) : 0;
                                syncStreamClock(!!res.outputActive, sec);
                                applyState((prev) => ({
                                    ...prev,
                                    streamActive: !!res.outputActive,
                                    streamTime: res.outputActive ? formatSeconds(sec) : "00:00:00",
                                }));
                            })
                            .catch(() => {});
                    }
                } else {
                    syncStreamClock(false, 0);
                    applyState((prev) => ({ ...prev, streamActive: false, streamTime: "00:00:00" }));
                }
                break;
            }
            case "RecordStateChanged": {
                const active = !!eventData.outputActive;
                const outputState = String(eventData.outputState || "");
                if (outputState === "OBS_WEBSOCKET_OUTPUT_PAUSED") {
                    recordClockRef.current.active = false;
                    applyState((prev) => ({ ...prev, recordActive: false }));
                } else if (active) {
                    if (outputState === "OBS_WEBSOCKET_OUTPUT_STARTED") {
                        syncRecordClock(true, 0);
                        applyState((prev) => ({ ...prev, recordActive: true, recordTime: "00:00:00" }));
                    } else {
                        applyState((prev) => ({ ...prev, recordActive: true }));
                        void sendRequest<ObsOutputStatusResponse>("GetRecordStatus")
                            .then((res) => {
                                const sec = res.outputActive ? parseTimecodeSeconds(res.outputTimecode, res.outputDuration) : 0;
                                syncRecordClock(!!res.outputActive, sec);
                                applyState((prev) => ({
                                    ...prev,
                                    recordActive: !!res.outputActive,
                                    recordTime: res.outputActive ? formatSeconds(sec) : "00:00:00",
                                }));
                            })
                            .catch(() => {});
                    }
                } else {
                    syncRecordClock(false, 0);
                    applyState((prev) => ({ ...prev, recordActive: false, recordTime: "00:00:00" }));
                }
                break;
            }
            case "VirtualCamStateChanged": {
                const active = eventData.outputState === "OBS_WEBSOCKET_OUTPUT_STARTED" || !!eventData.outputActive;
                applyState((prev) => ({ ...prev, virtualCamActive: active }));
                break;
            }
            case "ReplayBufferStateChanged": {
                applyState((prev) => ({ ...prev, replayBufferActive: !!eventData.outputActive }));
                break;
            }
            case "StudioModeStateChanged": {
                const enabled = !!eventData.studioModeEnabled;
                studioModeRef.current = enabled;
                activeSceneRef.current = enabled ? previewSceneRef.current : programSceneRef.current;
                applyState((prev) => ({ ...prev, studioMode: enabled }));
                void refreshScenes();
                break;
            }
            case "CurrentProgramSceneChanged": {
                const sceneName = String(eventData.sceneName || "");
                programSceneRef.current = sceneName;
                if (!studioModeRef.current) activeSceneRef.current = sceneName;
                applyState((prev) => ({
                    ...prev,
                    programScene: sceneName,
                    ...(prev.studioMode ? {} : { sources: [] }),
                }));
                if (!studioModeRef.current) void loadSources(sceneName);
                break;
            }
            case "CurrentPreviewSceneChanged": {
                const sceneName = String(eventData.sceneName || "");
                previewSceneRef.current = sceneName;
                if (studioModeRef.current) activeSceneRef.current = sceneName;
                applyState((prev) => ({
                    ...prev,
                    previewScene: sceneName,
                    ...(prev.studioMode ? { sources: [] } : {}),
                }));
                if (studioModeRef.current) void loadSources(sceneName);
                break;
            }
            case "SceneListChanged": {
                void refreshScenes();
                break;
            }
            case "SceneItemEnableStateChanged": {
                const sceneName = String(eventData.sceneName || "");
                if (sceneName && sceneName !== activeSceneRef.current) break;
                const sceneItemId = Number(eventData.sceneItemId);
                applyState((prev) => ({
                    ...prev,
                    sources: prev.sources.map((source) =>
                        source.id === sceneItemId ? { ...source, enabled: !!eventData.sceneItemEnabled } : source
                    ),
                }));
                break;
            }
            case "SceneItemCreated":
            case "SceneItemRemoved":
            case "SceneItemListRechanged": {
                const sceneName = String(eventData.sceneName || "");
                if (sceneName && sceneName === activeSceneRef.current) void loadSources(sceneName);
                break;
            }
            default:
                break;
        }
    }, [applyState, loadSources, refreshScenes, sendRequest, syncRecordClock, syncStreamClock]);

    /* ------------------------------ connection ------------------------------ */

    const connectSocket = useCallback((roomKey: string) => {
        const key = (roomKey || "").trim() || '';
        roomRef.current = key;
        setRoom(key);
        setRoomInput(key);
        setError(null);
        syncStreamClock(false, 0);
        syncRecordClock(false, 0);
        rejectPending("Koneksi ke dock diputus");
        hostOnlineRef.current = false;
        setHostOnline(false);

        if (socketRef.current) {
            socketRef.current.removeAllListeners();
            socketRef.current.disconnect();
            socketRef.current = null;
        }

        setBackendStatus("CONNECTING");

        const socket = io(getSocketUrl(), {
            transports: ["websocket", "polling"],
            reconnection: true,
            reconnectionAttempts: Infinity,
            reconnectionDelay: 800,
            reconnectionDelayMax: 5000,
            timeout: 15000,
        });
        socketRef.current = socket;

        socket.on("connect", () => {
            setBackendStatus("CONNECTED");
            socket.emit("join-room", key);
            socket.emit("obs-host-status-get", { privateKey: key });
        });

        socket.on("disconnect", () => {
            setBackendStatus("DISCONNECTED");
            hostOnlineRef.current = false;
            setHostOnline(false);
            syncStreamClock(false, 0);
            syncRecordClock(false, 0);
            rejectPending("Backend terputus");
        });

        socket.on("connect_error", () => {
            setBackendStatus("DISCONNECTED");
            setError("Gagal terhubung ke backend. Periksa NEXT_PUBLIC_BACKEND_URL / server.");
        });

        socket.on("obs-host-status", (payload: { room?: string; privateKey?: string; online?: boolean }) => {
            const payloadRoom = String(payload?.room || payload?.privateKey || key);
            if (payloadRoom !== roomRef.current) return;

            const online = !!payload?.online;
            const wasOnline = hostOnlineRef.current;
            hostOnlineRef.current = online;
            setHostOnline(online);

            if (online) {
                setError(null);
                if (!wasOnline) {
                    void bootstrap();
                }
            } else {
                syncStreamClock(false, 0);
                syncRecordClock(false, 0);
                rejectPending("Dock host terputus");
                applyState((prev) => ({
                    ...prev,
                    streamActive: false,
                    streamTime: "00:00:00",
                    recordActive: false,
                    recordTime: "00:00:00",
                    sources: [],
                }));
            }
        });

        socket.on("obs-response", handleResponse);
        socket.on("obs-event", (payload: ObsEventPayload) => handleEvent(payload));
    }, [applyState, bootstrap, handleEvent, handleResponse, rejectPending, syncRecordClock, syncStreamClock]);

    const disconnect = useCallback(() => {
        syncStreamClock(false, 0);
        syncRecordClock(false, 0);
        rejectPending("Koneksi diputus");
        hostOnlineRef.current = false;
        setHostOnline(false);

        if (socketRef.current) {
            socketRef.current.removeAllListeners();
            socketRef.current.disconnect();
            socketRef.current = null;
        }

        setBackendStatus("DISCONNECTED");
        applyState((prev) => ({
            ...prev,
            streamActive: false,
            streamTime: "00:00:00",
            recordActive: false,
            recordTime: "00:00:00",
            sources: [],
        }));
    }, [applyState, rejectPending, syncRecordClock, syncStreamClock]);

    /* ------------------------------- actions -------------------------------- */

    const toggleStream = useCallback(() => {
        setConfirm({
            open: true,
            title: state.streamActive ? "Stop streaming?" : "Mulai streaming?",
            description: state.streamActive
                ? "Stream yang sedang live akan dihentikan."
                : "Stream akan dimulai menggunakan pengaturan output OBS.",
            onConfirm: async () => {
                try {
                    const response = await sendRequest<ObsOutputStatusResponse>("ToggleStream");
                    const active = !!response.outputActive;
                    const sec = active ? parseTimecodeSeconds(response.outputTimecode, response.outputDuration) : 0;
                    syncStreamClock(active, sec);
                    applyState((prev) => ({
                        ...prev,
                        streamActive: active,
                        streamTime: active ? formatSeconds(sec) : "00:00:00",
                    }));
                } catch (err) {
                    toastError(err);
                }
            },
        });
    }, [applyState, sendRequest, state.streamActive, syncStreamClock]);

    const toggleRecord = useCallback(() => {
        setConfirm({
            open: true,
            title: state.recordActive ? "Stop recording?" : "Mulai recording?",
            description: state.recordActive
                ? "Recording yang sedang berjalan akan dihentikan dan file disimpan."
                : "Recording akan dimulai menggunakan pengaturan output OBS.",
            onConfirm: async () => {
                try {
                    const response = await sendRequest<ObsOutputStatusResponse>("ToggleRecord");
                    const active = !!response.outputActive;
                    const sec = active ? parseTimecodeSeconds(response.outputTimecode, response.outputDuration) : 0;
                    syncRecordClock(active, sec);
                    applyState((prev) => ({
                        ...prev,
                        recordActive: active,
                        recordTime: active ? formatSeconds(sec) : "00:00:00",
                    }));
                } catch (err) {
                    toastError(err);
                }
            },
        });
    }, [applyState, sendRequest, state.recordActive, syncRecordClock]);

    const toggleVirtualCam = useCallback(async () => {
        try {
            const response = await sendRequest<ObsOutputStatusResponse>("ToggleVirtualCam");
            applyState((prev) => ({ ...prev, virtualCamActive: !!response.outputActive }));
        } catch (err) {
            toastError(err);
        }
    }, [applyState, sendRequest]);

    const toggleReplayBuffer = useCallback(async () => {
        try {
            const response = await sendRequest<ObsOutputStatusResponse>("ToggleReplayBuffer");
            applyState((prev) => ({ ...prev, replayBufferActive: !!response.outputActive }));
        } catch (err) {
            toastError(err);
        }
    }, [applyState, sendRequest]);

    const setScene = useCallback(async (sceneName: string) => {
        try {
            if (studioModeRef.current) {
                await sendRequest("SetCurrentPreviewScene", { sceneName });
                previewSceneRef.current = sceneName;
                activeSceneRef.current = sceneName;
                applyState((prev) => ({ ...prev, previewScene: sceneName, sources: [] }));
            } else {
                await sendRequest("SetCurrentProgramScene", { sceneName });
                programSceneRef.current = sceneName;
                activeSceneRef.current = sceneName;
                applyState((prev) => ({ ...prev, programScene: sceneName, sources: [] }));
            }
            await loadSources(sceneName);
        } catch (err) {
            toastError(err);
        }
    }, [applyState, loadSources, sendRequest]);

    const toggleSource = useCallback(async (source: ObsSource) => {
        const sceneName = activeSceneRef.current;
        if (!sceneName) return;

        try {
            await sendRequest("SetSceneItemEnabled", {
                sceneName,
                sceneItemId: source.id,
                sceneItemEnabled: !source.enabled,
            });
            applyState((prev) => ({
                ...prev,
                sources: prev.sources.map((item) =>
                    item.id === source.id ? { ...item, enabled: !source.enabled } : item
                ),
            }));
        } catch (err) {
            toastError(err);
        }
    }, [applyState, sendRequest]);

    const toggleStudioMode = useCallback(async () => {
        const next = !studioModeRef.current;
        try {
            const response = await sendRequest<ObsStudioModeResponse>("SetStudioModeEnabled", {
                studioModeEnabled: next,
            });
            const enabled = response.studioModeEnabled ?? next;
            studioModeRef.current = enabled;
            activeSceneRef.current = enabled ? previewSceneRef.current : programSceneRef.current;
            applyState((prev) => ({ ...prev, studioMode: enabled, sources: [] }));
            await refreshScenes();
        } catch (err) {
            toastError(err);
        }
    }, [applyState, refreshScenes, sendRequest]);

    const triggerTransition = useCallback(async () => {
        try {
            await sendRequest("TriggerStudioModeTransition");
        } catch (err) {
            toastError(err);
        }
    }, [sendRequest]);

    /* ---------------------------- live preview ------------------------------ */

    // Snapshot program (bukan realtime) lewat relay. Dipakai toggle Live Preview.
    const capturePreview = useCallback(async () => {
        if (!hostOnlineRef.current || previewBusyRef.current) return;
        previewBusyRef.current = true;
        setPreviewLoading(true);

        try {
            let scene = programSceneRef.current;
            if (!scene) {
                const sceneRes = await sendRequest<ObsSceneListResponse>("GetSceneList");
                scene = String(sceneRes.currentProgramSceneName || "");
            }
            if (!scene) throw new Error("Scene program belum tersedia");

            const shot = await sendRequest<ObsScreenshotResponse>(
                "GetSourceScreenshot",
                {
                    sourceName: scene,
                    imageFormat: "jpg",
                    imageWidth: 640,
                    imageHeight: 360,
                    imageCompressionQuality: 55,
                },
                12000
            );

            if (!shot.imageData) throw new Error("Frame preview kosong");
            if (!mountedRef.current) return;
            setPreviewSrc(shot.imageData);
            setPreviewUpdatedAt(Date.now());
            setPreviewError(null);
        } catch (err) {
            if (mountedRef.current) {
                setPreviewError(err instanceof Error ? err.message : String(err));
            }
        } finally {
            previewBusyRef.current = false;
            if (mountedRef.current) setPreviewLoading(false);
        }
    }, [sendRequest]);

    /* ------------------------------- effects -------------------------------- */

    useEffect(() => {
        mountedRef.current = true;
        // Ditunda satu tick agar tidak memicu setState sinkron di dalam effect
        // (React 19 lint: set-state-in-effect) dan aman saat hydration.
        const timer = setTimeout(() => {
            if (mountedRef.current) connectSocket(readRoomKey() || '');
        }, 0);

        return () => {
            clearTimeout(timer);
            mountedRef.current = false;
            rejectPending("Halaman OBS Controller ditutup");
            if (socketRef.current) {
                socketRef.current.removeAllListeners();
                socketRef.current.disconnect();
                socketRef.current = null;
            }
        };
    }, [connectSocket, rejectPending]);

    // Kalkulasi counter detik streaming & recording secara lokal tanpa emit ke socket
    useEffect(() => {
        if (!state.streamActive && !state.recordActive) return;
        const tick = () => {
            const now = Date.now();
            setState((prev) => {
                const nextStreamTime =
                    prev.streamActive && streamClockRef.current.active
                        ? formatSeconds(
                              streamClockRef.current.baseSeconds +
                                  Math.floor((now - streamClockRef.current.syncedAt) / 1000)
                          )
                        : prev.streamTime;
                const nextRecordTime =
                    prev.recordActive && recordClockRef.current.active
                        ? formatSeconds(
                              recordClockRef.current.baseSeconds +
                                  Math.floor((now - recordClockRef.current.syncedAt) / 1000)
                          )
                        : prev.recordTime;
                if (prev.streamTime === nextStreamTime && prev.recordTime === nextRecordTime) return prev;
                return { ...prev, streamTime: nextStreamTime, recordTime: nextRecordTime };
            });
        };
        const id = setInterval(tick, 1000);
        return () => clearInterval(id);
    }, [state.streamActive, state.recordActive]);

    // Simpan preferensi toggle preview.
    useEffect(() => {
        try {
            localStorage.setItem(PREVIEW_LS, previewOn ? "1" : "0");
        } catch {}
    }, [previewOn]);

    // Polling snapshot program tiap 5 detik saat preview aktif & Dock online.
    useEffect(() => {
        if (!previewOn || !hostOnline) return;
        const first = setTimeout(() => void capturePreview(), 0);
        const id = setInterval(() => void capturePreview(), PREVIEW_REFRESH_MS);
        return () => {
            clearTimeout(first);
            clearInterval(id);
        };
    }, [previewOn, hostOnline, capturePreview]);

    // Ambil frame baru lebih cepat saat scene program berganti.
    useEffect(() => {
        if (!previewOn || !hostOnline || !state.programScene) return;
        const timer = setTimeout(() => void capturePreview(), 250);
        return () => clearTimeout(timer);
    }, [state.programScene, previewOn, hostOnline, capturePreview]);

    const connectionStatus: ConnectionStatus =
        backendStatus === "CONNECTING"
            ? "CONNECTING"
            : backendStatus !== "CONNECTED"
                ? "DISCONNECTED"
                : hostOnline
                    ? "CONNECTED"
                    : "WAITING";

    const connected = connectionStatus === "CONNECTED";
    const activeScene = state.studioMode ? state.previewScene : state.programScene;
    const normalizedSceneQuery = sceneQuery.trim().toLowerCase();
    const filteredScenes = normalizedSceneQuery
        ? state.scenes.filter((scene) => scene.name.toLowerCase().includes(normalizedSceneQuery))
        : state.scenes;
    const normalizedSourceQuery = sourceQuery.trim().toLowerCase();
    const filteredSources = normalizedSourceQuery
        ? state.sources.filter((source) => source.name.toLowerCase().includes(normalizedSourceQuery))
        : state.sources;
    const statusLabel =
        connectionStatus === "CONNECTED"
            ? "VIA DOCK"
            : connectionStatus === "WAITING"
                ? "WAITING DOCK"
                : connectionStatus === "CONNECTING"
                    ? "CONNECTING"
                    : "OFFLINE";
    const statusTone =
        connectionStatus === "CONNECTED"
            ? "border-green-500/20 bg-green-500/15 text-green-400"
            : connectionStatus === "CONNECTING"
                ? "border-yellow-500/20 bg-yellow-500/15 text-yellow-400"
                : connectionStatus === "WAITING"
                    ? "border-amber-500/20 bg-amber-500/15 text-amber-400"
                    : "border-red-500/20 bg-red-500/15 text-red-400";

    return (
        <div className="dock-page min-h-screen bg-[#0a0a0a] p-3 text-white sm:p-4">
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
                {/* Header */}
                <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/5 bg-[#121212] px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                        <Link
                            href={`/dock${room ? `?key=${encodeURIComponent(room)}` : ""}`}
                            title="Kembali ke Dock"
                            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/5 text-gray-300 transition-colors hover:bg-white/10 hover:text-white"
                        >
                            <ChevronLeft className="h-4 w-4" />
                        </Link>
                        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/5 text-white">
                            <SlidersHorizontal className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                            <h1 className="truncate text-[13px] font-black uppercase tracking-widest text-white">OBS Controller</h1>
                            <p className="truncate text-[9px] font-bold uppercase tracking-widest text-gray-500">
                                Relay lewat Dock · scene &amp; source control
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[9px] font-black uppercase tracking-widest ${statusTone}`}>
                            {connectionStatus === "CONNECTED" ? (
                                <Wifi className="h-3 w-3" />
                            ) : connectionStatus === "CONNECTING" ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                                <WifiOff className="h-3 w-3" />
                            )}
                            {statusLabel}
                        </span>
                        <ThemeToggle />
                        <button
                            type="button"
                            onClick={() => void bootstrap()}
                            disabled={!connected}
                            title="Refresh status, scene & source"
                            className="grid h-8 w-8 place-items-center rounded-xl border border-white/10 bg-white/5 text-gray-300 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            <RefreshCcw className="h-3.5 w-3.5" />
                        </button>
                    </div>
                </header>

                {/* Connection via Dock */}
                <section className="rounded-2xl border border-white/5 bg-[#161616] p-4">
                    <div className="mb-3 flex items-center gap-2">
                        <Settings2 className="h-3.5 w-3.5 text-gray-400" />
                        <h2 className="text-[9px] font-black uppercase tracking-widest text-gray-400">Koneksi via Dock</h2>
                    </div>

                    <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
                        <label className="flex min-w-0 flex-1 flex-col gap-1.5">
                            <span className="text-[8px] font-black uppercase tracking-widest text-gray-500">Private Key Dock</span>
                            <input
                                type="password"
                                value={roomInput}
                                autoComplete="off"
                                onChange={(event) => setRoomInput(event.target.value)}
                                placeholder="Private key / room dock"
                                className="h-9 w-full rounded-xl border border-white/10 bg-white/5 px-3 text-[11px] font-bold text-white outline-none transition-colors placeholder:text-gray-600 focus:border-cyan-500/50"
                            />
                        </label>
                        <button
                            type="button"
                            onClick={() => (backendStatus === "CONNECTED" ? disconnect() : connectSocket(roomInput))}
                            className={`h-9 shrink-0 rounded-xl px-5 text-[10px] font-black uppercase tracking-widest transition-colors ${backendStatus === "CONNECTED" ? "btn-secondary border" : "btn-primary"}`}
                        >
                            {backendStatus === "CONNECTED" ? "Disconnect" : backendStatus === "CONNECTING" ? "Connecting..." : "Connect"}
                        </button>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[9px] font-bold uppercase tracking-widest text-gray-500">
                        <span>Backend: <span className={backendStatus === "CONNECTED" ? "text-green-400" : "text-red-400"}>{backendStatus}</span></span>
                        <span>Dock Host: <span className={hostOnline ? "text-green-400" : "text-amber-400"}>{hostOnline ? "ONLINE" : "OFFLINE"}</span></span>
                        <span>Room: <span className="text-gray-300">{shortKey(room)}</span></span>
                    </div>

                    {!hostOnline && backendStatus === "CONNECTED" ? (
                        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[10px] font-bold text-amber-200">
                            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span className="leading-relaxed">
                                Dock host belum terhubung. Buka <code className="text-amber-100">/dock</code> di komputer yang menjalankan OBS
                                dan pastikan OBS WebSocket sudah connected. Controller ini meneruskan semua perintah lewat dock.
                            </span>
                        </div>
                    ) : null}

                    {error ? (
                        <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2 text-[10px] font-bold text-red-300">
                            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span className="leading-relaxed">{error}</span>
                        </div>
                    ) : null}
                </section>

                {/* Outputs */}
                <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <OutputCard
                        title="Streaming"
                        active={state.streamActive}
                        activeText="LIVE"
                        time={state.streamTime}
                        icon={<Circle className="h-4 w-4 fill-current" />}
                        accent="red"
                        onClick={toggleStream}
                        disabled={!connected}
                    />
                    <OutputCard
                        title="Recording"
                        active={state.recordActive}
                        activeText="REC"
                        time={state.recordTime}
                        icon={<Video className="h-4 w-4" />}
                        accent="rose"
                        onClick={toggleRecord}
                        disabled={!connected}
                    />
                    <OutputCard
                        title="Virtual Cam"
                        active={state.virtualCamActive}
                        activeText="ON"
                        icon={<Camera className="h-4 w-4" />}
                        accent="blue"
                        onClick={toggleVirtualCam}
                        disabled={!connected}
                    />
                    <OutputCard
                        title="Replay Buffer"
                        active={state.replayBufferActive}
                        activeText="ON"
                        icon={<Repeat className="h-4 w-4" />}
                        accent="amber"
                        onClick={toggleReplayBuffer}
                        disabled={!connected}
                    />
                </section>

                {/* Live preview (snapshot program, bukan realtime) */}
                <section className="rounded-2xl border border-white/5 bg-[#161616] p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                            <Eye className={`h-3.5 w-3.5 shrink-0 ${previewOn ? "text-cyan-400" : "text-gray-500"}`} />
                            <h2 className="shrink-0 text-[9px] font-black uppercase tracking-widest text-gray-400">Live Preview</h2>
                            <span className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[8px] font-black uppercase tracking-widest text-gray-400">
                                Program
                            </span>
                            <span className="truncate text-[9px] font-bold uppercase tracking-widest text-gray-500">
                                {state.programScene || "-"}
                            </span>
                        </div>
                        <div className="flex items-center gap-2">
                            {previewOn ? (
                                <button
                                    type="button"
                                    onClick={() => void capturePreview()}
                                    disabled={!connected || previewLoading}
                                    title="Ambil frame baru"
                                    className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 bg-white/5 text-gray-300 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    <RefreshCcw className={`h-3 w-3 ${previewLoading ? "animate-spin" : ""}`} />
                                </button>
                            ) : null}
                            <button
                                type="button"
                                role="switch"
                                aria-checked={previewOn}
                                onClick={() => setPreviewOn((prev) => !prev)}
                                className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-gray-300 transition-colors hover:bg-white/10 hover:text-white"
                            >
                                {previewOn ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                                <span className="text-[9px] font-black uppercase tracking-widest">{previewOn ? "On" : "Off"}</span>
                                <span className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full border transition-colors ${previewOn ? "border-cyan-400 bg-cyan-500" : "border-white/10 bg-white/20"}`}>
                                    <span className={`pointer-events-none absolute left-0.5 top-0.5 h-3 w-3 rounded-full bg-white shadow-sm transition-transform ${previewOn ? "translate-x-3" : "translate-x-0"}`} />
                                </span>
                            </button>
                        </div>
                    </div>

                    {previewOn ? (
                        <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-black">
                            {previewSrc ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                    src={previewSrc}
                                    alt={`Live preview program ${state.programScene || "OBS"}`}
                                    className="h-full w-full object-contain"
                                />
                            ) : (
                                <div className="grid h-full place-items-center px-4 text-center">
                                    <div className="flex flex-col items-center gap-2 text-gray-500">
                                        {previewLoading ? (
                                            <Loader2 className="h-6 w-6 animate-spin" />
                                        ) : (
                                            <ImageIcon className="h-6 w-6" />
                                        )}
                                        <span className="text-[10px] font-bold uppercase tracking-widest">
                                            {hostOnline ? (previewLoading ? "Mengambil frame…" : "Menunggu frame") : "Dock host offline"}
                                        </span>
                                    </div>
                                </div>
                            )}

                            {previewLoading && previewSrc ? (
                                <div className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-md bg-black/70 text-white/80">
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                </div>
                            ) : null}

                            {!hostOnline ? (
                                <div className="absolute left-2 top-2 rounded-md bg-black/70 px-2 py-1 text-[8px] font-black uppercase tracking-widest text-amber-300">
                                    Dock offline
                                </div>
                            ) : null}

                            <div className="absolute bottom-2 right-2 rounded-md bg-black/70 px-2 py-1 text-[8px] font-black uppercase tracking-widest text-white/70">
                                {previewError
                                    ? "Gagal ambil frame"
                                    : previewUpdatedAt
                                        ? `Frame ${new Date(previewUpdatedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`
                                        : "Belum ada frame"}
                            </div>

                            {previewError ? (
                                <div className="absolute inset-x-2 bottom-2 mr-24 rounded-md bg-red-950/80 px-2 py-1 text-[9px] font-bold text-red-200">
                                    {previewError}
                                </div>
                            ) : null}
                        </div>
                    ) : null}

                    {previewOn ? (
                        <p className="mt-2 text-[8px] font-bold uppercase tracking-widest text-gray-500">
                            Snapshot program · refresh tiap {PREVIEW_REFRESH_MS / 1000} detik · bukan realtime
                        </p>
                    ) : null}
                </section>

                {/* Studio mode strip */}
                <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/5 bg-[#161616] px-4 py-3">
                    <div className="flex items-center gap-3">
                        <span className={`grid h-8 w-8 place-items-center rounded-xl ${state.studioMode ? "bg-cyan-500/15 text-cyan-400" : "bg-white/5 text-gray-500"}`}>
                            <Monitor className="h-4 w-4" />
                        </span>
                        <div>
                            <p className="text-[9px] font-black uppercase tracking-widest text-gray-400">Studio Mode</p>
                            <p className="text-[10px] font-bold text-gray-500">
                                {state.studioMode
                                    ? `Preview: ${state.previewScene || "-"} · Program: ${state.programScene || "-"}`
                                    : "Nonaktif · klik scene untuk langsung ke program"}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => void toggleStudioMode()}
                            disabled={!connected}
                            className={`h-8 rounded-xl px-3 text-[9px] font-black uppercase tracking-widest transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${state.studioMode ? "btn-primary" : "btn-secondary border"}`}
                        >
                            {state.studioMode ? "Studio On" : "Studio Off"}
                        </button>
                        <button
                            type="button"
                            onClick={() => void triggerTransition()}
                            disabled={!connected || !state.studioMode}
                            className="h-8 rounded-xl border border-white/10 bg-white/5 px-3 text-[9px] font-black uppercase tracking-widest text-gray-300 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            Transition
                        </button>
                    </div>
                </section>

                {/* Scenes + sources */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <section className="flex min-h-[340px] flex-col rounded-2xl border border-white/5 bg-[#161616] p-4">
                        <div className="mb-3 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <List className="h-3.5 w-3.5 text-gray-400" />
                                <h2 className="text-[9px] font-black uppercase tracking-widest text-gray-400">Scenes</h2>
                                <span className="rounded-full bg-white/5 px-1.5 py-0.5 text-[8px] font-black text-gray-500">
                                    {normalizedSceneQuery ? `${filteredScenes.length}/${state.scenes.length}` : state.scenes.length}
                                </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                                {state.studioMode ? (
                                    <span className="hidden text-[8px] font-black uppercase tracking-widest text-cyan-400 sm:inline">Preview</span>
                                ) : null}
                                <ViewToggle value={sceneView} onChange={setSceneView} />
                            </div>
                        </div>

                        <div className="mb-2">
                            <SearchField
                                value={sceneQuery}
                                onChange={setSceneQuery}
                                placeholder="Cari scene..."
                            />
                        </div>

                        <div
                            className={`custom-scrollbar flex-1 overflow-y-auto pr-1 ${
                                sceneView === "grid" ? "grid content-start grid-cols-2 gap-1.5 sm:grid-cols-3" : "space-y-1.5"
                            }`}
                        >
                            {state.scenes.length === 0 ? (
                                <div className="col-span-full">
                                    <EmptyState
                                        title="Belum ada scene"
                                        hint={connected ? "Scene OBS akan muncul di sini." : "Hubungkan dock host untuk memuat daftar scene."}
                                    />
                                </div>
                            ) : filteredScenes.length === 0 ? (
                                <div className="col-span-full">
                                    <EmptyState
                                        title="Scene tidak ditemukan"
                                        hint={`Tidak ada scene yang cocok dengan "${sceneQuery.trim()}".`}
                                    />
                                </div>
                            ) : (
                                filteredScenes.map((scene) => (
                                    <SceneButton
                                        key={scene.name}
                                        scene={scene}
                                        programScene={state.programScene}
                                        previewScene={state.previewScene}
                                        studioMode={state.studioMode}
                                        view={sceneView}
                                        onSelect={(sceneName) => void setScene(sceneName)}
                                    />
                                ))
                            )}
                        </div>
                    </section>

                    <section className="flex min-h-[340px] flex-col rounded-2xl border border-white/5 bg-[#161616] p-4">
                        <div className="mb-3 flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                                <Eye className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                                <h2 className="text-[9px] font-black uppercase tracking-widest text-gray-400">Sources</h2>
                                <span className="rounded-full bg-white/5 px-1.5 py-0.5 text-[8px] font-black text-gray-500">
                                    {normalizedSourceQuery ? `${filteredSources.length}/${state.sources.length}` : state.sources.length}
                                </span>
                                <span className="min-w-0 truncate rounded-full bg-white/5 px-1.5 py-0.5 text-[8px] font-black text-gray-500">
                                    {activeScene || "-"}
                                </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                                <ViewToggle value={sourceView} onChange={setSourceView} />
                                <button
                                    type="button"
                                    onClick={() => void loadSources(activeScene)}
                                    disabled={!connected || !activeScene}
                                    title="Refresh sources"
                                    className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 bg-white/5 text-gray-400 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    <RefreshCcw className="h-3 w-3" />
                                </button>
                            </div>
                        </div>

                        <div className="mb-2">
                            <SearchField
                                value={sourceQuery}
                                onChange={setSourceQuery}
                                placeholder="Cari source..."
                            />
                        </div>

                        <div
                            className={`custom-scrollbar flex-1 overflow-y-auto pr-1 ${
                                sourceView === "grid" ? "grid content-start grid-cols-2 gap-1.5 sm:grid-cols-3" : "space-y-1.5"
                            }`}
                        >
                            {state.sources.length === 0 ? (
                                <div className="col-span-full">
                                    <EmptyState
                                        title="Belum ada source"
                                        hint={connected ? "Pilih scene untuk melihat source-nya." : "Hubungkan dock host untuk memuat daftar source."}
                                    />
                                </div>
                            ) : filteredSources.length === 0 ? (
                                <div className="col-span-full">
                                    <EmptyState
                                        title="Source tidak ditemukan"
                                        hint={`Tidak ada source yang cocok dengan "${sourceQuery.trim()}".`}
                                    />
                                </div>
                            ) : (
                                filteredSources.map((source) => (
                                    <SourceButton
                                        key={source.id}
                                        source={source}
                                        view={sourceView}
                                        onToggle={(item) => void toggleSource(item)}
                                    />
                                ))
                            )}
                        </div>
                    </section>
                </div>

                <p className="pb-2 text-center text-[9px] leading-relaxed text-gray-600">
                    Semua perintah dikirim ke <strong className="text-gray-500">/dock</strong> lalu diteruskan ke OBS WebSocket.
                    Jadi controller tetap bisa dipakai dari jaringan luar tanpa membuka port OBS.
                </p>
            </div>

            <ConfirmModal
                open={confirm.open}
                onClose={() => setConfirm((prev) => ({ ...prev, open: false }))}
                onConfirm={confirm.onConfirm}
                title={confirm.title}
                description={confirm.description}
            />
        </div>
    );
}
