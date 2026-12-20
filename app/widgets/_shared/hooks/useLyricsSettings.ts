'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { getSocketUrl } from '../utils/socket';

export const LYRICS_OFFSET_MIN_SEC = -15;
export const LYRICS_OFFSET_MAX_SEC = 15;

function clampOffset(value: number): number {
  return Math.max(
    LYRICS_OFFSET_MIN_SEC,
    Math.min(LYRICS_OFFSET_MAX_SEC, Math.round((Number(value) || 0) * 10) / 10),
  );
}

/**
 * Pengaturan lirik live (offset detik) yang disinkronkan lewat backend.
 * - Dock (Music Control) memanggil `setOffset` untuk mengubah offset.
 * - Widget Lyrics (OBS) membaca `offset` dan langsung menerapkannya realtime.
 *
 * `offset` bernilai `null` selama belum ada pengaturan tersimpan, supaya widget
 * tetap memakai parameter URL `lyricsOffset` sebagai default.
 */
export function useLyricsSettings({ roomKey = '' }: { roomKey?: string } = {}) {
  const room = roomKey || 'global';
  const [offset, setOffsetState] = useState<number | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const roomKeyRef = useRef(roomKey);
  roomKeyRef.current = roomKey;

  useEffect(() => {
    setOffsetState(null);
    const socket = io(getSocketUrl(), { transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    const onConnect = () => {
      socket.emit('join-room', room);
      socket.emit('lyrics-settings-get', { room, privateKey: room });
    };
    const onSettings = (data: any) => {
      if (!data) return;
      const incomingRoom = String(data.room || 'global');
      // Widget dengan key sendiri hanya menerima pengaturan room-nya; overlay
      // tanpa key (global) menerima dari room mana pun (perubahan terakhir menang).
      if (roomKeyRef.current && incomingRoom !== room && incomingRoom !== 'global') return;
      const val = Number(data.offset);
      if (!Number.isFinite(val)) return;
      setOffsetState(clampOffset(val));
    };

    socket.on('connect', onConnect);
    socket.on('lyrics-settings', onSettings);
    if (socket.connected) onConnect();

    return () => {
      socket.off('connect', onConnect);
      socket.off('lyrics-settings', onSettings);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [room]);

  const setOffset = useCallback(
    (next: number) => {
      const value = clampOffset(next);
      setOffsetState(value);
      socketRef.current?.emit('lyrics-settings-set', { room, privateKey: room, offset: value });
    },
    [room],
  );

  return {
    /** null = belum ada pengaturan live (pakai default/URL). */
    offset,
    /** Nilai siap pakai untuk perhitungan (0 bila belum ada pengaturan). */
    offsetSec: offset ?? 0,
    setOffset,
  };
}
