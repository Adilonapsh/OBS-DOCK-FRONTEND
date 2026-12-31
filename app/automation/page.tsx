"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { ElementType } from "react";
import { useSearchParams } from "next/navigation";
import { io, type Socket } from "socket.io-client";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Globe,
  History,
  Layers,
  Menu,
  MessageSquare,
  Monitor,
  Plug,
  Plus,
  Play,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Webhook,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { gooeyToast } from "goey-toast";
import Sidebar from "@/app/components/Sidebar";
import ThemeToggle from "@/app/components/ThemeToggle";
import ConfirmModal from "@/app/components/ConfirmModal";
import { getSocketUrl } from "@/app/widgets/_shared/utils/socket";
import { createClient } from "@/utils/supabase/client";
import {
  ACTION_TYPE_OPTIONS,
  HTTP_METHOD_OPTIONS,
  OBS_PRESET_GROUPS,
  actionHeadline,
  createEmptyAction,
  describeTrigger,
  isObsFilterPreset,
  isObsSourcePreset,
  makeAutomationId,
  type AutomationAction,
  type AutomationActionType,
  type AutomationHostState,
  type AutomationLog,
  type AutomationRule,
  type AutomationStep,
} from "@/app/lib/automation";

const DEFAULT_HOST: AutomationHostState = {
  online: false,
  obsConnected: false,
  sbConnected: false,
  scenes: [],
  sources: [],
  filters: [],
  audioInputs: [],
  sbActions: [],
  updatedAt: 0,
};

const MAX_DEPTH = 4;
const MAX_KEYWORDS = 25;

function formatTime(ts: number): string {
  if (!ts) return "-";
  return new Date(ts).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

const inputCls =
  "w-full h-10 px-3 bg-white/5 border border-white/10 rounded-xl text-[12px] text-white placeholder:text-gray-600 focus:outline-none focus:border-cyan-500/60 focus:ring-2 focus:ring-cyan-500/10 transition-colors";
const textareaCls =
  "w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-[12px] text-white placeholder:text-gray-600 focus:outline-none focus:border-cyan-500/60 focus:ring-2 focus:ring-cyan-500/10 transition-colors resize-y font-mono-custom";
const labelCls = "block text-[11px] font-bold text-gray-400 mb-1.5";
const helperCls = "text-[11px] text-gray-500 leading-relaxed";
const iconBtnCls =
  "w-8 h-8 grid place-items-center rounded-lg border border-white/10 bg-white/[0.03] text-gray-400 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 disabled:pointer-events-none transition-colors";
const secondaryBtnCls =
  "inline-flex items-center justify-center gap-1.5 h-10 px-3.5 btn-secondary border rounded-xl text-[11px] font-black uppercase disabled:opacity-40 transition-colors";

const TYPE_META: Record<AutomationActionType, { icon: ElementType; color: string; bg: string; label: string }> = {
  obs: { icon: Monitor, color: "text-purple-400", bg: "bg-purple-500/10", label: "OBS" },
  streamerbot: { icon: Plug, color: "text-emerald-400", bg: "bg-emerald-500/10", label: "Streamer.bot" },
  http: { icon: Globe, color: "text-amber-400", bg: "bg-amber-500/10", label: "HTTP Request" },
  delay: { icon: Clock, color: "text-cyan-400", bg: "bg-cyan-500/10", label: "Delay" },
  multi: { icon: Layers, color: "text-cyan-400", bg: "bg-cyan-500/10", label: "Multi Action" },
};

function swapInList(list: AutomationAction[], id: string, dir: -1 | 1): { list: AutomationAction[]; moved: boolean } {
  const idx = list.findIndex((a) => a.id === id);
  if (idx >= 0) {
    const to = idx + dir;
    if (to < 0 || to >= list.length) return { list, moved: false };
    const next = [...list];
    [next[idx], next[to]] = [next[to], next[idx]];
    return { list: next, moved: true };
  }
  for (let i = 0; i < list.length; i += 1) {
    const a = list[i];
    if (!a.children || a.children.length === 0) continue;
    const res = swapInList(a.children, id, dir);
    if (res.moved) {
      const next = [...list];
      next[i] = { ...a, children: res.list };
      return { list: next, moved: true };
    }
  }
  return { list, moved: false };
}

function Toggle({
  checked,
  onChange,
  title,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  title?: string;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label || title || "Toggle"}
      title={title}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={`w-9 h-5 rounded-full relative transition-colors shrink-0 ${checked ? "bg-emerald-500" : "bg-white/20"}`}
    >
      <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${checked ? "left-[18px]" : "left-0.5"}`} />
    </button>
  );
}

// ===== Dropdown yang bisa dicari (untuk scene, source, filter, input, action SB) =====
type SearchOption = { value: string; label: string; hint?: string };

function SearchSelect({
  value,
  displayValue,
  options,
  onChange,
  onCustom,
  placeholder,
  searchPlaceholder,
  emptyText,
  allowCustom = false,
  disabled = false,
}: {
  value: string;
  displayValue?: string;
  options: SearchOption[];
  onChange: (value: string, label: string) => void;
  onCustom?: (query: string) => void;
  placeholder: string;
  searchPlaceholder?: string;
  emptyText?: string;
  allowCustom?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const selected = options.find((o) => o.value === value);
  const label = selected ? selected.label : (displayValue || value || "");
  const q = query.trim().toLowerCase();
  const filtered = q
    ? options.filter((o) => o.label.toLowerCase().includes(q) || (o.hint || "").toLowerCase().includes(q))
    : options;
  const exactExists = filtered.some((o) => o.label.toLowerCase() === q);

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`${inputCls} flex items-center justify-between gap-2 text-left disabled:opacity-50`}
      >
        <span className={`truncate ${label ? "text-slate-900 dark:text-white" : "text-gray-500"}`}>{label || placeholder}</span>
        <ChevronDown className={`w-4 h-4 text-gray-500 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute z-50 mt-1.5 w-full min-w-[230px] rounded-xl border border-white/10 bg-[#161616] shadow-2xl overflow-hidden">
          <div className="p-2 border-b border-white/5 flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-gray-500 shrink-0" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setOpen(false);
                if (e.key === "Enter" && allowCustom && !exactExists && query.trim()) {
                  e.preventDefault();
                  const text = query.trim();
                  if (onCustom) onCustom(text);
                  else onChange(text, text);
                  setOpen(false);
                }
              }}
              placeholder={searchPlaceholder || "Cari..."}
              className="flex-1 min-w-0 bg-transparent text-[12px] text-white placeholder:text-gray-600 focus:outline-none"
            />
            {query ? (
              <button type="button" onClick={() => setQuery("")} className="text-gray-500 hover:text-white" title="Hapus pencarian">
                <X className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>
          <div className="max-h-60 overflow-y-auto p-1" role="listbox">
            {filtered.length === 0 && !allowCustom && (
              <div className="px-2.5 py-3 text-[11px] text-gray-500">{emptyText || "Tidak ada pilihan yang cocok."}</div>
            )}
            {filtered.map((o) => {
              const active = o.value === value;
              return (
                <button
                  key={o.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(o.value, o.label);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-[12px] transition-colors ${
                    active ? "bg-cyan-500/10 text-cyan-400 font-bold" : "text-gray-300 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <span className="flex-1 truncate">{o.label}</span>
                  {o.hint ? <span className="text-[10px] text-gray-500 shrink-0">{o.hint}</span> : null}
                  {active ? <Check className="w-3.5 h-3.5 shrink-0" /> : null}
                </button>
              );
            })}
            {allowCustom && query.trim() && !exactExists && (
              <button
                type="button"
                onClick={() => {
                  const text = query.trim();
                  if (onCustom) onCustom(text);
                  else onChange(text, text);
                  setOpen(false);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 mt-1 rounded-lg text-left text-[12px] text-cyan-400 hover:bg-cyan-500/10 border-t border-white/5"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" /> Pakai "{query.trim()}"
              </button>
            )}
            {allowCustom && !query.trim() && options.length === 0 && (
              <div className="px-2.5 py-3 text-[11px] text-gray-500">{emptyText || "Belum ada data dari OBS. Ketik di kotak pencarian untuk memakai nama manual."}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ===== Recursive Action Editor =====
function ActionEditor({
  action,
  depth,
  step,
  host,
  allSources,
  onChange,
  onRemove,
  onMove,
  canMoveUp,
  canMoveDown,
}: {
  action: AutomationAction;
  depth: number;
  step: number;
  host: AutomationHostState;
  allSources: string[];
  onChange: (next: AutomationAction) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  const disabled = action.enabled === false;
  const patch = (p: Partial<AutomationAction>) => onChange({ ...action, ...p });
  const meta = TYPE_META[action.type] || { icon: Zap, color: "text-cyan-400", bg: "bg-cyan-500/10", label: action.type };
  const TypeIcon = meta.icon;
  const children = action.children || [];
  const setChildren = (next: AutomationAction[]) => onChange({ ...action, children: next });
  const obsPreset = action.obsPreset || "scene";
  const needsScene = obsPreset === "scene" || obsPreset === "previewScene" || isObsSourcePreset(obsPreset);
  const sceneSources = useMemo(() => {
    if (!action.sceneName) return [] as string[];
    const names = host.sources.filter((s) => s.scene === action.sceneName).map((s) => s.name);
    return Array.from(new Set(names));
  }, [host.sources, action.sceneName]);
  const filterNames = useMemo(() => {
    if (!action.sourceName) return [] as string[];
    return Array.from(new Set(host.filters.filter((f) => f.source === action.sourceName).map((f) => f.name)));
  }, [host.filters, action.sourceName]);

  return (
    <div
      className={`rounded-2xl border transition-colors ${
        action.type === "multi" ? "border-cyan-500/30 bg-cyan-500/[0.03]" : "border-white/10 bg-white/[0.02]"
      } ${disabled ? "opacity-60" : ""}`}
    >
      {/* Header kartu aksi */}
      <div className="flex items-center gap-2.5 p-3">
        <span className="w-6 h-6 rounded-full bg-white/5 border border-white/10 grid place-items-center text-[10px] font-black text-gray-400 shrink-0" title={`Langkah ${step}`}>
          {step}
        </span>
        <span className={`w-8 h-8 rounded-xl grid place-items-center shrink-0 ${meta.bg} ${meta.color}`}>
          <TypeIcon className="w-4 h-4" />
        </span>
        <div className="flex-1 min-w-0">
          <div className="text-[12px] font-bold text-white truncate">{actionHeadline(action)}</div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-gray-500">{meta.label}</div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Toggle checked={!disabled} onChange={(v) => patch({ enabled: v })} title={disabled ? "Aksi nonaktif, klik untuk mengaktifkan" : "Aksi aktif, klik untuk menonaktifkan"} />
          <button type="button" onClick={() => onMove(-1)} disabled={!canMoveUp} className={iconBtnCls} title="Pindah ke atas">
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => onMove(1)} disabled={!canMoveDown} className={iconBtnCls} title="Pindah ke bawah">
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="w-8 h-8 grid place-items-center rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20 transition-colors"
            title="Hapus aksi"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="px-3 pb-3 pt-3 border-t border-white/5 space-y-3.5">
        {/* OBS */}
        {action.type === "obs" && (
          <div className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Aksi OBS</label>
                <select
                  value={obsPreset}
                  onChange={(e) => patch({ obsPreset: e.target.value as AutomationAction["obsPreset"] })}
                  className={inputCls}
                >
                  {OBS_PRESET_GROUPS.map((group) => (
                    <optgroup key={group.label} label={group.label} className="bg-[#161616] text-white">
                      {group.options.map((o) => (
                        <option key={o.value} value={o.value} className="bg-[#161616] text-white">
                          {o.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              {needsScene && (
                <div>
                  <label className={labelCls}>Scene OBS</label>
                  <SearchSelect
                    value={action.sceneName || ""}
                    options={host.scenes.map((s) => ({ value: s, label: s }))}
                    onChange={(v) => patch({ sceneName: v })}
                    placeholder="Pilih atau cari scene..."
                    searchPlaceholder="Cari scene OBS..."
                    allowCustom
                    emptyText="Belum ada scene terbaca dari OBS. Ketik nama scene untuk memakai manual."
                  />
                </div>
              )}

              {isObsSourcePreset(obsPreset) && (
                <div>
                  <label className={labelCls}>Source di dalam scene</label>
                  <SearchSelect
                    value={action.sourceName || ""}
                    options={sceneSources.map((s) => ({ value: s, label: s }))}
                    onChange={(v) => patch({ sourceName: v })}
                    placeholder="Pilih atau cari source..."
                    searchPlaceholder="Cari source di scene ini..."
                    allowCustom
                    emptyText={
                      action.sceneName
                        ? "Belum ada source terbaca untuk scene ini. Ketik nama source untuk memakai manual."
                        : "Pilih scene dulu agar daftar source muncul, atau ketik nama source manual."
                    }
                  />
                </div>
              )}

              {isObsFilterPreset(obsPreset) && (
                <>
                  <div>
                    <label className={labelCls}>Source yang punya filter</label>
                    <SearchSelect
                      value={action.sourceName || ""}
                      options={allSources.map((s) => ({ value: s, label: s }))}
                      onChange={(v) => patch({ sourceName: v })}
                      placeholder="Pilih atau cari source..."
                      searchPlaceholder="Cari source..."
                      allowCustom
                      emptyText="Belum ada daftar source dari OBS. Ketik nama source untuk memakai manual."
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Nama Filter</label>
                    <SearchSelect
                      value={action.filterName || ""}
                      options={filterNames.map((f) => ({ value: f, label: f }))}
                      onChange={(v) => patch({ filterName: v })}
                      placeholder="Pilih atau cari filter..."
                      searchPlaceholder="Cari filter..."
                      allowCustom
                      emptyText={
                        action.sourceName
                          ? "Belum ada filter terbaca untuk source ini. Ketik nama filter untuk memakai manual."
                          : "Pilih source dulu agar daftar filter muncul, atau ketik nama filter manual."
                      }
                    />
                  </div>
                </>
              )}

              {obsPreset === "toggleMute" && (
                <div>
                  <label className={labelCls}>Input Audio OBS</label>
                  <SearchSelect
                    value={action.inputName || ""}
                    options={host.audioInputs.map((s) => ({ value: s, label: s }))}
                    onChange={(v) => patch({ inputName: v })}
                    placeholder="Pilih atau cari input audio..."
                    searchPlaceholder="Cari input audio..."
                    allowCustom
                    emptyText="Belum ada input audio terbaca dari OBS. Ketik nama input untuk memakai manual."
                  />
                </div>
              )}
            </div>

            {isObsSourcePreset(obsPreset) && host.scenes.length > 0 && sceneSources.length === 0 && action.sceneName && (
              <p className="text-[11px] text-gray-500">Source untuk scene ini belum terbaca dari OBS. Klik Refresh di kartu status atau ketik nama source manual.</p>
            )}
            {host.online && !host.obsConnected && (
              <p className="text-[11px] text-amber-400">Dock online, tapi OBS belum tersambung. Aksi OBS akan gagal sampai OBS terhubung di Dock.</p>
            )}
          </div>
        )}

        {/* Streamer.bot */}
        {action.type === "streamerbot" && (
          <div className="space-y-3">
            <div>
              <label className={labelCls}>Action Streamer.bot</label>
              <SearchSelect
                value={action.sbActionId || ""}
                displayValue={action.sbActionName || ""}
                options={host.sbActions.map((a) => ({ value: a.id || a.name, label: a.name, hint: a.id ? undefined : "nama" }))}
                onChange={(v) => {
                  const found = host.sbActions.find((a) => (a.id || a.name) === v);
                  patch({
                    sbActionId: found?.id ? found.id : "",
                    sbActionName: found?.name || "",
                  });
                }}
                onCustom={(q) => patch({ sbActionId: "", sbActionName: q })}
                placeholder="Cari atau pilih action..."
                searchPlaceholder="Cari action Streamer.bot..."
                allowCustom
                emptyText="Belum ada action terbaca dari Streamer.bot. Ketik nama action untuk memakai manual."
              />
              <p className={`${helperCls} mt-1.5`}>
                {host.sbActions.length > 0
                  ? `${host.sbActions.length} action tersedia dari Streamer.bot di Dock. Ketik untuk mencari, atau ketik nama lain untuk memakai nama manual.`
                  : "Dock belum membaca daftar action Streamer.bot. Ketik nama action manual atau klik Refresh saat Dock & Streamer.bot tersambung."}
              </p>
            </div>
            {host.online && !host.sbConnected && (
              <p className="text-[11px] text-amber-400">Streamer.bot belum tersambung di Dock. Action Streamer.bot akan gagal.</p>
            )}
          </div>
        )}

        {/* HTTP */}
        {action.type === "http" && (
          <div className="space-y-3">
            <div className="grid sm:grid-cols-[112px_1fr] gap-3">
              <div>
                <label className={labelCls}>Method</label>
                <select value={action.method || "GET"} onChange={(e) => patch({ method: e.target.value })} className={inputCls}>
                  {HTTP_METHOD_OPTIONS.map((m) => (
                    <option key={m} value={m} className="bg-[#161616] text-white">
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>URL</label>
                <input
                  value={action.url || ""}
                  onChange={(e) => patch({ url: e.target.value })}
                  placeholder="http://192.168.1.10/api/lampu?on=1"
                  className={inputCls}
                />
              </div>
            </div>
            <details className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5" open={Boolean(action.headers || action.body)}>
              <summary className="text-[11px] font-bold text-gray-400 cursor-pointer select-none">Pengaturan lanjutan (headers, body, timeout)</summary>
              <div className="mt-3 space-y-3">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>Headers (satu per baris: Nama: Value)</label>
                    <textarea
                      value={action.headers || ""}
                      onChange={(e) => patch({ headers: e.target.value })}
                      rows={2}
                      placeholder={"Authorization: Bearer ...\nContent-Type: application/json"}
                      className={textareaCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Body (POST/PUT/PATCH)</label>
                    <textarea
                      value={action.body || ""}
                      onChange={(e) => patch({ body: e.target.value })}
                      rows={2}
                      placeholder='{"power": true}'
                      className={textareaCls}
                    />
                  </div>
                </div>
                <div className="w-44">
                  <label className={labelCls}>Timeout (ms)</label>
                  <input
                    type="number"
                    min={500}
                    max={30000}
                    step={100}
                    value={action.timeoutMs ?? 10000}
                    onChange={(e) => patch({ timeoutMs: Math.max(500, Math.min(30000, Number(e.target.value) || 10000)) })}
                    className={inputCls}
                  />
                </div>
              </div>
            </details>
            <p className={helperCls}>
              Request dijalankan dari browser Dock (PC streaming). Endpoint harus bisa diakses dari PC itu dan mengizinkan CORS dari origin dashboard ini.
            </p>
          </div>
        )}

        {/* Delay */}
        {action.type === "delay" && (
          <div className="space-y-2.5">
            <div className="w-full sm:w-56">
              <label className={labelCls}>Jeda (milidetik)</label>
              <input
                type="number"
                min={0}
                max={600000}
                step={100}
                value={action.ms ?? 500}
                onChange={(e) => patch({ ms: Math.max(0, Math.min(600000, Number(e.target.value) || 0)) })}
                className={inputCls}
              />
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] text-gray-500">Cepat:</span>
              {[
                { ms: 500, label: "0,5 dtk" },
                { ms: 1000, label: "1 dtk" },
                { ms: 2000, label: "2 dtk" },
                { ms: 5000, label: "5 dtk" },
              ].map((q) => (
                <button
                  key={q.ms}
                  type="button"
                  onClick={() => patch({ ms: q.ms })}
                  className={`h-7 px-2.5 rounded-lg border text-[11px] font-bold transition-colors ${
                    (action.ms ?? 500) === q.ms
                      ? "border-cyan-500/50 bg-cyan-500/10 text-cyan-400"
                      : "border-white/10 bg-white/[0.02] text-gray-400 hover:text-white hover:border-white/20"
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Multi Action */}
        {action.type === "multi" && (
          <div className="space-y-3">
            <div>
              <label className={labelCls}>Nama grup (opsional)</label>
              <input
                value={action.label || ""}
                onChange={(e) => patch({ label: e.target.value })}
                placeholder="mis. Setup BRB"
                className={inputCls}
              />
            </div>
            <div className="space-y-2.5 pl-3 ml-1 border-l-2 border-cyan-500/20">
              {children.length === 0 ? (
                <p className="text-[11px] text-gray-500 py-1">Belum ada sub-aksi. Tambahkan aksi di bawah ini. Semuanya akan dijalankan berurutan dari atas ke bawah.</p>
              ) : (
                children.map((child, idx) => (
                  <ActionEditor
                    key={child.id}
                    action={child}
                    depth={depth + 1}
                    step={idx + 1}
                    host={host}
                    allSources={allSources}
                    onChange={(next) => setChildren(children.map((c) => (c.id === child.id ? next : c)))}
                    onRemove={() => setChildren(children.filter((c) => c.id !== child.id))}
                    onMove={(dir) => {
                      const to = idx + dir;
                      if (to < 0 || to >= children.length) return;
                      const next = [...children];
                      [next[idx], next[to]] = [next[to], next[idx]];
                      setChildren(next);
                    }}
                    canMoveUp={idx > 0}
                    canMoveDown={idx < children.length - 1}
                  />
                ))
              )}
            </div>
            {depth < MAX_DEPTH ? (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-bold text-gray-500">Tambah sub-aksi:</span>
                {ACTION_TYPE_OPTIONS.map((o) => {
                  const m = TYPE_META[o.value];
                  const Icon = m.icon;
                  return (
                    <button
                      key={o.value}
                      type="button"
                      onClick={() => setChildren([...children, createEmptyAction(o.value, depth + 1)])}
                      className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-white/10 bg-white/[0.02] text-[11px] font-bold text-gray-300 hover:border-cyan-500/40 hover:bg-cyan-500/[0.05] hover:text-white transition-colors"
                    >
                      <Icon className={`w-3.5 h-3.5 ${m.color}`} />
                      {m.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-[11px] text-amber-400">Batas kedalaman Multi Action tercapai.</p>
            )}
          </div>
        )}

        <label className="inline-flex items-start gap-2 text-[11px] text-gray-400 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={action.continueOnError === true}
            onChange={(e) => patch({ continueOnError: e.target.checked })}
            className="accent-cyan-500 w-3.5 h-3.5 mt-0.5"
          />
          <span>
            Lanjut ke aksi berikutnya walau {action.type === "multi" ? "ada sub-aksi yang gagal" : "aksi ini gagal"}
          </span>
        </label>
      </div>
    </div>
  );
}

// ===== Log step tree =====
function StepRow({ step, depth }: { step: AutomationStep; depth: number }) {
  return (
    <div>
      <div className="flex items-start gap-2 text-[12px]" style={{ paddingLeft: depth * 18 }}>
        {step.skipped ? (
          <span className="w-3.5 h-3.5 grid place-items-center text-gray-500 shrink-0 mt-0.5">–</span>
        ) : step.ok ? (
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
        ) : (
          <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
        )}
        <span className={step.ok ? "text-gray-300" : "text-red-300"}>
          {step.label}
          {step.skipped ? " (nonaktif)" : ""}
          {step.message ? <span className="text-gray-500"> · {step.message}</span> : null}
          {typeof step.ms === "number" && step.ms > 0 ? <span className="text-gray-500"> ({step.ms} ms)</span> : null}
        </span>
      </div>
      {step.children && step.children.length > 0 && (
        <div className="mt-1.5 space-y-1.5">
          {step.children.map((c, i) => (
            <StepRow key={`${c.nodeId}-${i}`} step={c} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

function LogCard({ log }: { log: AutomationLog }) {
  const ok = log.ok;
  return (
    <div className={`rounded-2xl border p-3.5 space-y-2.5 ${ok ? "border-emerald-500/25 bg-emerald-500/[0.04]" : "border-red-500/25 bg-red-500/[0.04]"}`}>
      <div className="flex items-start gap-2.5">
        {ok ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" /> : <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-white font-bold text-[13px]">{log.ruleName}</span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/5 text-gray-400">{log.trigger}</span>
            <span className="text-[11px] text-gray-500 font-mono-custom ml-auto">{formatTime(log.at)} · {log.durationMs} ms</span>
          </div>
          {log.text ? <div className="text-[12px] text-gray-400 mt-1">Terdengar: “{log.text}”</div> : null}
          {log.error ? <div className="text-[12px] text-red-300 mt-1">{log.error}</div> : null}
        </div>
      </div>
      {log.steps.length > 0 && (
        <div className="space-y-1.5 pl-1 pt-1 border-t border-white/5">
          {log.steps.map((s, i) => (
            <StepRow key={`${s.nodeId}-${i}`} step={s} depth={0} />
          ))}
        </div>
      )}
    </div>
  );
}

function StatusTile({
  icon: Icon,
  title,
  value,
  tone,
  sub,
  action,
}: {
  icon: ElementType;
  title: string;
  value: string;
  tone: "ok" | "muted";
  sub: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-[#161616] border border-white/10 rounded-2xl p-4">
      <div className="flex items-center gap-2 text-[11px] font-bold text-gray-500">
        <Icon className="w-3.5 h-3.5" />
        <span className="flex-1">{title}</span>
        {action}
      </div>
      <div className={`font-black text-[16px] mt-2 truncate ${tone === "ok" ? "text-emerald-400" : "text-gray-400"}`}>{value}</div>
      <p className="text-[11px] text-gray-500 mt-1 leading-relaxed">{sub}</p>
    </div>
  );
}

function AutomationInner() {
  const searchParams = useSearchParams();
  const supabase = useMemo(() => createClient(), []);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [user, setUser] = useState<Pick<User, "id" | "email" | "user_metadata"> | null>(null);
  const [privateKey, setPrivateKey] = useState(() => searchParams.get("key")?.trim() || "");
  const [keyResolved, setKeyResolved] = useState(false);

  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [logs, setLogs] = useState<AutomationLog[]>([]);
  const [host, setHost] = useState<AutomationHostState>(DEFAULT_HOST);
  const [lastHeard, setLastHeard] = useState<{ text: string; at: number } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sockConnected, setSockConnected] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmReloadOpen, setConfirmReloadOpen] = useState(false);
  const [showLogs, setShowLogs] = useState(true);
  const [keywordInput, setKeywordInput] = useState("");
  const [ruleQuery, setRuleQuery] = useState("");
  const [lastSavedAt, setLastSavedAt] = useState(0);

  const socketRef = useRef<Socket | null>(null);
  const savingRef = useRef(false);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  const privateKeyRef = useRef(privateKey);
  privateKeyRef.current = privateKey;

  // Resolve user + private key (URL key > storage > profiles.private_key).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const urlKey = searchParams.get("key")?.trim() || "";
      let stored = "";
      try {
        stored =
          sessionStorage.getItem("dock_private_verified") ||
          sessionStorage.getItem("bypass_private_key") ||
          localStorage.getItem("dock_private_key") ||
          "";
      } catch {}

      const {
        data: { user: currentUser },
      } = await supabase.auth.getUser();
      if (cancelled) return;
      if (currentUser) {
        setUser({ id: currentUser.id, email: currentUser.email, user_metadata: currentUser.user_metadata });
      }
      let key = urlKey || stored;
      if (!key && currentUser) {
        try {
          const { data } = await supabase.from("profiles").select("private_key").eq("id", currentUser.id).single();
          key = String((data as { private_key?: string } | null)?.private_key || "");
        } catch {}
      }
      if (!cancelled) {
        setPrivateKey(key);
        setKeyResolved(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [searchParams, supabase]);

  // Socket ke backend: ambil state, terima update host/log/transkrip subtitle.
  useEffect(() => {
    if (!keyResolved || !privateKey) return;
    const s = io(getSocketUrl(), { transports: ["websocket", "polling"], reconnection: true, reconnectionDelayMax: 5000 });
    socketRef.current = s;
    const room = privateKey;

    const join = () => {
      setSockConnected(true);
      s.emit("join-room", room);
      s.emit("automation-get", { privateKey: room });
    };
    s.on("connect", join);
    s.on("disconnect", () => setSockConnected(false));

    s.on("automation-state", (p: any) => {
      if (!p || (p.privateKey && p.privateKey !== room)) return;
      const nextRules: AutomationRule[] = Array.isArray(p.rules) ? p.rules : [];
      setRules(nextRules);
      setLogs(Array.isArray(p.logs) ? p.logs : []);
      setHost({ ...DEFAULT_HOST, ...(p.host || {}) });
      setLoaded(true);
      setDirty(false);
      setSelectedId((prev) => (prev && nextRules.some((r) => r.id === prev) ? prev : nextRules[0]?.id ?? null));
      if (savingRef.current) {
        savingRef.current = false;
        setSaving(false);
        setLastSavedAt(Date.now());
        gooeyToast.success("Automation disimpan.");
      }
    });

    s.on("automation-host-state", (p: any) => {
      if (!p || (p.privateKey && p.privateKey !== room)) return;
      setHost({ ...DEFAULT_HOST, ...p });
    });

    s.on("automation-log", (p: any) => {
      if (!p || (p.privateKey && p.privateKey !== room) || !p.log) return;
      const log = p.log as AutomationLog;
      setLogs((prev) => [log, ...prev].slice(0, 40));
      setTestingId(null);
      if (log.ok) gooeyToast.success(`Automation "${log.ruleName}" berhasil dijalankan.`);
      else gooeyToast.error(`Automation "${log.ruleName}" gagal: ${log.error || "lihat log"}`);
    });

    s.on("automation-subtitle", (p: any) => {
      if (!p || (p.privateKey && p.privateKey !== room)) return;
      const text = String(p.text || "").trim();
      if (text) setLastHeard({ text, at: Number(p.at) || Date.now() });
    });

    return () => {
      s.off("connect", join);
      s.off("automation-state");
      s.off("automation-host-state");
      s.off("automation-log");
      s.off("automation-subtitle");
      s.disconnect();
      setSockConnected(false);
      if (socketRef.current === s) socketRef.current = null;
    };
  }, [keyResolved, privateKey]);

  // Reset input kata kunci saat ganti rule terpilih.
  useEffect(() => {
    setKeywordInput("");
  }, [selectedId]);

  const selected = useMemo(() => rules.find((r) => r.id === selectedId) || null, [rules, selectedId]);

  const allObsSources = useMemo(() => {
    const set = new Set<string>();
    for (const s of host.sources) if (s.name) set.add(s.name);
    for (const n of host.audioInputs) if (n) set.add(n);
    return Array.from(set);
  }, [host.sources, host.audioInputs]);

  const filteredRules = useMemo(() => {
    const q = ruleQuery.trim().toLowerCase();
    if (!q) return rules;
    return rules.filter((r) => {
      const hay = [
        r.name,
        describeTrigger(r.trigger),
        r.enabled ? "aktif" : "nonaktif",
        ...r.actions.map((a) => `${actionHeadline(a)} ${a.type}`),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [rules, ruleQuery]);

  const patchRule = (id: string, patch: Partial<AutomationRule>) => {
    setRules((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    setDirty(true);
  };

  const handleAddRule = () => {
    const rule: AutomationRule = {
      id: makeAutomationId("rule"),
      name: "Rule Baru",
      enabled: true,
      trigger: { type: "subtitle", keywords: [] },
      cooldownMs: 1500,
      actions: [],
    };
    setRules((prev) => [...prev, rule]);
    setSelectedId(rule.id);
    setDirty(true);
  };

  const handleDeleteRule = (id: string) => {
    setRules((prev) => {
      const next = prev.filter((r) => r.id !== id);
      setSelectedId((cur) => (cur === id ? next[0]?.id ?? null : cur));
      return next;
    });
    setDirty(true);
  };

  const handleSave = () => {
    const sock = socketRef.current;
    if (!sock || !sock.connected || !privateKey) {
      gooeyToast.error("Belum terhubung ke server. Coba lagi sebentar.");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    sock.emit("automation-save", { privateKey, rules });
  };

  const reloadState = () => {
    const sock = socketRef.current;
    if (!sock || !sock.connected || !privateKey) return;
    saveDirtyRef.current = false;
    sock.emit("automation-get", { privateKey });
    setConfirmReloadOpen(false);
    gooeyToast.info("State dimuat ulang dari server.");
  };
  const saveDirtyRef = useRef(false);

  const handleReloadClick = () => {
    if (dirtyRef.current) {
      setConfirmReloadOpen(true);
      return;
    }
    reloadState();
  };

  const handleTest = (ruleId: string) => {
    const sock = socketRef.current;
    if (!sock || !sock.connected) {
      gooeyToast.error("Socket belum terhubung.");
      return;
    }
    if (dirtyRef.current) {
      gooeyToast.error("Simpan perubahan dulu sebelum tes.");
      return;
    }
    if (!host.online) {
      gooeyToast.error("Dock host belum terhubung. Buka /dock di PC streaming dulu.");
      return;
    }
    setTestingId(ruleId);
    sock.emit("automation-test", { privateKey, ruleId });
    setTimeout(() => setTestingId((cur) => (cur === ruleId ? null : cur)), 12000);
  };

  const handleRefreshHost = () => {
    const sock = socketRef.current;
    if (!sock || !sock.connected) return;
    sock.emit("automation-caps-refresh", { privateKey });
    gooeyToast.info("Meminta daftar scene, source, filter & action terbaru dari Dock...");
  };

  const handleClearLogs = () => {
    const sock = socketRef.current;
    if (!sock || !sock.connected) return;
    sock.emit("automation-clear-logs", { privateKey });
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      gooeyToast.success("Disalin.");
    } catch {
      gooeyToast.error("Gagal menyalin.");
    }
  };

  // ===== Keyword helpers =====
  const addKeywordsFromInput = () => {
    if (!selected || selected.trigger.type !== "subtitle") return;
    const parts = keywordInput
      .split(/[,\n]/)
      .map((k) => k.trim())
      .filter((k) => !!k);
    if (parts.length === 0) return;
    const existing = selected.trigger.keywords || [];
    const lower = new Set(existing.map((k) => k.toLowerCase()));
    const next = [...existing];
    for (const part of parts) {
      if (lower.has(part.toLowerCase())) continue;
      if (next.length >= MAX_KEYWORDS) break;
      lower.add(part.toLowerCase());
      next.push(part);
    }
    setKeywordInput("");
    patchRule(selected.id, { trigger: { type: "subtitle", keywords: next } });
  };

  const removeKeyword = (kw: string) => {
    if (!selected || selected.trigger.type !== "subtitle") return;
    patchRule(selected.id, { trigger: { type: "subtitle", keywords: selected.trigger.keywords.filter((k) => k !== kw) } });
  };

  const addRootAction = (type: AutomationActionType) => {
    if (!selected) return;
    patchRule(selected.id, { actions: [...selected.actions, createEmptyAction(type, 0)] });
  };

  const webhookUrl = selected && selected.trigger.type === "webhook" ? `${getSocketUrl()}/api/automation/webhook/${selected.id}` : "";
  const keywords = selected && selected.trigger.type === "subtitle" ? selected.trigger.keywords : [];
  const cooldownSeconds = selected ? Math.round(((selected.cooldownMs ?? 1500) / 100) / 10 * 10) / 10 : 1.5;

  return (
    <div className="min-h-screen bg-[#0a0a0a] flex">
      <Sidebar active="automation" open={sidebarOpen} onClose={() => setSidebarOpen(false)} user={user} />

      <div className="flex-1 flex flex-col min-w-0 lg:pl-[240px]">
        <header className="h-14 bg-[#121212] border-b border-white/5 flex items-center justify-between gap-3 px-4 md:px-6 shrink-0 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 -ml-2 text-gray-400 hover:text-white" aria-label="Buka menu">
              <Menu className="w-5 h-5" />
            </button>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-cyan-500 text-black rounded-full text-[10px] font-black tracking-widest uppercase shrink-0">
              <Zap className="w-3 h-3" /> Automation
            </span>
            <span className="hidden md:inline text-[11px] text-gray-500 font-bold truncate">
              {rules.length} rule
              {dirty ? " · ada perubahan belum disimpan" : lastSavedAt ? ` · tersimpan ${formatTime(lastSavedAt)}` : ""}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleSave}
              disabled={!dirty || saving || !sockConnected || !keyResolved || !privateKey}
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-[11px] font-black uppercase transition-colors disabled:opacity-50 ${
                dirty ? "btn-primary" : "btn-secondary border"
              }`}
              title={dirty ? "Simpan perubahan ke server" : "Semua perubahan sudah tersimpan"}
            >
              <Save className="w-3.5 h-3.5" /> {saving ? "Menyimpan..." : dirty ? "Simpan Perubahan" : "Tersimpan"}
            </button>
            <button onClick={handleReloadClick} disabled={!sockConnected || !keyResolved || !privateKey} className={`${iconBtnCls} !w-9 !h-9`} title="Muat ulang state dari server">
              <RefreshCw className="w-4 h-4" />
            </button>
            <ThemeToggle />
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 max-w-[1440px] w-full mx-auto space-y-5">
          {!keyResolved ? (
            <div className="bg-[#161616] border border-white/10 rounded-2xl p-6 text-gray-500 text-[12px]">Memuat akun...</div>
          ) : !privateKey ? (
            <div className="bg-[#161616] border border-red-500/20 rounded-2xl p-6 text-red-300 text-[12px]">
              Private key belum tersedia. Buka lewat menu dashboard (login) atau tambahkan <code className="text-cyan-400">?key=...</code> di URL.
            </div>
          ) : (
            <>
              {/* Status koneksi */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 px-1">
                  <div>
                    <h1 className="text-white font-black text-[18px] leading-tight">Otomasi Stream</h1>
                    <p className="text-[12px] text-gray-500">Atur pemicu dan aksi yang dijalankan otomatis oleh Dock di PC streaming.</p>
                  </div>
                  <button
                    onClick={handleRefreshHost}
                    disabled={!sockConnected}
                    className="inline-flex items-center gap-1.5 h-8 px-3 btn-secondary border rounded-lg text-[10px] font-black uppercase disabled:opacity-40 shrink-0"
                    title="Ambil ulang daftar scene, source, filter, dan action dari Dock"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Refresh
                  </button>
                </div>

                <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
                  <StatusTile
                    icon={Zap}
                    title="Dock Host"
                    value={host.online ? "Online" : "Offline"}
                    tone={host.online ? "ok" : "muted"}
                    sub={host.online ? "Siap menerima perintah otomasi." : "Buka /dock di PC streaming agar aksi bisa dijalankan."}
                  />
                  <StatusTile
                    icon={Monitor}
                    title="OBS"
                    value={host.obsConnected ? "Terhubung" : "Tidak terhubung"}
                    tone={host.obsConnected ? "ok" : "muted"}
                    sub={host.obsConnected ? `${host.scenes.length} scene · ${host.sources.length} source · ${host.filters.length} filter` : "Sambungkan OBS di halaman Dock."}
                  />
                  <StatusTile
                    icon={Plug}
                    title="Streamer.bot"
                    value={host.sbConnected ? "Terhubung" : "Tidak terhubung"}
                    tone={host.sbConnected ? "ok" : "muted"}
                    sub={host.sbConnected ? `${host.sbActions.length} action terbaca` : "Sambungkan Streamer.bot di halaman Dock."}
                  />
                  <StatusTile
                    icon={MessageSquare}
                    title="Transkrip Terakhir"
                    value={lastHeard ? `“${lastHeard.text}”` : "Belum ada"}
                    tone={lastHeard ? "ok" : "muted"}
                    sub={lastHeard ? `Masuk ${formatTime(lastHeard.at)} dari widget Subtitle.` : "Transkrip final dari widget Subtitle (URL ber-key) akan tampil di sini."}
                  />
                </div>

                {!sockConnected && (
                  <div className="flex items-start gap-2.5 bg-amber-500/10 border border-amber-500/25 rounded-2xl px-4 py-3 text-[12px] text-amber-200">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <p>Menghubungkan ke server... Periksa koneksi backend bila pesan ini tidak hilang.</p>
                  </div>
                )}
                {sockConnected && !host.online && (
                  <div className="flex items-start gap-2.5 bg-amber-500/10 border border-amber-500/25 rounded-2xl px-4 py-3 text-[12px] text-amber-200">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <p>
                      Automation Host (Dock) belum terhubung ke room ini. Rule tetap bisa dibuat dan disimpan, tapi tombol <span className="font-bold">Tes</span> dan eksekusi aksi baru jalan setelah <code className="font-bold">/dock</code> dibuka di komputer streaming.
                    </p>
                  </div>
                )}
              </section>

              <div className="grid lg:grid-cols-[310px_1fr] gap-5 items-start">
                {/* Daftar rule */}
                <section className="bg-[#161616] border border-white/10 rounded-2xl p-3.5 space-y-3 lg:sticky lg:top-[76px]">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="text-[11px] font-black uppercase tracking-wider text-gray-400">Daftar Rule ({rules.length})</span>
                    <button onClick={handleAddRule} className="inline-flex items-center gap-1 h-8 px-3 btn-primary rounded-lg text-[11px] font-black uppercase">
                      <Plus className="w-3.5 h-3.5" /> Rule Baru
                    </button>
                  </div>

                  {rules.length > 0 && (
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        value={ruleQuery}
                        onChange={(e) => setRuleQuery(e.target.value)}
                        placeholder="Cari rule, kata kunci, aksi..."
                        className={`${inputCls} !h-9 !pl-9 !pr-8`}
                      />
                      {ruleQuery ? (
                        <button
                          type="button"
                          onClick={() => setRuleQuery("")}
                          className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 grid place-items-center rounded-md text-gray-500 hover:text-white hover:bg-white/5"
                          title="Hapus pencarian"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      ) : null}
                    </div>
                  )}

                  {!loaded ? (
                    <div className="text-[12px] text-gray-500 p-2">Memuat rule...</div>
                  ) : rules.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-white/15 p-5 text-center space-y-2">
                      <div className="mx-auto w-10 h-10 rounded-full bg-cyan-500/10 grid place-items-center text-cyan-400">
                        <Zap className="w-5 h-5" />
                      </div>
                      <p className="text-[12px] font-bold text-white">Belum ada rule</p>
                      <p className="text-[11px] text-gray-500 leading-relaxed">Klik <span className="font-bold text-gray-300">Rule Baru</span> untuk membuat otomasi pertama.</p>
                    </div>
                  ) : filteredRules.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-white/15 p-4 text-center space-y-1.5">
                      <p className="text-[12px] font-bold text-slate-900 dark:text-white">Tidak ada rule yang cocok</p>
                      <p className="text-[11px] text-gray-500">Tidak ditemukan rule untuk “{ruleQuery.trim()}”.</p>
                      <button type="button" onClick={() => setRuleQuery("")} className="text-[11px] font-bold text-cyan-400 hover:underline">
                        Hapus pencarian
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[62vh] overflow-y-auto pr-0.5">
                      {filteredRules.map((rule) => {
                        const active = rule.id === selectedId;
                        return (
                          <div
                            key={rule.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => setSelectedId(rule.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setSelectedId(rule.id);
                              }
                            }}
                            className={`w-full text-left rounded-xl border p-3 cursor-pointer transition-colors ${
                              active ? "border-cyan-500/50 bg-cyan-500/[0.07]" : "border-white/10 bg-white/[0.02] hover:border-white/20"
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span className={`w-2 h-2 rounded-full shrink-0 ${rule.enabled ? "bg-emerald-500" : "bg-gray-500"}`} />
                              <span className="text-[12px] font-bold text-white truncate flex-1">{rule.name || "Rule tanpa nama"}</span>
                              {testingId === rule.id ? (
                                <RefreshCw className="w-3.5 h-3.5 text-cyan-400 animate-spin shrink-0" />
                              ) : (
                                <Toggle
                                  checked={rule.enabled}
                                  onChange={(v) => patchRule(rule.id, { enabled: v })}
                                  title={rule.enabled ? "Rule aktif" : "Rule nonaktif"}
                                />
                              )}
                            </div>
                            <div className="text-[11px] text-gray-500 truncate mt-1.5 pl-4">{describeTrigger(rule.trigger)}</div>
                            <div className="flex items-center gap-1.5 mt-2 pl-4">
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-white/5 text-gray-400">{rule.actions.length} aksi</span>
                              {!rule.enabled && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-white/5 text-gray-500">Nonaktif</span>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Editor rule */}
                <section className="space-y-4 min-w-0">
                  {!selected ? (
                    <div className="bg-[#161616] border border-white/10 rounded-2xl p-10 text-center space-y-2">
                      <div className="mx-auto w-12 h-12 rounded-full bg-white/5 grid place-items-center text-gray-400">
                        <Zap className="w-5 h-5" />
                      </div>
                      <p className="text-[13px] font-bold text-white">Pilih rule di kiri atau buat rule baru</p>
                      <p className="text-[12px] text-gray-500">Setiap rule terdiri dari satu pemicu dan banyak aksi yang dijalankan berurutan.</p>
                    </div>
                  ) : (
                    <>
                      {/* Header rule */}
                      <div className="bg-[#161616] border border-white/10 rounded-2xl p-4 space-y-4">
                        <div className="flex items-end gap-3 flex-wrap">
                          <div className="flex-1 min-w-[220px]">
                            <label className={labelCls}>Nama Rule</label>
                            <input
                              value={selected.name}
                              onChange={(e) => patchRule(selected.id, { name: e.target.value })}
                              placeholder="mis. Pindah ke Cam 1 / Setup BRB"
                              className={`${inputCls} !h-11 !text-[14px] font-bold`}
                            />
                          </div>
                          <div className="flex items-center gap-2 pb-0.5">
                            <div className="flex items-center gap-2 h-11 px-3 rounded-xl border border-white/10 bg-white/[0.02]">
                              <span className="text-[11px] font-bold text-gray-400">Aktif</span>
                              <Toggle
                                checked={selected.enabled}
                                onChange={(v) => patchRule(selected.id, { enabled: v })}
                                title={selected.enabled ? "Rule aktif" : "Rule nonaktif"}
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => handleTest(selected.id)}
                              disabled={testingId === selected.id || dirty || !host.online}
                              className={secondaryBtnCls}
                              title={
                                dirty
                                  ? "Simpan perubahan dulu sebelum tes"
                                  : !host.online
                                    ? "Dock host belum terhubung"
                                    : "Jalankan rule ini sekarang"
                              }
                            >
                              {testingId === selected.id ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                              Tes
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(selected.id)}
                              className="h-10 w-10 grid place-items-center rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20 transition-colors"
                              title="Hapus rule"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Trigger */}
                        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3.5">
                          <div>
                            <div className="text-[12px] font-black text-white">1 · Pemicu</div>
                            <p className={helperCls}>Kapan rule ini dijalankan?</p>
                          </div>

                          <div className="grid sm:grid-cols-2 gap-2.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (selected.trigger.type === "subtitle") return;
                                patchRule(selected.id, { trigger: { type: "subtitle", keywords: [] } });
                              }}
                              className={`text-left rounded-xl border p-3 transition-colors ${
                                selected.trigger.type === "subtitle"
                                  ? "border-cyan-500/50 bg-cyan-500/[0.06]"
                                  : "border-white/10 bg-white/[0.02] hover:border-white/25"
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <MessageSquare className={`w-4 h-4 ${selected.trigger.type === "subtitle" ? "text-cyan-400" : "text-gray-400"}`} />
                                <span className="text-[12px] font-bold text-slate-900 dark:text-white">Kata Kunci Suara</span>
                                {selected.trigger.type === "subtitle" && <Check className="w-3.5 h-3.5 text-cyan-400 ml-auto" />}
                              </div>
                              <p className="text-[11px] text-gray-500 mt-1 leading-relaxed">Terpicu dari transkrip final widget Subtitle saat live.</p>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (selected.trigger.type === "webhook") return;
                                patchRule(selected.id, { trigger: { type: "webhook" } });
                              }}
                              className={`text-left rounded-xl border p-3 transition-colors ${
                                selected.trigger.type === "webhook"
                                  ? "border-cyan-500/50 bg-cyan-500/[0.06]"
                                  : "border-white/10 bg-white/[0.02] hover:border-white/25"
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <Webhook className={`w-4 h-4 ${selected.trigger.type === "webhook" ? "text-cyan-400" : "text-gray-400"}`} />
                                <span className="text-[12px] font-bold text-slate-900 dark:text-white">Webhook / API</span>
                                {selected.trigger.type === "webhook" && <Check className="w-3.5 h-3.5 text-cyan-400 ml-auto" />}
                              </div>
                              <p className="text-[11px] text-gray-500 mt-1 leading-relaxed">Dipanggil dari sistem lain: script, n8n, lampu, tombol, dll.</p>
                            </button>
                          </div>

                          {selected.trigger.type === "subtitle" ? (
                            <div className="space-y-3">
                              <div className="space-y-2">
                                <label className={labelCls}>Kata kunci / frasa pemicu</label>
                                {keywords.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5">
                                    {keywords.map((kw) => (
                                      <span
                                        key={kw}
                                        className="inline-flex items-center gap-1 pl-2.5 pr-1 h-7 rounded-full bg-cyan-500/10 border border-cyan-500/25 text-[11px] font-bold text-cyan-400"
                                      >
                                        “{kw}”
                                        <button
                                          type="button"
                                          onClick={() => removeKeyword(kw)}
                                          className="w-5 h-5 grid place-items-center rounded-full hover:bg-cyan-500/20 transition-colors"
                                          title={`Hapus "${kw}"`}
                                        >
                                          <X className="w-3 h-3" />
                                        </button>
                                      </span>
                                    ))}
                                  </div>
                                )}
                                <div className="flex gap-2">
                                  <input
                                    value={keywordInput}
                                    onChange={(e) => setKeywordInput(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        addKeywordsFromInput();
                                      }
                                    }}
                                    placeholder="Ketik kata kunci atau frasa, lalu Enter (mis. cam 1)"
                                    className={inputCls}
                                  />
                                  <button
                                    type="button"
                                    onClick={addKeywordsFromInput}
                                    disabled={!keywordInput.trim() || keywords.length >= MAX_KEYWORDS}
                                    className={`${secondaryBtnCls} shrink-0`}
                                  >
                                    <Plus className="w-3.5 h-3.5" /> Tambah
                                  </button>
                                </div>
                                <p className={helperCls}>
                                  Cocok per kata utuh dari transkrip final. “cam 1” tidak terpicu oleh “cam 10”. Huruf besar/kecil & tanda baca diabaikan. Tambah beberapa alias untuk variasi ucapan.
                                </p>
                              </div>
                              <div className="grid sm:grid-cols-[190px_1fr] gap-3 items-start">
                                <div>
                                  <label className={labelCls}>Jeda antar pemicu (detik)</label>
                                  <input
                                    type="number"
                                    min={0}
                                    max={60}
                                    step={0.1}
                                    value={cooldownSeconds}
                                    onChange={(e) => {
                                      const sec = Math.max(0, Math.min(60, Number(e.target.value) || 0));
                                      patchRule(selected.id, { cooldownMs: Math.round(sec * 1000) });
                                    }}
                                    className={inputCls}
                                  />
                                </div>
                                <p className={`${helperCls} sm:pt-6`}>Batas minimum jarak antar pemicu rule yang sama. Isi 0 untuk tanpa jeda.</p>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-2.5">
                              <label className={labelCls}>URL Webhook (GET atau POST)</label>
                              <div className="flex gap-2">
                                <code className="flex-1 min-w-0 h-10 px-3 flex items-center rounded-xl bg-black/25 border border-white/10 text-[11px] text-cyan-400 font-mono-custom truncate">
                                  {webhookUrl}
                                </code>
                                <button type="button" onClick={() => copyText(webhookUrl)} className={`${secondaryBtnCls} shrink-0`}>
                                  <Copy className="w-3.5 h-3.5" /> Copy
                                </button>
                              </div>
                              <p className={helperCls}>
                                Panggil URL ini dari sistem luar. Opsional kirim teks lewat <code className="text-gray-400">?text=...</code> atau body JSON <code className="text-gray-400">{"{"}"text":"..."{"}"}</code> untuk tercatat di log. URL memakai ID rule. <span className="font-bold text-gray-400">Simpan rule dulu</span> agar URL aktif.
                              </p>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="bg-[#161616] border border-white/10 rounded-2xl p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2 flex-wrap">
                          <div>
                            <div className="text-[12px] font-black text-white">2 · Aksi ({selected.actions.length})</div>
                            <p className={`${helperCls} mt-0.5`}>Dijalankan berurutan dari atas ke bawah. Matikan toggle untuk melewati aksi tanpa menghapusnya.</p>
                          </div>
                        </div>

                        {selected.actions.length === 0 ? (
                          <div className="rounded-2xl border border-dashed border-white/15 p-5 text-center">
                            <p className="text-[12px] font-bold text-white">Belum ada aksi</p>
                            <p className="text-[11px] text-gray-500 mt-1">Pilih salah satu jenis aksi di bawah untuk mulai menyusun otomasi.</p>
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {selected.actions.map((action, idx) => (
                              <ActionEditor
                                key={action.id}
                                action={action}
                                depth={0}
                                step={idx + 1}
                                host={host}
                                allSources={allObsSources}
                                onChange={(next) => patchRule(selected.id, { actions: selected.actions.map((a) => (a.id === action.id ? next : a)) })}
                                onRemove={() => patchRule(selected.id, { actions: selected.actions.filter((a) => a.id !== action.id) })}
                                onMove={(dir) => {
                                  const res = swapInList(selected.actions, action.id, dir);
                                  if (res.moved) patchRule(selected.id, { actions: res.list });
                                }}
                                canMoveUp={idx > 0}
                                canMoveDown={idx < selected.actions.length - 1}
                              />
                            ))}
                          </div>
                        )}

                        <div className="pt-3 border-t border-white/5 space-y-2">
                          <span className="text-[11px] font-black uppercase tracking-wider text-gray-400">+ Tambah aksi</span>
                          <div className="grid sm:grid-cols-2 xl:grid-cols-5 gap-2">
                            {ACTION_TYPE_OPTIONS.map((o) => {
                              const m = TYPE_META[o.value];
                              const Icon = m.icon;
                              return (
                                <button
                                  key={o.value}
                                  type="button"
                                  onClick={() => addRootAction(o.value)}
                                  className="flex items-start gap-2.5 p-3 rounded-xl border border-white/10 bg-white/[0.02] text-left hover:border-cyan-500/40 hover:bg-cyan-500/[0.04] transition-colors"
                                >
                                  <span className={`w-7 h-7 rounded-lg grid place-items-center shrink-0 ${m.bg} ${m.color}`}>
                                    <Icon className="w-3.5 h-3.5" />
                                  </span>
                                  <span className="min-w-0">
                                    <span className="block text-[12px] font-bold text-slate-900 dark:text-white">{o.label}</span>
                                    <span className="block text-[10px] text-gray-500 leading-snug">{o.hint}</span>
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                      </div>

                      {/* Logs */}
                      <div className="bg-[#161616] border border-white/10 rounded-2xl p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <button onClick={() => setShowLogs((v) => !v)} className="text-[12px] font-black text-slate-900 dark:text-white flex items-center gap-2">
                            <History className="w-4 h-4 text-cyan-400" /> Log Aktivitas
                            <span className="text-gray-500 font-bold">({logs.length})</span>
                            {showLogs ? <ChevronUp className="w-3.5 h-3.5 text-gray-500" /> : <ChevronDown className="w-3.5 h-3.5 text-gray-500" />}
                          </button>
                          <button
                            onClick={handleClearLogs}
                            disabled={logs.length === 0 || !sockConnected}
                            className="h-8 px-3 btn-secondary border rounded-lg text-[10px] font-black uppercase disabled:opacity-40"
                          >
                            Bersihkan
                          </button>
                        </div>
                        {showLogs &&
                          (logs.length === 0 ? (
                            <div className="text-[12px] text-gray-500 rounded-xl border border-dashed border-white/15 p-4 text-center">
                              Belum ada aktivitas. Ucapkan kata kunci di subtitle, panggil webhook, atau klik <span className="font-bold text-gray-300">Tes</span> pada rule.
                            </div>
                          ) : (
                            <div className="space-y-2.5 max-h-[480px] overflow-y-auto pr-1">
                              {logs.map((log) => (
                                <LogCard key={log.id} log={log} />
                              ))}
                            </div>
                          ))}
                      </div>
                    </>
                  )}
                </section>
              </div>

              <p className="text-[11px] text-gray-500 text-center pb-2">
                Automation engine berjalan di backend (rule + pemicu) dan aksi dieksekusi oleh Dock host di PC streaming. Jangan tutup Dock saat live.
              </p>
            </>
          )}
        </main>
      </div>

      <ConfirmModal
        open={!!confirmDeleteId}
        onClose={() => setConfirmDeleteId(null)}
        onConfirm={() => {
          if (confirmDeleteId) handleDeleteRule(confirmDeleteId);
          gooeyToast.info("Rule dihapus dari daftar. Klik Simpan Perubahan untuk menerapkan.");
        }}
        title="Hapus rule automation?"
        description="Rule akan dihapus dari daftar. Klik Simpan Perubahan untuk menyimpan perubahan ke server."
        confirmLabel="Hapus"
        variant="danger"
      />
      <ConfirmModal
        open={confirmReloadOpen}
        onClose={() => setConfirmReloadOpen(false)}
        onConfirm={() => {
          saveDirtyRef.current = true;
          reloadState();
        }}
        title="Muat ulang dari server?"
        description="Perubahan yang belum disimpan akan hilang."
        confirmLabel="Muat Ulang"
        variant="danger"
      />
    </div>
  );
}

export default function AutomationPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0a0a0a] grid place-items-center text-gray-500 text-[12px]">Memuat halaman...</div>
      }
    >
      <AutomationInner />
    </Suspense>
  );
}
