'use client';

/**
 * OBS Controller Control - panel kontrol OBS Studio untuk Mobile Dock.
 *
 * Menggunakan protokol relay Socket.IO yang sama dengan `/obs-controller`
 * (`obs-host-status-get`, `obs-host-status`, `obs-command`, `obs-response`, `obs-event`)
 * sehingga semua aksi Streaming, Recording, Virtual Cam, Replay Buffer,
 * Studio Mode, Scene Switcher, dan Source Toggler diteruskan lewat `/dock`.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  Check,
  Circle,
  ExternalLink,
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
  RefreshCw,
  Repeat,
  Search,
  Settings,
  SlidersHorizontal,
  Type,
  Video,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { gooeyToast } from 'goey-toast';
import { getSocketUrl } from '@/app/widgets/_shared/utils/socket';

// ------------------------------------------------------------------ types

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

type BackendStatus = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED';
type ConnectionStatus = 'DISCONNECTED' | 'CONNECTING' | 'WAITING' | 'CONNECTED';
type ViewMode = 'list' | 'grid';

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

export type ObsControllerControlProps = {
  privateKey?: string | null;
};

const INITIAL_STATE: ControllerState = {
  streamActive: false,
  streamTime: '00:00:00',
  recordActive: false,
  recordTime: '00:00:00',
  virtualCamActive: false,
  replayBufferActive: false,
  studioMode: false,
  programScene: '',
  previewScene: '',
  scenes: [],
  sources: [],
};

const OBS_ROOM_LS = 'mobile-dock:obs-room';

// ---------------------------------------------------------------- helpers

function readFallbackRoomKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (
      localStorage.getItem(OBS_ROOM_LS) ||
      sessionStorage.getItem('dock_private_verified') ||
      sessionStorage.getItem('bypass_private_key') ||
      localStorage.getItem('dock_private_key') ||
      ''
    ).trim();
  } catch {
    return '';
  }
}

function shortKey(key: string): string {
  if (!key) return '—';
  if (key.length <= 14) return key;
  return `${key.slice(0, 6)}…${key.slice(-4)}`;
}

function parseTimecodeSeconds(value?: string, durationMs?: number): number {
  if (typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs >= 0) {
    return Math.floor(durationMs / 1000);
  }
  if (!value) return 0;
  const parts = value.split(':');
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
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function normalizeScenes(raw: Array<Record<string, unknown>>): ObsScene[] {
  return [...raw]
    .map((scene) => ({
      name: String(scene?.sceneName ?? ''),
      index: Number(scene?.sceneIndex ?? 0),
    }))
    .filter((scene) => scene.name)
    .sort((a, b) => b.index - a.index);
}

function normalizeSources(raw: Array<Record<string, unknown>>): ObsSource[] {
  return [...raw]
    .map((item) => ({
      id: Number(item?.sceneItemId),
      name: String(item?.sourceName ?? ''),
      enabled: item?.sceneItemEnabled !== false,
      index: Number(item?.sceneItemIndex ?? 0),
      kind: typeof item?.inputKind === 'string' ? item.inputKind : undefined,
      isGroup: !!item?.isGroup,
    }))
    .filter((item) => Number.isFinite(item.id) && item.name)
    .sort((a, b) => b.index - a.index);
}

function toastError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || 'Terjadi kesalahan');
  gooeyToast.error(message);
}

function SourceIcon({ kind, isGroup }: { kind?: string; isGroup: boolean }) {
  const k = (kind || '').toLowerCase();
  const cls = 'w-3.5 h-3.5';

  if (isGroup || k === 'group') return <Folder className={cls} />;
  if (k.includes('browser') || k.includes('web')) return <Globe className={cls} />;
  if (k.includes('image')) return <ImageIcon className={cls} />;
  if (k.includes('text') || k.includes('caption')) return <Type className={cls} />;
  if (k.includes('game')) return <Gamepad2 className={cls} />;
  if (k.includes('monitor') || k.includes('display') || k.includes('window')) return <Monitor className={cls} />;
  if (k.includes('camera')) return <Camera className={cls} />;
  if (k.includes('ffmpeg') || k.includes('vlc') || k.includes('media')) return <Film className={cls} />;
  if (
    k.includes('audio') ||
    k.startsWith('wasapi') ||
    k.startsWith('coreaudio') ||
    k.startsWith('pulse') ||
    k.startsWith('alsa') ||
    k.includes('input_capture')
  ) {
    return <Music className={cls} />;
  }
  return <Layers className={cls} />;
}

// ------------------------------------------------------------- small pieces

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
  accent: 'red' | 'rose' | 'blue' | 'amber';
  onClick: () => void;
  disabled?: boolean;
}) {
  const tones = {
    red: {
      card: 'border-red-500/40 bg-red-500/10',
      icon: 'bg-red-500/15 text-red-500',
      text: 'text-red-500',
      badge: 'bg-red-500/15 text-red-500',
    },
    rose: {
      card: 'border-rose-500/40 bg-rose-500/10',
      icon: 'bg-rose-500/15 text-rose-500',
      text: 'text-rose-500',
      badge: 'bg-rose-500/15 text-rose-500',
    },
    blue: {
      card: 'border-cyan-500/40 bg-cyan-500/10',
      icon: 'bg-cyan-500/15 text-cyan-500',
      text: 'text-cyan-500',
      badge: 'bg-cyan-500/15 text-cyan-500',
    },
    amber: {
      card: 'border-amber-500/40 bg-amber-500/10',
      icon: 'bg-amber-500/15 text-amber-500',
      text: 'text-amber-500',
      badge: 'bg-amber-500/15 text-amber-500',
    },
  }[accent];

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`group rounded-xl border p-2.5 text-left transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
        active
          ? tones.card
          : 'border-[var(--border-color)] bg-[var(--bg-color)] hover:border-[var(--accent)]/40'
      }`}
    >
      <div className="flex items-center justify-between gap-1.5">
        <span
          className={`grid h-7 w-7 place-items-center rounded-lg ${
            active ? tones.icon : 'bg-[var(--panel-bg)] text-[var(--text-label)]'
          }`}
        >
          {icon}
        </span>
        <span
          className={`rounded-full px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider ${
            active ? tones.badge : 'bg-[var(--panel-bg)] text-[var(--text-label)]'
          }`}
        >
          {active ? activeText : 'OFF'}
        </span>
      </div>
      <div className="mt-2 text-[9px] font-black uppercase tracking-wider text-[var(--text-label)] truncate">
        {title}
      </div>
      <div className="mt-0.5 flex items-baseline justify-between gap-1">
        <span className={`font-mono text-[11px] font-black ${active ? tones.text : 'text-[var(--text-label)]'}`}>
          {active ? activeText : 'STOP'}
        </span>
        {time ? <span className="font-mono text-[10px] text-[var(--text-label)] tabular-nums">{time}</span> : null}
      </div>
    </button>
  );
}

function ViewToggle({ value, onChange }: { value: ViewMode; onChange: (value: ViewMode) => void }) {
  const btnCls = 'grid h-6 w-6 place-items-center rounded transition-colors cursor-pointer';
  return (
    <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-color)] p-0.5">
      <button
        type="button"
        onClick={() => onChange('list')}
        aria-pressed={value === 'list'}
        title="Tampilan list"
        className={`${btnCls} ${
          value === 'list'
            ? 'bg-[var(--accent)]/15 text-[var(--accent)]'
            : 'text-[var(--text-label)] hover:text-[var(--text-main)]'
        }`}
      >
        <List className="h-3 w-3" />
      </button>
      <button
        type="button"
        onClick={() => onChange('grid')}
        aria-pressed={value === 'grid'}
        title="Tampilan grid"
        className={`${btnCls} ${
          value === 'grid'
            ? 'bg-[var(--accent)]/15 text-[var(--accent)]'
            : 'text-[var(--text-label)] hover:text-[var(--text-main)]'
        }`}
      >
        <LayoutGrid className="h-3 w-3" />
      </button>
    </div>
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
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--text-label)]" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onChange('');
        }}
        placeholder={placeholder}
        className="h-8 w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-color)] pl-7 pr-7 text-[11px] text-[var(--text-main)] placeholder:text-[var(--text-label)] focus:outline-none focus:border-[var(--accent)]"
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange('')}
          title="Bersihkan pencarian"
          className="absolute right-1.5 top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded text-[var(--text-label)] hover:text-[var(--text-main)] cursor-pointer"
        >
          <X className="h-3 w-3" />
        </button>
      ) : null}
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
  const label = isProgram && studioMode ? 'PGM' : isPreview && studioMode ? 'PVW' : scene.index + 1;
  const showLive = studioMode && isProgram && !isPreview;
  const cardCls = isActive
    ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--text-main)]'
    : 'border-[var(--border-color)] bg-[var(--bg-color)] text-[var(--text-main)] hover:border-[var(--accent)]/50';
  const badgeCls = isActive
    ? 'bg-[var(--accent)] text-white'
    : 'bg-[var(--panel-bg)] text-[var(--text-label)]';

  if (view === 'grid') {
    return (
      <button
        type="button"
        onClick={() => onSelect(scene.name)}
        title={scene.name}
        className={`flex min-h-[60px] w-full flex-col items-start justify-between gap-1.5 rounded-lg border p-2 text-left transition-colors cursor-pointer ${cardCls}`}
      >
        <div className="flex w-full items-center justify-between gap-1">
          <span className={`grid h-5 min-w-5 place-items-center rounded px-1 text-[8px] font-black ${badgeCls}`}>
            {label}
          </span>
          {isActive ? (
            <Check className="h-3 w-3 shrink-0 text-[var(--accent)]" />
          ) : showLive ? (
            <span className="rounded-full bg-[var(--panel-bg)] border border-[var(--border-color)] px-1 py-0.5 text-[7px] font-black uppercase text-[var(--text-label)]">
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
      className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${cardCls}`}
    >
      <span className={`grid h-5 w-6 shrink-0 place-items-center rounded text-[8px] font-black ${badgeCls}`}>
        {label}
      </span>
      <span className="min-w-0 flex-1 truncate text-[11px] font-bold">{scene.name}</span>
      {isActive ? <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" /> : null}
      {showLive ? (
        <span className="rounded-full bg-[var(--panel-bg)] border border-[var(--border-color)] px-1.5 py-0.5 text-[7px] font-black uppercase text-[var(--text-label)]">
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
  const cardCls = source.enabled
    ? 'border-[var(--border-color)] bg-[var(--bg-color)] text-[var(--text-main)] hover:border-[var(--accent)]/50'
    : 'border-[var(--border-color)] bg-[var(--panel-bg)] text-[var(--text-label)] opacity-70 hover:opacity-100';
  const title = source.enabled ? `Sembunyikan ${source.name}` : `Tampilkan ${source.name}`;

  if (view === 'grid') {
    return (
      <button
        type="button"
        onClick={() => onToggle(source)}
        title={title}
        className={`flex min-h-[60px] w-full flex-col items-start justify-between gap-1.5 rounded-lg border p-2 text-left transition-colors cursor-pointer ${cardCls}`}
      >
        <div className="flex w-full items-center justify-between">
          <span className="grid h-6 w-6 place-items-center rounded bg-[var(--panel-bg)] text-[var(--text-label)]">
            <SourceIcon kind={source.kind} isGroup={source.isGroup} />
          </span>
          <span
            className={`grid h-5 w-5 place-items-center rounded ${
              source.enabled
                ? 'bg-emerald-500/15 text-emerald-500'
                : 'bg-[var(--bg-color)] text-[var(--text-label)]'
            }`}
          >
            {source.enabled ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
          </span>
        </div>
        <span className={`line-clamp-2 w-full break-words text-[10px] font-bold leading-tight ${source.enabled ? '' : 'line-through'}`}>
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
      className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${cardCls}`}
    >
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded bg-[var(--panel-bg)] text-[var(--text-label)]">
        <SourceIcon kind={source.kind} isGroup={source.isGroup} />
      </span>
      <span className={`min-w-0 flex-1 truncate text-[11px] font-bold ${source.enabled ? '' : 'line-through'}`}>
        {source.name}
      </span>
      <span
        className={`grid h-6 w-6 shrink-0 place-items-center rounded ${
          source.enabled
            ? 'bg-emerald-500/15 text-emerald-500'
            : 'bg-[var(--bg-color)] text-[var(--text-label)]'
        }`}
      >
        {source.enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
      </span>
    </button>
  );
}

// ---------------------------------------------------------------- main panel

export default function ObsControllerControl({ privateKey }: ObsControllerControlProps) {
  const [state, setState] = useState<ControllerState>(INITIAL_STATE);
  const [room, setRoom] = useState('');
  const [roomInput, setRoomInput] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [backendStatus, setBackendStatus] = useState<BackendStatus>('DISCONNECTED');
  const [hostOnline, setHostOnline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sceneQuery, setSceneQuery] = useState('');
  const [sourceQuery, setSourceQuery] = useState('');
  const [sceneView, setSceneView] = useState<ViewMode>('list');
  const [sourceView, setSourceView] = useState<ViewMode>('list');
  const [confirm, setConfirm] = useState<{ open: boolean; title: string; description: string; onConfirm: () => void }>({
    open: false,
    title: '',
    description: '',
    onConfirm: () => {},
  });

  const socketRef = useRef<Socket | null>(null);
  const pendingRef = useRef<Map<string, PendingRequest>>(new Map());
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const hostOnlineRef = useRef(false);
  const roomRef = useRef('');

  // Clock lokal untuk counter streaming & recording (tidak perlu emit tiap detik)
  const streamClockRef = useRef<OutputClock>({ active: false, baseSeconds: 0, syncedAt: 0 });
  const recordClockRef = useRef<OutputClock>({ active: false, baseSeconds: 0, syncedAt: 0 });

  const studioModeRef = useRef(false);
  const programSceneRef = useRef('');
  const previewSceneRef = useRef('');
  const activeSceneRef = useRef('');

  const syncStreamClock = useCallback((active: boolean, baseSeconds = 0) => {
    streamClockRef.current = { active, baseSeconds: Math.max(0, baseSeconds), syncedAt: Date.now() };
  }, []);

  const syncRecordClock = useCallback((active: boolean, baseSeconds = 0) => {
    recordClockRef.current = { active, baseSeconds: Math.max(0, baseSeconds), syncedAt: Date.now() };
  }, []);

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

  const sendRequest = useCallback(<T,>(requestType: string, requestData?: Record<string, unknown>, timeoutMs = 8000): Promise<T> => {
    return new Promise<T>((resolve, reject) => {
      const socket = socketRef.current;
      if (!socket || !socket.connected) {
        reject(new Error('Backend belum terhubung'));
        return;
      }
      if (!hostOnlineRef.current) {
        socket.emit('obs-host-status-get', { privateKey: roomRef.current });
        reject(new Error('Dock host belum terhubung. Buka /dock di komputer yang menjalankan OBS.'));
        return;
      }

      const requestId = `obs_mdock_${Date.now()}_${++requestSeqRef.current}`;
      const timer = setTimeout(() => {
        pendingRef.current.delete(requestId);
        reject(new Error(`Request ${requestType} timeout`));
      }, timeoutMs);

      pendingRef.current.set(requestId, {
        resolve: (value) => resolve(value as T),
        reject,
        timer,
      });

      socket.emit('obs-command', {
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
    const requestId = String(payload?.requestId || '');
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

  const loadSources = useCallback(async (sceneName: string) => {
    if (!sceneName) {
      applyState((prev) => ({ ...prev, sources: [] }));
      return;
    }

    try {
      const response = await sendRequest<ObsSceneItemListResponse>('GetSceneItemList', { sceneName });
      if (activeSceneRef.current !== sceneName) return;
      const sources = normalizeSources(response.sceneItems ?? []);
      applyState((prev) => ({ ...prev, sources }));
    } catch {
      // scene may have changed mid-request
    }
  }, [applyState, sendRequest]);

  const refreshScenes = useCallback(async () => {
    try {
      const response = await sendRequest<ObsSceneListResponse>('GetSceneList');
      const scenes = normalizeScenes(response.scenes ?? []);
      const programScene = String(response.currentProgramSceneName || '');
      const previewScene = String(response.currentPreviewSceneName || '');

      programSceneRef.current = programScene;
      previewSceneRef.current = previewScene;
      applyState((prev) => ({ ...prev, scenes, programScene, previewScene }));

      const active = studioModeRef.current ? previewScene : programScene;
      if (active) await loadSources(active);
    } catch {
      // ignore refresh errors
    }
  }, [applyState, loadSources, sendRequest]);

  const bootstrap = useCallback(async () => {
    try {
      const [sceneRes, streamRes, recordRes, vcamRes, replayRes, studioRes] = await Promise.all([
        sendRequest<ObsSceneListResponse>('GetSceneList'),
        sendRequest<ObsOutputStatusResponse>('GetStreamStatus'),
        sendRequest<ObsOutputStatusResponse>('GetRecordStatus'),
        sendRequest<ObsOutputStatusResponse>('GetVirtualCamStatus'),
        sendRequest<ObsOutputStatusResponse>('GetReplayBufferStatus'),
        sendRequest<ObsStudioModeResponse>('GetStudioModeEnabled'),
      ]);

      const scenes = normalizeScenes(sceneRes.scenes ?? []);
      const programScene = String(sceneRes.currentProgramSceneName || '');
      const previewScene = String(sceneRes.currentPreviewSceneName || '');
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
        streamTime: streamActive ? formatSeconds(streamSec) : '00:00:00',
        recordActive,
        recordTime: recordActive ? formatSeconds(recordSec) : '00:00:00',
        virtualCamActive: !!vcamRes.outputActive,
        replayBufferActive: !!replayRes.outputActive,
      }));

      setError(null);
      if (activeSceneRef.current) await loadSources(activeSceneRef.current);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [applyState, loadSources, sendRequest, syncRecordClock, syncStreamClock]);

  const handleEvent = useCallback((payload: ObsEventPayload | undefined) => {
    const eventType = payload?.eventType;
    const eventData = payload?.eventData ?? {};

    switch (eventType) {
      case 'StreamStateChanged': {
        const active = !!eventData.outputActive;
        const outputState = String(eventData.outputState || '');
        if (active) {
          const initialSec = outputState === 'OBS_WEBSOCKET_OUTPUT_STARTED' ? 0 : undefined;
          if (initialSec !== undefined) {
            syncStreamClock(true, initialSec);
            applyState((prev) => ({ ...prev, streamActive: true, streamTime: formatSeconds(initialSec) }));
          } else {
            applyState((prev) => ({ ...prev, streamActive: true }));
            void sendRequest<ObsOutputStatusResponse>('GetStreamStatus')
              .then((res) => {
                const sec = res.outputActive ? parseTimecodeSeconds(res.outputTimecode, res.outputDuration) : 0;
                syncStreamClock(!!res.outputActive, sec);
                applyState((prev) => ({
                  ...prev,
                  streamActive: !!res.outputActive,
                  streamTime: res.outputActive ? formatSeconds(sec) : '00:00:00',
                }));
              })
              .catch(() => {});
          }
        } else {
          syncStreamClock(false, 0);
          applyState((prev) => ({ ...prev, streamActive: false, streamTime: '00:00:00' }));
        }
        break;
      }
      case 'RecordStateChanged': {
        const active = !!eventData.outputActive;
        const outputState = String(eventData.outputState || '');
        if (outputState === 'OBS_WEBSOCKET_OUTPUT_PAUSED') {
          recordClockRef.current.active = false;
          applyState((prev) => ({ ...prev, recordActive: false }));
        } else if (active) {
          if (outputState === 'OBS_WEBSOCKET_OUTPUT_STARTED') {
            syncRecordClock(true, 0);
            applyState((prev) => ({ ...prev, recordActive: true, recordTime: '00:00:00' }));
          } else {
            applyState((prev) => ({ ...prev, recordActive: true }));
            void sendRequest<ObsOutputStatusResponse>('GetRecordStatus')
              .then((res) => {
                const sec = res.outputActive ? parseTimecodeSeconds(res.outputTimecode, res.outputDuration) : 0;
                syncRecordClock(!!res.outputActive, sec);
                applyState((prev) => ({
                  ...prev,
                  recordActive: !!res.outputActive,
                  recordTime: res.outputActive ? formatSeconds(sec) : '00:00:00',
                }));
              })
              .catch(() => {});
          }
        } else {
          syncRecordClock(false, 0);
          applyState((prev) => ({ ...prev, recordActive: false, recordTime: '00:00:00' }));
        }
        break;
      }
      case 'VirtualCamStateChanged': {
        const active = eventData.outputState === 'OBS_WEBSOCKET_OUTPUT_STARTED' || !!eventData.outputActive;
        applyState((prev) => ({ ...prev, virtualCamActive: active }));
        break;
      }
      case 'ReplayBufferStateChanged': {
        applyState((prev) => ({ ...prev, replayBufferActive: !!eventData.outputActive }));
        break;
      }
      case 'StudioModeStateChanged': {
        const enabled = !!eventData.studioModeEnabled;
        studioModeRef.current = enabled;
        activeSceneRef.current = enabled ? previewSceneRef.current : programSceneRef.current;
        applyState((prev) => ({ ...prev, studioMode: enabled }));
        void refreshScenes();
        break;
      }
      case 'CurrentProgramSceneChanged': {
        const sceneName = String(eventData.sceneName || '');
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
      case 'CurrentPreviewSceneChanged': {
        const sceneName = String(eventData.sceneName || '');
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
      case 'SceneListChanged': {
        void refreshScenes();
        break;
      }
      case 'SceneItemEnableStateChanged': {
        const sceneName = String(eventData.sceneName || '');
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
      case 'SceneItemCreated':
      case 'SceneItemRemoved':
      case 'SceneItemListRechanged': {
        const sceneName = String(eventData.sceneName || '');
        if (sceneName && sceneName === activeSceneRef.current) void loadSources(sceneName);
        break;
      }
      default:
        break;
    }
  }, [applyState, loadSources, refreshScenes, sendRequest, syncRecordClock, syncStreamClock]);

  const connectSocket = useCallback((roomKey: string) => {
    const key = (roomKey || '').trim() || 'global';
    roomRef.current = key;
    setRoom(key);
    setRoomInput(key);
    setError(null);
    syncStreamClock(false, 0);
    syncRecordClock(false, 0);
    rejectPending('Koneksi ke dock diputus');
    hostOnlineRef.current = false;
    setHostOnline(false);

    if (socketRef.current) {
      socketRef.current.removeAllListeners();
      socketRef.current.disconnect();
      socketRef.current = null;
    }

    setBackendStatus('CONNECTING');

    const socket = io(getSocketUrl(), {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 5000,
      timeout: 15000,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setBackendStatus('CONNECTED');
      socket.emit('join-room', key);
      socket.emit('obs-host-status-get', { privateKey: key });
    });

    socket.on('disconnect', () => {
      setBackendStatus('DISCONNECTED');
      hostOnlineRef.current = false;
      setHostOnline(false);
      syncStreamClock(false, 0);
      syncRecordClock(false, 0);
      rejectPending('Backend terputus');
    });

    socket.on('connect_error', () => {
      setBackendStatus('DISCONNECTED');
      setError('Gagal terhubung ke backend.');
    });

    socket.on('obs-host-status', (payload: { room?: string; privateKey?: string; online?: boolean }) => {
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
        rejectPending('Dock host terputus');
        applyState((prev) => ({
          ...prev,
          streamActive: false,
          streamTime: '00:00:00',
          recordActive: false,
          recordTime: '00:00:00',
          sources: [],
        }));
      }
    });

    socket.on('obs-response', handleResponse);
    socket.on('obs-event', (payload: ObsEventPayload) => handleEvent(payload));
  }, [applyState, bootstrap, handleEvent, handleResponse, rejectPending, syncRecordClock, syncStreamClock]);

  const disconnect = useCallback(() => {
    syncStreamClock(false, 0);
    syncRecordClock(false, 0);
    rejectPending('Koneksi diputus');
    hostOnlineRef.current = false;
    setHostOnline(false);

    if (socketRef.current) {
      socketRef.current.removeAllListeners();
      socketRef.current.disconnect();
      socketRef.current = null;
    }

    setBackendStatus('DISCONNECTED');
    applyState((prev) => ({
      ...prev,
      streamActive: false,
      streamTime: '00:00:00',
      recordActive: false,
      recordTime: '00:00:00',
      sources: [],
    }));
  }, [applyState, rejectPending, syncRecordClock, syncStreamClock]);

  // ---------------------------------------------------------------- actions

  const toggleStream = useCallback(() => {
    setConfirm({
      open: true,
      title: state.streamActive ? 'Stop streaming?' : 'Mulai streaming?',
      description: state.streamActive
        ? 'Stream yang sedang live akan dihentikan.'
        : 'Stream akan dimulai menggunakan pengaturan output OBS.',
      onConfirm: async () => {
        try {
          const response = await sendRequest<ObsOutputStatusResponse>('ToggleStream');
          const active = !!response.outputActive;
          const sec = active ? parseTimecodeSeconds(response.outputTimecode, response.outputDuration) : 0;
          syncStreamClock(active, sec);
          applyState((prev) => ({
            ...prev,
            streamActive: active,
            streamTime: active ? formatSeconds(sec) : '00:00:00',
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
      title: state.recordActive ? 'Stop recording?' : 'Mulai recording?',
      description: state.recordActive
        ? 'Recording yang sedang berjalan akan dihentikan dan file disimpan.'
        : 'Recording akan dimulai menggunakan pengaturan output OBS.',
      onConfirm: async () => {
        try {
          const response = await sendRequest<ObsOutputStatusResponse>('ToggleRecord');
          const active = !!response.outputActive;
          const sec = active ? parseTimecodeSeconds(response.outputTimecode, response.outputDuration) : 0;
          syncRecordClock(active, sec);
          applyState((prev) => ({
            ...prev,
            recordActive: active,
            recordTime: active ? formatSeconds(sec) : '00:00:00',
          }));
        } catch (err) {
          toastError(err);
        }
      },
    });
  }, [applyState, sendRequest, state.recordActive, syncRecordClock]);

  const toggleVirtualCam = useCallback(async () => {
    try {
      const response = await sendRequest<ObsOutputStatusResponse>('ToggleVirtualCam');
      applyState((prev) => ({ ...prev, virtualCamActive: !!response.outputActive }));
    } catch (err) {
      toastError(err);
    }
  }, [applyState, sendRequest]);

  const toggleReplayBuffer = useCallback(async () => {
    try {
      const response = await sendRequest<ObsOutputStatusResponse>('ToggleReplayBuffer');
      applyState((prev) => ({ ...prev, replayBufferActive: !!response.outputActive }));
    } catch (err) {
      toastError(err);
    }
  }, [applyState, sendRequest]);

  const setScene = useCallback(async (sceneName: string) => {
    try {
      if (studioModeRef.current) {
        await sendRequest('SetCurrentPreviewScene', { sceneName });
        previewSceneRef.current = sceneName;
        activeSceneRef.current = sceneName;
        applyState((prev) => ({ ...prev, previewScene: sceneName, sources: [] }));
      } else {
        await sendRequest('SetCurrentProgramScene', { sceneName });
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
      await sendRequest('SetSceneItemEnabled', {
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
      const response = await sendRequest<ObsStudioModeResponse>('SetStudioModeEnabled', {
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
      await sendRequest('TriggerStudioModeTransition');
    } catch (err) {
      toastError(err);
    }
  }, [sendRequest]);

  // ---------------------------------------------------------------- effects

  useEffect(() => {
    mountedRef.current = true;
    const savedOverride = typeof window !== 'undefined' ? (localStorage.getItem(OBS_ROOM_LS) || '').trim() : '';
    const initialKey = savedOverride || (privateKey || '').trim() || readFallbackRoomKey() || 'global';
    const timer = setTimeout(() => {
      if (mountedRef.current) connectSocket(initialKey);
    }, 0);

    return () => {
      clearTimeout(timer);
      mountedRef.current = false;
      rejectPending('Panel OBS Controller ditutup');
      if (socketRef.current) {
        socketRef.current.removeAllListeners();
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
  }, [privateKey, connectSocket, rejectPending]);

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

  useEffect(() => {
    if (!confirm.open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirm((prev) => ({ ...prev, open: false }));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirm.open]);

  // --------------------------------------------------------------- derived

  const connectionStatus: ConnectionStatus =
    backendStatus === 'CONNECTING'
      ? 'CONNECTING'
      : backendStatus !== 'CONNECTED'
        ? 'DISCONNECTED'
        : hostOnline
          ? 'CONNECTED'
          : 'WAITING';

  const connected = connectionStatus === 'CONNECTED';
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
    connectionStatus === 'CONNECTED'
      ? 'Live'
      : connectionStatus === 'WAITING'
        ? 'Wait'
        : connectionStatus === 'CONNECTING'
          ? 'Conn'
          : 'Off';
  const statusTone =
    connectionStatus === 'CONNECTED'
      ? 'text-emerald-500'
      : connectionStatus === 'CONNECTING'
        ? 'text-yellow-500'
        : connectionStatus === 'WAITING'
          ? 'text-amber-500'
          : 'text-red-500';

  const fullPageHref = `/obs-controller${room && room !== 'global' ? `?key=${encodeURIComponent(room)}` : ''}`;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto mdock-scroll p-3 space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <SlidersHorizontal className="w-4 h-4 text-[var(--accent)] shrink-0" />
          <span className="text-xs font-black uppercase tracking-wider truncate">OBS Controller</span>
          <span className={`flex items-center gap-0.5 text-[8px] font-bold uppercase shrink-0 ${statusTone}`}>
            {connectionStatus === 'CONNECTED' ? (
              <Wifi className="w-3 h-3" />
            ) : connectionStatus === 'CONNECTING' ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <WifiOff className="w-3 h-3" />
            )}
            {statusLabel}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void bootstrap()}
            disabled={!connected}
            className="w-7 h-7 grid place-items-center rounded-lg bg-[var(--bg-color)] border border-[var(--border-color)] text-[var(--text-label)] hover:text-[var(--text-main)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            title="Refresh status, scene & source"
          >
            <RefreshCw className="w-3 h-3" />
          </button>
          <a
            href={fullPageHref}
            target="_blank"
            rel="noreferrer"
            className="w-7 h-7 grid place-items-center rounded-lg bg-[var(--bg-color)] border border-[var(--border-color)] text-[var(--text-label)] hover:text-[var(--text-main)]"
            title="Buka halaman OBS Controller penuh"
          >
            <ExternalLink className="w-3 h-3" />
          </a>
          <button
            type="button"
            onClick={() => setShowSettings((p) => !p)}
            className={`w-7 h-7 grid place-items-center rounded-lg border cursor-pointer ${
              showSettings
                ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                : 'border-[var(--border-color)] bg-[var(--bg-color)] text-[var(--text-label)] hover:text-[var(--text-main)]'
            }`}
            title="Koneksi OBS Controller"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Settings / Koneksi room */}
      {showSettings && (
        <div className="p-3 bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl space-y-2.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[9px] font-bold uppercase tracking-wider text-[var(--text-label)]">
            <span>
              Backend:{' '}
              <span className={backendStatus === 'CONNECTED' ? 'text-emerald-500' : 'text-red-500'}>
                {backendStatus}
              </span>
            </span>
            <span>
              Dock Host:{' '}
              <span className={hostOnline ? 'text-emerald-500' : 'text-amber-500'}>
                {hostOnline ? 'ONLINE' : 'OFFLINE'}
              </span>
            </span>
            <span>Room: {shortKey(room)}</span>
          </div>
          <div className="space-y-1">
            <label className="text-[9px] font-black uppercase tracking-widest text-[var(--text-label)] block">
              Private Key Dock (opsional)
            </label>
            <input
              type="password"
              value={roomInput}
              autoComplete="off"
              onChange={(e) => setRoomInput(e.target.value)}
              placeholder="Kosong = ikut private key dock"
              className="w-full text-xs font-mono px-2.5 py-1.5 border border-[var(--border-color)] bg-[var(--panel-bg)] text-[var(--text-main)] rounded-lg focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (backendStatus === 'CONNECTED') {
                  disconnect();
                } else {
                  const next = roomInput.trim();
                  try {
                    if (next) localStorage.setItem(OBS_ROOM_LS, next);
                    else localStorage.removeItem(OBS_ROOM_LS);
                  } catch {}
                  connectSocket(next || (privateKey || '').trim() || 'global');
                }
              }}
              className="flex-1 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white bg-[var(--accent)] rounded-lg cursor-pointer"
            >
              {backendStatus === 'CONNECTED' ? 'Disconnect' : 'Connect'}
            </button>
            <button
              type="button"
              onClick={() => {
                try { localStorage.removeItem(OBS_ROOM_LS); } catch {}
                const defKey = (privateKey || '').trim() || 'global';
                connectSocket(defKey);
              }}
              className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-label)] bg-[var(--panel-bg)] border border-[var(--border-color)] rounded-lg cursor-pointer"
            >
              Reset
            </button>
          </div>
        </div>
      )}

      {/* Warning host offline / error */}
      {!hostOnline && backendStatus === 'CONNECTED' && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[10px] font-semibold text-amber-500">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="leading-relaxed">
            Dock host offline. Buka <code>/dock</code> di PC yang menjalankan OBS agar scene &amp; kontrol aktif.
          </span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-2.5 py-2 text-[10px] font-semibold text-red-500">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="leading-relaxed">{error}</span>
        </div>
      )}

      {/* Outputs 2x2 */}
      <div className="grid grid-cols-2 gap-2">
        <OutputCard
          title="Streaming"
          active={state.streamActive}
          activeText="LIVE"
          time={state.streamTime}
          icon={<Circle className="h-3.5 w-3.5 fill-current" />}
          accent="red"
          onClick={toggleStream}
          disabled={!connected}
        />
        <OutputCard
          title="Recording"
          active={state.recordActive}
          activeText="REC"
          time={state.recordTime}
          icon={<Video className="h-3.5 w-3.5" />}
          accent="rose"
          onClick={toggleRecord}
          disabled={!connected}
        />
        <OutputCard
          title="Virtual Cam"
          active={state.virtualCamActive}
          activeText="ON"
          icon={<Camera className="h-3.5 w-3.5" />}
          accent="blue"
          onClick={() => void toggleVirtualCam()}
          disabled={!connected}
        />
        <OutputCard
          title="Replay Buffer"
          active={state.replayBufferActive}
          activeText="ON"
          icon={<Repeat className="h-3.5 w-3.5" />}
          accent="amber"
          onClick={() => void toggleReplayBuffer()}
          disabled={!connected}
        />
      </div>

      {/* Studio Mode */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${
                state.studioMode ? 'bg-cyan-500/15 text-cyan-500' : 'bg-[var(--panel-bg)] text-[var(--text-label)]'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-wider">Studio Mode</p>
              <p className="text-[9px] text-[var(--text-label)] truncate">
                {state.studioMode
                  ? `PVW: ${state.previewScene || '—'} · PGM: ${state.programScene || '—'}`
                  : 'Klik scene langsung ke program'}
              </p>
            </div>
          </div>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => void toggleStudioMode()}
            disabled={!connected}
            className={`flex-1 h-7 rounded-lg text-[9px] font-black uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              state.studioMode
                ? 'bg-[var(--accent)] text-white'
                : 'bg-[var(--panel-bg)] border border-[var(--border-color)] text-[var(--text-main)]'
            }`}
          >
            {state.studioMode ? 'Studio On' : 'Studio Off'}
          </button>
          <button
            type="button"
            onClick={() => void triggerTransition()}
            disabled={!connected || !state.studioMode}
            className="flex-1 h-7 rounded-lg bg-[var(--panel-bg)] border border-[var(--border-color)] text-[9px] font-black uppercase tracking-wider text-[var(--text-main)] hover:border-[var(--accent)]/50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Transition
          </button>
        </div>
      </div>

      {/* Scenes */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--panel-bg)] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <List className="h-3.5 w-3.5 text-[var(--text-label)] shrink-0" />
            <span className="text-[10px] font-black uppercase tracking-wider">Scenes</span>
            <span className="rounded-full bg-[var(--bg-color)] border border-[var(--border-color)] px-1.5 py-0.5 text-[8px] font-black text-[var(--text-label)]">
              {normalizedSceneQuery ? `${filteredScenes.length}/${state.scenes.length}` : state.scenes.length}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {state.studioMode ? (
              <span className="text-[8px] font-black uppercase tracking-wider text-cyan-500">Preview</span>
            ) : null}
            <ViewToggle value={sceneView} onChange={setSceneView} />
          </div>
        </div>

        <SearchField value={sceneQuery} onChange={setSceneQuery} placeholder="Cari scene..." />

        <div
          className={`max-h-[210px] overflow-y-auto mdock-scroll pr-0.5 ${
            sceneView === 'grid' ? 'grid content-start grid-cols-2 gap-1.5' : 'space-y-1.5'
          }`}
        >
          {state.scenes.length === 0 ? (
            <div className="col-span-full py-6 text-center text-[10px] text-[var(--text-label)] italic">
              {connected ? 'Belum ada scene OBS.' : 'Hubungkan dock host untuk memuat daftar scene.'}
            </div>
          ) : filteredScenes.length === 0 ? (
            <div className="col-span-full py-6 text-center text-[10px] text-[var(--text-label)] italic">
              Tidak ada scene yang cocok dengan “{sceneQuery.trim()}”.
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
                onSelect={(name) => void setScene(name)}
              />
            ))
          )}
        </div>
      </div>

      {/* Sources */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--panel-bg)] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Eye className="h-3.5 w-3.5 text-[var(--text-label)] shrink-0" />
            <span className="text-[10px] font-black uppercase tracking-wider shrink-0">Sources</span>
            <span className="rounded-full bg-[var(--bg-color)] border border-[var(--border-color)] px-1.5 py-0.5 text-[8px] font-black text-[var(--text-label)] shrink-0">
              {normalizedSourceQuery ? `${filteredSources.length}/${state.sources.length}` : state.sources.length}
            </span>
            {activeScene ? (
              <span className="truncate rounded-full bg-[var(--bg-color)] border border-[var(--border-color)] px-1.5 py-0.5 text-[8px] font-bold text-[var(--text-label)]">
                {activeScene}
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <ViewToggle value={sourceView} onChange={setSourceView} />
            <button
              type="button"
              onClick={() => void loadSources(activeScene)}
              disabled={!connected || !activeScene}
              title="Refresh sources"
              className="grid h-7 w-7 place-items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-color)] text-[var(--text-label)] hover:text-[var(--text-main)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
          </div>
        </div>

        <SearchField value={sourceQuery} onChange={setSourceQuery} placeholder="Cari source..." />

        <div
          className={`max-h-[240px] overflow-y-auto mdock-scroll pr-0.5 ${
            sourceView === 'grid' ? 'grid content-start grid-cols-2 gap-1.5' : 'space-y-1.5'
          }`}
        >
          {state.sources.length === 0 ? (
            <div className="col-span-full py-6 text-center text-[10px] text-[var(--text-label)] italic">
              {connected ? 'Pilih scene untuk melihat source.' : 'Hubungkan dock host untuk memuat daftar source.'}
            </div>
          ) : filteredSources.length === 0 ? (
            <div className="col-span-full py-6 text-center text-[10px] text-[var(--text-label)] italic">
              Tidak ada source yang cocok dengan “{sourceQuery.trim()}”.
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
      </div>

      {/* Confirm modal (theme-aware, centered) */}
      {confirm.open && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setConfirm((prev) => ({ ...prev, open: false }))}
          className="fixed inset-0 z-[250] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-xl border-2 border-[var(--border-color)] bg-[var(--panel-bg)] p-4 shadow-2xl mdock-animate-fade-in space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-red-500/15 text-red-500">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[var(--text-main)]">{confirm.title}</p>
                <p className="mt-1 text-xs text-[var(--text-label)] leading-relaxed">{confirm.description}</p>
              </div>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirm((prev) => ({ ...prev, open: false }))}
                className="flex-1 py-2 px-3 text-xs font-bold uppercase tracking-wider rounded-lg border border-[var(--border-color)] bg-[var(--bg-color)] text-[var(--text-main)] hover:opacity-85 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  confirm.onConfirm();
                  setConfirm((prev) => ({ ...prev, open: false }));
                }}
                className="flex-1 py-2 px-3 text-xs font-bold uppercase tracking-wider rounded-lg bg-red-500 hover:bg-red-600 text-white cursor-pointer"
              >
                Lanjutkan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

