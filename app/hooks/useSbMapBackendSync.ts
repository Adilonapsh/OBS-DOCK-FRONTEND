'use client';

import { useEffect, useRef } from 'react';
import { io, type Socket } from 'socket.io-client';
import { getSocketUrl } from '../widgets/_shared/utils/socket';
import { readActivePrivateKey } from './privateKey';

export type SbMapKind = 'tiktok' | 'widget' | 'donation';

type RemoteMapListener = (map: unknown, updatedAt: number) => void;

// Satu socket dipakai bersama ketiga hook mapping (TikTok / Widget / Donasi).
const remoteListeners: Record<SbMapKind, Set<RemoteMapListener>> = {
  tiktok: new Set(),
  widget: new Set(),
  donation: new Set(),
};
let sharedSocket: Socket | null = null;
let sharedRoom = '';

function activeRoom(): string {
  return readActivePrivateKey() || '';
}

function ensureSharedSocket(room: string): Socket {
  if (sharedSocket && sharedRoom === room) return sharedSocket;
  if (sharedSocket) {
    try { sharedSocket.disconnect(); } catch {}
    sharedSocket = null;
  }
  sharedRoom = room;
  const socket = io(getSocketUrl(), { transports: ['websocket', 'polling'], reconnection: true });
  sharedSocket = socket;

  const requestMaps = () => {
    socket.emit('join-room', room);
    socket.emit('sb-map-get', { privateKey: room });
  };

  socket.on('connect', requestMaps);
  socket.on('sb-map-sync', (data: any) => {
    if (!data) return;
    if (String(data.room || '') !== room) return;
    const kind = String(data.kind || '') as SbMapKind;
    const set = remoteListeners[kind];
    if (!set || !data.map) return;
    const updatedAt = Number(data.updatedAt) || 0;
    for (const fn of set) {
      try { fn(data.map, updatedAt); } catch {}
    }
  });
  if (socket.connected) requestMaps();
  return socket;
}

/** Kirim mapping terbaru ke backend agar langsung diteruskan ke Dock (eksekutor). */
export function pushSbMapToBackend(kind: SbMapKind, map: unknown): void {
  try {
    const room = activeRoom();
    if (!room) return;
    const socket = ensureSharedSocket(room);
    const payload = { privateKey: room, kind, map };
    if (socket.connected) socket.emit('sb-map-set', payload);
    else socket.once('connect', () => socket.emit('sb-map-set', payload));
  } catch {}
}

/**
 * Terima mapping terbaru dari backend (disimpan per room).
 * Dipakai dock (eksekutor) + halaman /integrations (manager) supaya perubahan
 * mapping langsung aktif tanpa refresh, termasuk bila keduanya beda profil browser.
 */
export function useSbMapBackendSync(kind: SbMapKind, onRemote: RemoteMapListener): void {
  const cbRef = useRef(onRemote);
  cbRef.current = onRemote;

  useEffect(() => {
    const room = activeRoom();
    if (!room) return;
    const socket = ensureSharedSocket(room);
    const listener: RemoteMapListener = (map, updatedAt) => cbRef.current(map, updatedAt);
    remoteListeners[kind].add(listener);
    // Minta salinan tersimpan dari backend setiap kali hook terpasang.
    if (socket.connected) socket.emit('sb-map-get', { privateKey: room });
    else socket.once('connect', () => socket.emit('sb-map-get', { privateKey: room }));
    return () => {
      remoteListeners[kind].delete(listener);
    };
  }, [kind]);
}
