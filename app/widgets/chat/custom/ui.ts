import type { CustomChatTheme } from './types';

export type StatusTone = 'primary' | 'muted';

export const STATUS_CHIP_CLASS: Record<StatusTone, string> = {
  primary: 'bg-primary/10 text-primary dark:text-[var(--primary-muted)] border-primary/25',
  muted: 'bg-white/5 text-gray-400 border-white/10',
};

export const PRIMARY_TEXT = 'text-primary dark:text-[var(--primary-muted)]';

/** Avatar tema memakai warna primary yang sama untuk semua tema. */
export function themeAvatarClass(_id: string): string {
  return 'bg-primary text-[var(--primary-foreground)]';
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Format angka gaya Indonesia, mis. 12.345. */
export function formatCount(value: number): string {
  return Math.max(0, Math.round(value)).toLocaleString('id-ID');
}

export function themeInitial(name: string): string {
  const parts = String(name || 'Custom').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'C';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
}

export function downloadThemesJson(themes: CustomChatTheme[]): void {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    themes,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `keluno-chat-themes-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
