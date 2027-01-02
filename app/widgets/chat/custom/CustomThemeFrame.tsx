'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildCustomChatSrcDoc } from './runtime';
import type { CustomChatRuntimeData, CustomChatTheme } from './types';

// Runtime iframe untuk tema custom. Parent hanya mengirim data chat satu arah;
// child tidak bisa mengakses DOM, cookie, localStorage, atau URL parent.
export function CustomThemeFrame({ theme, data }: { theme: CustomChatTheme; data: CustomChatRuntimeData }) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const serialized = useMemo(() => JSON.stringify(data), [data]);
  const srcDoc = useMemo(() => buildCustomChatSrcDoc(theme), [theme.html, theme.css, theme.js]);
  const [height, setHeight] = useState(0);

  const postData = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage({ type: 'keluno-chat-data', data: dataRef.current }, '*');
    } catch {
      // jika iframe belum siap, child akan mengirim 'keluno-chat-ready'
    }
  }, []);

  useEffect(() => {
    setHeight(0);
  }, [srcDoc]);

  useEffect(() => {
    postData();
  }, [serialized, postData]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const win = iframeRef.current?.contentWindow;
      if (!win || ev.source !== win) return;
      const msg = ev.data as { type?: string; height?: unknown } | null;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'keluno-chat-ready') {
        postData();
      } else if (msg.type === 'keluno-chat-height') {
        const h = Number(msg.height);
        if (Number.isFinite(h)) setHeight(Math.max(0, Math.min(6000, Math.round(h))));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [postData]);

  return (
    <iframe
      ref={iframeRef}
      title="Custom chat theme"
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      srcDoc={srcDoc}
      onLoad={postData}
      style={{ width: '100%', height: `${height}px`, display: 'block', border: 0, background: 'transparent', overflow: 'hidden' }}
    />
  );
}
