// Tipe + helper bersama untuk halaman /automation dan Automation Host di /dock.
// Bentuk data harus sama dengan BACKEND/src/automation.ts.

export type ObsPreset =
  | 'scene'
  | 'previewScene'
  | 'toggleMute'
  | 'startStream'
  | 'stopStream'
  | 'startRecord'
  | 'stopRecord'
  | 'showSource'
  | 'hideSource'
  | 'toggleSource'
  | 'showFilter'
  | 'hideFilter'
  | 'toggleFilter';

export type AutomationActionType = 'multi' | 'delay' | 'obs' | 'streamerbot' | 'http';

export type AutomationAction = {
  id: string;
  type: AutomationActionType;
  enabled?: boolean;
  label?: string;
  continueOnError?: boolean;
  // multi
  children?: AutomationAction[];
  // delay
  ms?: number;
  // obs
  obsPreset?: ObsPreset;
  sceneName?: string;
  inputName?: string;
  sourceName?: string;
  filterName?: string;
  // streamerbot
  sbActionId?: string;
  sbActionName?: string;
  // http
  method?: string;
  url?: string;
  headers?: string;
  body?: string;
  timeoutMs?: number;
};

export type AutomationTrigger =
  | { type: 'subtitle'; keywords: string[] }
  | { type: 'webhook' };

export type AutomationRule = {
  id: string;
  name: string;
  enabled: boolean;
  trigger: AutomationTrigger;
  cooldownMs?: number;
  actions: AutomationAction[];
};

export type AutomationStep = {
  nodeId: string;
  type: string;
  label: string;
  ok: boolean;
  skipped?: boolean;
  message?: string;
  ms?: number;
  children?: AutomationStep[];
};

export type AutomationLog = {
  id: string;
  at: number;
  room: string;
  ruleId: string;
  ruleName: string;
  trigger: string;
  text?: string;
  ok: boolean;
  durationMs: number;
  steps: AutomationStep[];
  error?: string;
};

export type ObsSourceRef = { scene: string; name: string };
export type ObsFilterRef = { source: string; name: string };

export type AutomationHostState = {
  privateKey?: string;
  online: boolean;
  obsConnected: boolean;
  sbConnected: boolean;
  scenes: string[];
  sources: ObsSourceRef[];
  filters: ObsFilterRef[];
  audioInputs: string[];
  sbActions: { id: string; name: string }[];
  updatedAt: number;
};

export type ObsPresetOption = { value: ObsPreset; label: string };

export const OBS_PRESET_GROUPS: { label: string; options: ObsPresetOption[] }[] = [
  {
    label: 'Scene',
    options: [
      { value: 'scene', label: 'Pindah Scene (Program)' },
      { value: 'previewScene', label: 'Pindah Scene Preview (Studio Mode)' },
    ],
  },
  {
    label: 'Source (tampil / sembunyi)',
    options: [
      { value: 'showSource', label: 'Tampilkan Source' },
      { value: 'hideSource', label: 'Sembunyikan Source' },
      { value: 'toggleSource', label: 'Toggle Source (tampil ↔ sembunyi)' },
    ],
  },
  {
    label: 'Filter (aktif / nonaktif)',
    options: [
      { value: 'showFilter', label: 'Aktifkan Filter' },
      { value: 'hideFilter', label: 'Nonaktifkan Filter' },
      { value: 'toggleFilter', label: 'Toggle Filter (aktif ↔ nonaktif)' },
    ],
  },
  {
    label: 'Audio',
    options: [{ value: 'toggleMute', label: 'Toggle Mute Input Audio' }],
  },
  {
    label: 'Streaming & Recording',
    options: [
      { value: 'startStream', label: 'Mulai Streaming' },
      { value: 'stopStream', label: 'Stop Streaming' },
      { value: 'startRecord', label: 'Mulai Recording' },
      { value: 'stopRecord', label: 'Stop Recording' },
    ],
  },
];

export const OBS_PRESET_OPTIONS: ObsPresetOption[] = OBS_PRESET_GROUPS.flatMap((g) => g.options);

export const ACTION_TYPE_OPTIONS: { value: AutomationActionType; label: string; hint: string }[] = [
  { value: 'obs', label: 'OBS', hint: 'Scene, source, filter, audio, stream' },
  { value: 'streamerbot', label: 'Streamer.bot', hint: 'Jalankan action Streamer.bot' },
  { value: 'http', label: 'HTTP Request', hint: 'Panggil URL / webhook / API' },
  { value: 'delay', label: 'Delay', hint: 'Jeda sebelum aksi berikutnya' },
  { value: 'multi', label: 'Multi Action', hint: 'Grup banyak sub-aksi' },
];

export const HTTP_METHOD_OPTIONS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

export function makeAutomationId(prefix = 'act'): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyAction(type: AutomationActionType, depth = 0): AutomationAction {
  const id = makeAutomationId();
  switch (type) {
    case 'obs':
      return { id, type, enabled: true, obsPreset: 'scene', sceneName: '' };
    case 'streamerbot':
      return { id, type, enabled: true, sbActionId: '', sbActionName: '' };
    case 'http':
      return { id, type, enabled: true, method: 'GET', url: '', headers: '', body: '', timeoutMs: 10000 };
    case 'delay':
      return { id, type, enabled: true, ms: 500 };
    case 'multi':
      return {
        id,
        type,
        enabled: true,
        label: depth === 0 ? 'Multi Action' : 'Multi Action',
        children: [],
      };
    default:
      return { id, type: 'http', enabled: true, method: 'GET', url: '' };
  }
}

/** Apakah preset OBS butuh scene + source (source item di dalam scene)? */
export function isObsSourcePreset(preset?: string): boolean {
  return preset === 'showSource' || preset === 'hideSource' || preset === 'toggleSource';
}

/** Apakah preset OBS butuh source + filter? */
export function isObsFilterPreset(preset?: string): boolean {
  return preset === 'showFilter' || preset === 'hideFilter' || preset === 'toggleFilter';
}

export const ACTION_TYPE_LABEL: Record<string, string> = {
  obs: 'OBS',
  streamerbot: 'Streamer.bot Action',
  http: 'HTTP Request',
  delay: 'Delay',
  multi: 'Multi Action',
};

export function describeAction(action: AutomationAction): string {
  switch (action.type) {
    case 'obs': {
      const preset = OBS_PRESET_OPTIONS.find((p) => p.value === action.obsPreset)?.label || 'OBS';
      if (action.obsPreset === 'scene' || action.obsPreset === 'previewScene') {
        return `${preset} → ${action.sceneName || '(scene belum dipilih)'}`;
      }
      if (isObsSourcePreset(action.obsPreset)) {
        return `${preset} → ${action.sceneName || '(scene)'} / ${action.sourceName || '(source belum dipilih)'}`;
      }
      if (isObsFilterPreset(action.obsPreset)) {
        return `${preset} → ${action.sourceName || '(source)'} / ${action.filterName || '(filter belum dipilih)'}`;
      }
      if (action.obsPreset === 'toggleMute') {
        return `${preset} → ${action.inputName || '(input belum diisi)'}`;
      }
      return preset;
    }
    case 'streamerbot':
      return `Streamer.bot: ${action.sbActionName || action.sbActionId || '(action belum dipilih)'}`;
    case 'http':
      return `HTTP ${action.method || 'GET'} ${action.url || '(URL belum diisi)'}`;
    case 'delay':
      return `Delay ${Math.max(0, Number(action.ms) || 0)} ms`;
    case 'multi':
      return `${action.label || 'Multi Action'} (${action.children?.length || 0} sub-aksi)`;
    default:
      return action.type;
  }
}

/** Judul singkat aksi (tanpa prefix tipe) untuk header kartu aksi. */
export function actionHeadline(action: AutomationAction): string {
  if (action.type === 'obs') {
    const preset = OBS_PRESET_OPTIONS.find((p) => p.value === action.obsPreset)?.label;
    return preset || 'Aksi OBS';
  }
  if (action.type === 'streamerbot') return action.sbActionName || action.sbActionId || 'Pilih action Streamer.bot';
  if (action.type === 'http') return `${action.method || 'GET'} ${action.url || 'URL belum diisi'}`;
  if (action.type === 'delay') return `Jeda ${Math.max(0, Number(action.ms) || 0)} ms`;
  if (action.type === 'multi') return action.label || 'Multi Action';
  return action.type;
}

export function describeTrigger(trigger: AutomationTrigger): string {
  if (trigger.type === 'webhook') return 'Webhook / API';
  const kws = (trigger.keywords || []).filter(Boolean);
  if (kws.length === 0) return 'Subtitle (kata kunci belum diisi)';
  return `Subtitle: ${kws.map((k) => `"${k}"`).join(' / ')}`;
}
