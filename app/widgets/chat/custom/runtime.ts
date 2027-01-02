// Pembangun srcdoc untuk iframe tema Chat Overlay custom.
// Keamanan utama ada di atribut sandbox iframe (hanya allow-scripts, tanpa
// allow-same-origin) ditambah CSP ketat di dalam dokumen srcdoc.

import { KEYFRAMES_CSS } from '../../_shared/constants/animations';
import type { CustomChatTheme } from './types';

export const CUSTOM_IFRAME_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com data:',
  'img-src https: data:',
  'media-src https: data:',
  "connect-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "worker-src 'none'",
].join('; ');

const BASE_CSS = `
html, body { margin: 0; padding: 0; width: 100%; background: transparent !important; overflow: hidden; }
*, *::before, *::after { box-sizing: border-box; }
`;

const BRIDGE_JS = `(function () {
  var loadedFont = '';
  var raf = 0;

  function post(type, payload) {
    try {
      var msg = payload || {};
      msg.type = type;
      window.parent.postMessage(msg, '*');
    } catch (e) {}
  }

  function loadFont(font) {
    var name = String(font || '').trim();
    if (!name || name === loadedFont) return;
    loadedFont = name;
    try {
      var id = 'keluno-custom-font';
      var link = document.getElementById(id);
      if (!link) {
        link = document.createElement('link');
        link.id = id;
        link.rel = 'stylesheet';
        document.head.appendChild(link);
      }
      var family = encodeURIComponent(name).replace(/%20/g, '+');
      link.onload = scheduleHeight;
      link.href = 'https://fonts.googleapis.com/css2?family=' + family + ':wght@400;700;900&display=swap';
    } catch (e) {}
  }

  function measure() {
    var root = document.getElementById('chat-root');
    var h = 0;
    if (root) h = Math.max(h, root.getBoundingClientRect().height);
    if (document.body) h = Math.max(h, document.body.scrollHeight);
    if (document.documentElement) h = Math.max(h, document.documentElement.scrollHeight);
    h = Math.max(0, Math.min(6000, Math.ceil(h)));
    post('keluno-chat-height', { height: h });
  }

  function scheduleHeight() {
    if (raf) return;
    if (typeof requestAnimationFrame === 'function') {
      raf = requestAnimationFrame(function () { raf = 0; measure(); });
    } else {
      setTimeout(measure, 16);
    }
  }

  window.addEventListener('message', function (ev) {
    if (ev.source !== window.parent) return;
    var msg = ev.data;
    if (!msg || msg.type !== 'keluno-chat-data') return;
    var data = msg.data || {};
    if (data.settings) loadFont(data.settings.font);
    try {
      if (typeof window.renderChat === 'function') window.renderChat(data);
    } catch (err) {
      try { console.error('[custom-chat]', err); } catch (e) {}
    }
    scheduleHeight();
  });

  window.addEventListener('resize', scheduleHeight);
  window.addEventListener('load', scheduleHeight);
  if (typeof ResizeObserver !== 'undefined') {
    try {
      new ResizeObserver(scheduleHeight).observe(document.body);
    } catch (e) {}
  }

  post('keluno-chat-ready');
  scheduleHeight();
})();`;

function escapeScript(code: string): string {
  return code.replace(/<\/script/gi, '<\\/script');
}

function escapeStyle(code: string): string {
  return code.replace(/<\/style/gi, '<\\/style');
}

export function buildCustomChatSrcDoc(theme: Pick<CustomChatTheme, 'html' | 'css' | 'js'>): string {
  const css = escapeStyle(theme.css || '');
  const html = theme.html || '';
  const js = escapeScript(theme.js || '');
  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="${CUSTOM_IFRAME_CSP}">
<style>${BASE_CSS}${KEYFRAMES_CSS}
${css}</style>
</head>
<body>
${html}
<script>${js}</script>
<script>${BRIDGE_JS}</script>
</body>
</html>`;
}
