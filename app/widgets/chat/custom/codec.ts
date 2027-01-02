// Codec payload tema custom untuk query `ct` di URL widget.
// Format: `gz:` + base64url(gzip(JSON)) atau fallback URI-encoded JSON.
// Server tidak pernah mengeksekusi kode; payload hanya didekode di browser.

import { normalizeCustomTheme } from './validation';
import type { CustomChatTheme } from './types';

const PREFIX = 'gz:';

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value: string): Uint8Array {
  const b64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
  const bin = atob(b64 + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function encodeCustomTheme(theme: Pick<CustomChatTheme, 'id' | 'name' | 'html' | 'css' | 'js'>): Promise<string> {
  const json = JSON.stringify({
    v: 1,
    id: theme.id,
    name: theme.name,
    html: theme.html,
    css: theme.css,
    js: theme.js,
  });
  if (typeof CompressionStream === 'undefined') return encodeURIComponent(json);
  try {
    const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
    const buf = await new Response(stream).arrayBuffer();
    return PREFIX + toBase64Url(new Uint8Array(buf));
  } catch {
    return encodeURIComponent(json);
  }
}

export async function decodeCustomTheme(raw: string): Promise<CustomChatTheme> {
  const value = String(raw || '').trim();
  if (!value) throw new Error('Payload tema custom kosong');
  let jsonText = '';
  if (value.startsWith(PREFIX)) {
    if (typeof DecompressionStream === 'undefined') throw new Error('DecompressionStream tidak didukung');
    const bytes = fromBase64Url(value.slice(PREFIX.length));
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
    jsonText = await new Response(stream).text();
  } else {
    jsonText = value;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    try {
      parsed = JSON.parse(decodeURIComponent(jsonText));
    } catch {
      throw new Error('Payload tema custom tidak valid');
    }
  }
  const theme = normalizeCustomTheme(parsed, { allowEmptyCode: true });
  if (!theme) throw new Error('Format atau ukuran tema custom tidak valid');
  return theme;
}
