import type { CustomChatTheme } from './types';

// Template default tema Chat Overlay custom.
// Sengaja sederhana, aman (textContent, URL https saja), dan gampang diubah AI.

export const CUSTOM_TEMPLATE_HTML = `<div id="chat-root" class="chat-root" role="log" aria-live="polite"></div>`;

export const CUSTOM_TEMPLATE_CSS = `:root {
  --accent: #8b5cf6;
  --text-color: #ffffff;
  --bubble-bg: rgba(18, 18, 18, 0.88);
  --line-spacing: 1.4;
}

html, body {
  margin: 0;
  padding: 0;
  background: transparent;
}

body {
  font-family: 'Outfit', sans-serif;
  color: var(--text-color);
}

.chat-root {
  width: 100%;
  max-width: 420px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.chat-root.align-center { align-items: center; }
.chat-root.align-right { align-items: flex-end; }
.chat-root.align-center .chat-head { justify-content: center; }
.chat-root.align-right .chat-head { justify-content: flex-end; }
.chat-root.align-center .chat-item { text-align: center; }
.chat-root.align-right .chat-item { text-align: right; }

.chat-root.horizontal {
  max-width: none;
  flex-direction: row;
  flex-wrap: nowrap;
  align-items: flex-end;
  justify-content: flex-end;
  overflow: hidden;
}
.chat-root.horizontal .chat-item {
  width: auto;
  max-width: 360px;
  flex-shrink: 0;
  border-radius: 999px;
  padding: 8px 12px;
  align-items: center;
}

.chat-item {
  width: 100%;
  display: flex;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 16px;
  background: var(--bubble-bg);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-left: 3px solid var(--accent);
  box-shadow: 0 8px 26px rgba(0, 0, 0, 0.28);
  backdrop-filter: blur(14px);
  will-change: transform, opacity;
}

.chat-item.mention {
  box-shadow: 0 0 0 1px var(--accent), 0 8px 26px rgba(0, 0, 0, 0.28);
}

.chat-avatar {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  overflow: hidden;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  font-size: 11px;
  font-weight: 800;
  color: #ffffff;
  background: rgba(255, 255, 255, 0.12);
}
.chat-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.chat-content {
  min-width: 0;
  flex: 1;
}

.chat-head {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  margin-bottom: 2px;
}

.chat-platform {
  font-size: 8px;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 2px 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.75);
}

.chat-badge {
  font-size: 8px;
  line-height: 1.4;
  font-weight: 800;
  text-transform: uppercase;
  padding: 1px 5px;
  border-radius: 5px;
  color: #ffffff;
  background: rgba(255, 255, 255, 0.14);
}
.chat-badge.role-broadcaster,
.chat-badge.role-owner { background: #ef4444; }
.chat-badge.role-mod { background: #16a34a; }
.chat-badge.role-vip { background: #ec4899; }
.chat-badge.role-sub,
.chat-badge.role-member { background: #8b5cf6; }
.chat-badge.role-verified { background: #0ea5e9; }

.chat-name {
  font-size: 11px;
  font-weight: 800;
  color: var(--text-color);
}

.chat-time {
  font-size: 9px;
  opacity: 0.45;
  font-family: monospace;
  margin-left: auto;
}

.chat-message {
  font-size: 13px;
  line-height: var(--line-spacing);
  color: var(--text-color);
  overflow-wrap: anywhere;
  word-break: break-word;
}

.chat-emote {
  width: 20px;
  height: 20px;
  object-fit: contain;
  vertical-align: -4px;
  margin: 0 1px;
  display: inline-block;
}

.chat-root.inline .chat-item {
  width: auto;
  max-width: 100%;
  border-radius: 999px;
  padding: 8px 12px;
  align-items: center;
}
.chat-root.inline .chat-content {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.chat-root.inline .chat-head { margin-bottom: 0; }
`;

export const CUSTOM_TEMPLATE_JS = `(function () {
  var root = document.getElementById('chat-root');
  if (!root) return;
  var nodes = Object.create(null);

  function safeUrl(value) {
    var s = String(value || '').trim();
    return /^https:\\/\\//i.test(s) ? s : '';
  }

  function safeColor(value) {
    var s = String(value || '').trim();
    if (/^#[0-9a-f]{3,8}$/i.test(s)) return s;
    if (/^rgba?\\(\\s*[\\d.,%\\s]+\\)$/i.test(s)) return s;
    return '';
  }

  function rgba(input, alpha) {
    var s = String(input || '').trim();
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
    if (!m) return s;
    var h = m[1];
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    var r = parseInt(h.slice(0, 2), 16);
    var g = parseInt(h.slice(2, 4), 16);
    var b = parseInt(h.slice(4, 6), 16);
    var a = Number(alpha);
    if (!isFinite(a)) a = 1;
    a = Math.max(0, Math.min(1, a));
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }

  function el(tag, cls) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    return node;
  }

  function initials(name) {
    var parts = String(name || '?').trim().split(/\\s+/).filter(Boolean);
    var text = parts.length > 1
      ? parts[0].charAt(0) + parts[1].charAt(0)
      : (parts[0] || '?').slice(0, 2);
    return text.toUpperCase();
  }

  function roleLabel(role) {
    if (role === 'broadcaster') return 'Broadcaster';
    if (role === 'mod') return 'Mod';
    if (role === 'vip') return 'VIP';
    if (role === 'sub') return 'Sub';
    if (role === 'owner') return 'Owner';
    if (role === 'member') return 'Member';
    if (role === 'verified') return 'OK';
    return '';
  }

  function platformLabel(platform) {
    var p = String(platform || 'tiktok').toLowerCase();
    if (p.indexOf('youtube') >= 0 || p === 'yt') return 'YouTube';
    if (p.indexOf('twitch') >= 0) return 'Twitch';
    if (p.indexOf('kick') >= 0) return 'Kick';
    if (p.indexOf('tiktok') >= 0 || p === 'tt') return 'TikTok';
    return p.slice(0, 12);
  }

  function appendEmoteText(container, chat, s, data) {
    var lookup = Object.create(null);
    var emotes = Array.isArray(chat.emotes) ? chat.emotes : [];
    emotes.forEach(function (e) {
      if (e && e.name && !lookup[e.name]) {
        var url = safeUrl(e.imageUrl);
        if (url) lookup[e.name] = url;
      }
    });
    if (s.bttv && data.bttvMap) {
      Object.keys(data.bttvMap).forEach(function (code) {
        if (!lookup[code]) {
          var url = safeUrl(data.bttvMap[code]);
          if (url) lookup[code] = url;
        }
      });
    }
    var text = String(chat.comment == null ? '' : chat.comment);
    if (Object.keys(lookup).length === 0) {
      container.appendChild(document.createTextNode(text));
      return;
    }
    text.split(/(\\s+)/).forEach(function (part) {
      if (!part) return;
      if (/^\\s+$/.test(part)) {
        container.appendChild(document.createTextNode(part));
        return;
      }
      var url = lookup[part];
      if (url) {
        var img = document.createElement('img');
        img.className = 'chat-emote';
        img.src = url;
        img.alt = part;
        img.title = part;
        img.loading = 'lazy';
        container.appendChild(img);
      } else {
        container.appendChild(document.createTextNode(part));
      }
    });
  }

  function makeAvatar(chat) {
    var wrap = el('div', 'chat-avatar');
    var name = String(chat.nickname || 'User');
    var url = safeUrl(chat.avatar);
    if (url) {
      var img = document.createElement('img');
      img.alt = name;
      img.loading = 'lazy';
      img.onerror = function () {
        img.style.display = 'none';
        wrap.textContent = initials(name);
      };
      img.src = url;
      wrap.appendChild(img);
    } else {
      wrap.textContent = initials(name);
    }
    return wrap;
  }

  function isGrouped(chat, prev, s) {
    if (!s.groupConsecutiveMessages || !prev) return false;
    return String(prev.nickname || '').toLowerCase() === String(chat.nickname || '').toLowerCase()
      && String(prev.platform || '') === String(chat.platform || '');
  }

  function buildItem(chat, prev, data) {
    var s = data.settings || {};
    var item = el('div', 'chat-item');
    if (s.highlightMentions && /@[\\w._-]+/.test(String(chat.comment || ''))) item.classList.add('mention');
    var grouped = isGrouped(chat, prev, s);
    if (s.showAvatar !== false) item.appendChild(makeAvatar(chat));

    var content = el('div', 'chat-content');
    var showName = s.showUsername !== false && !grouped;
    if (showName) {
      var head = el('div', 'chat-head');
      if (s.showPlatform) {
        var pf = el('span', 'chat-platform');
        pf.textContent = platformLabel(chat.platform);
        head.appendChild(pf);
      }
      if (s.showBadges && Array.isArray(chat.badges)) {
        chat.badges.forEach(function (b) {
          var role = String(b || '').toLowerCase();
          var label = roleLabel(role);
          if (!label) return;
          var pill = el('span', 'chat-badge role-' + role.replace(/[^a-z0-9_-]/g, ''));
          pill.textContent = label;
          head.appendChild(pill);
        });
      }
      var name = el('span', 'chat-name');
      name.textContent = String(chat.nickname || 'User');
      var nc = safeColor(chat.color);
      if (nc) name.style.color = nc;
      head.appendChild(name);
      if (s.showTimestamp && chat.timeText) {
        var tm = el('span', 'chat-time');
        tm.textContent = String(chat.timeText);
        head.appendChild(tm);
      }
      content.appendChild(head);
    }

    if (s.showMessage !== false) {
      var msg = el('div', 'chat-message');
      var ls = Number(s.lineSpacing);
      if (isFinite(ls) && ls > 0) msg.style.lineHeight = String(ls);
      appendEmoteText(msg, chat, s, data);
      content.appendChild(msg);
    }

    item.appendChild(content);
    return item;
  }

  function applyThemeVars(s) {
    var font = String(s.font || 'Outfit').replace(/["'\\\\]/g, '');
    var size = Number(s.fontSize);
    if (!isFinite(size) || size <= 0) size = 14;
    var spacing = Number(s.lineSpacing);
    if (!isFinite(spacing) || spacing <= 0) spacing = 1.4;
    var accent = safeColor(s.accent) || '#8b5cf6';
    var textColor = safeColor(s.textColor) || '#ffffff';
    var bg = s.bg && s.bg !== 'transparent' ? String(s.bg) : '#121212';
    var bgOpacity = Number(s.bgOpacity);
    if (!isFinite(bgOpacity)) bgOpacity = 100;
    var bubble = rgba(bg, bgOpacity / 100);
    if (s.useChatBubbles) {
      var bubbleOpacity = Number(s.bubbleOpacity);
      if (!isFinite(bubbleOpacity)) bubbleOpacity = 0.9;
      bubble = rgba(s.bubbleColor || '#1d1d1d', bubbleOpacity);
    }
    document.body.style.fontFamily = "'" + font + "', sans-serif";
    document.body.style.fontSize = size + 'px';
    var rs = document.documentElement.style;
    rs.setProperty('--accent', accent);
    rs.setProperty('--text-color', textColor);
    rs.setProperty('--bubble-bg', bubble);
    rs.setProperty('--line-spacing', String(spacing));
  }

  function setAnimation(node, exiting, s) {
    var animName = (exiting ? s.hideAnim : s.anim) || (exiting ? 'fadeOut' : 'fadeIn');
    var mode = (exiting ? 'out' : 'in') + '|' + animName;
    if (node.dataset.anim === mode) return;
    node.dataset.anim = mode;
    var elegant = ['elegantIn', 'softPopIn', 'blurIn', 'luxeIn', 'elegantOut', 'softPopOut', 'blurOut', 'luxeOut'];
    var dur = elegant.indexOf(animName) >= 0 ? '0.62s' : '0.45s';
    node.style.animation = animName + ' ' + dur + ' cubic-bezier(0.16, 1, 0.3, 1) both';
  }

  window.renderChat = function (data) {
    data = data || {};
    var s = data.settings || {};
    var chats = Array.isArray(data.chats) ? data.chats : [];
    root.className = 'chat-root'
      + (s.align === 'center' ? ' align-center' : s.align === 'right' ? ' align-right' : '')
      + (s.inline ? ' inline' : '')
      + (s.horizontal ? ' horizontal' : '');
    applyThemeVars(s);

    var next = Object.create(null);
    var bttvLen = s.bttv && data.bttvMap ? Object.keys(data.bttvMap).length : 0;
    chats.forEach(function (chat, index) {
      if (!chat || chat.id === undefined || chat.id === null) return;
      var id = String(chat.id);
      var prev = index > 0 ? chats[index - 1] : null;
      var grouped = isGrouped(chat, prev, s);
      var sig = JSON.stringify([chat, s, grouped, bttvLen]);
      var node = nodes[id];
      if (!node) {
        node = buildItem(chat, prev, data);
        node.dataset.sig = sig;
        root.appendChild(node);
      } else if (node.dataset.sig !== sig) {
        var rebuilt = buildItem(chat, prev, data);
        node.className = rebuilt.className;
        while (node.firstChild) node.removeChild(node.firstChild);
        while (rebuilt.firstChild) node.appendChild(rebuilt.firstChild);
        node.dataset.sig = sig;
      }
      setAnimation(node, !!chat.exiting, s);
      root.appendChild(node);
      next[id] = node;
    });

    Object.keys(nodes).forEach(function (id) {
      if (!next[id]) {
        var old = nodes[id];
        if (old && old.parentNode) old.parentNode.removeChild(old);
      }
    });
    nodes = next;
  };
})();`;

export function createDefaultCustomTheme(id: string, name = 'Custom 1'): CustomChatTheme {
  return {
    id,
    name,
    html: CUSTOM_TEMPLATE_HTML,
    css: CUSTOM_TEMPLATE_CSS,
    js: CUSTOM_TEMPLATE_JS,
    updatedAt: Date.now(),
  };
}

export const CUSTOM_THEME_AI_DOCS = `KONTRAK DATA TEMA CHAT OVERLAY CUSTOM (HTML / CSS / JS)

Kamu menerima kode tema dari pengguna. Ubah tampilan chat sesuai permintaan mereka, tetapi pertahankan kontrak data dan aturan keamanan berikut.

CARA KERJA
1. HTML dirender di dalam <body> iframe.
2. CSS ditaruh di dalam <style>.
3. JS dijalankan di dalam iframe setelah HTML. Definisikan window.renderChat(data).
4. Setiap ada chat baru, chat keluar, atau pengaturan berubah, runtime memanggil window.renderChat(data) lagi dengan seluruh daftar chat terbaru.
5. Jangan memakai <script src>, fetch, XMLHttpRequest, WebSocket, EventSource, atau sendBeacon. Semua koneksi jaringan diblokir CSP.
6. Gambar hanya boleh memakai URL https (atau data:). Jangan memakai javascript: atau http:.
7. Semua data chat (nickname, comment, badges, platform) adalah teks tidak tepercaya. Tulis dengan textContent atau createTextNode. JANGAN pernah memakai innerHTML dengan data chat mentah.
8. Tidak ada akses ke cookie, localStorage, sessionStorage, parent DOM, atau URL halaman induk. Jangan mencoba membacanya.

STRUKTUR data
{
  settings: {
    font, fontSize, accent, bg, bgOpacity, textColor,
    align: 'left' | 'center' | 'right',
    horizontal: boolean, inline: boolean,
    showAvatar, showPlatform, showTimestamp, showBadges, showUsername, showMessage: boolean,
    timeFormat: '24-hour' | '12-hour',
    lineSpacing: number,
    anim: nama keyframes animasi masuk (mis. elegantIn, fadeIn, slideUp),
    hideAnim: nama keyframes animasi keluar (mis. fadeOut, elegantOut),
    hideAfter: number,
    bttv: boolean,
    maxMessages: number,
    useChatBubbles, bubbleColor, bubbleOpacity,
    groupConsecutiveMessages, highlightMentions
  },
  chats: [
    {
      id: string,
      nickname: string,
      comment: string,
      avatar: url https atau string kosong,
      platform: string,
      timestamp: number (ms),
      timeText: string (sudah diformat sesuai timeFormat),
      badges: string[] (broadcaster, mod, vip, sub, owner, member, verified),
      color: string (warna nama akun, bisa kosong),
      emotes: [{ name: string, imageUrl: url https }],
      exiting: boolean (true = sedang animasi keluar karena hideAfter)
    }
  ],
  bttvMap: { kodeEmote: urlGambar }
}

CSS VARIABLE & KEYFRAMES
- Template default memakai variabel: --accent, --text-color, --bubble-bg, --line-spacing.
- Keyframes siap pakai tersedia: elegantIn, softPopIn, blurIn, luxeIn, slideUp, slideLeft, slideRight, popIn, fadeIn, flipIn, elegantOut, softPopOut, blurOut, luxeOut, slideUpOut, slideLeftOut, slideRightOut, popOut, fadeOut, flipOut.
- Animasi masuk pakai settings.anim, animasi keluar (saat chat.exiting true) pakai settings.hideAnim.

ATURAN GAYA
- Bubble default memakai gaya gelap transparan agar aman di OBS.
- Widget ditampilkan transparan di OBS. Jangan memberi background solid pada html/body kecuali diminta.
- Lebar desain default 420px (960px untuk mode horizontal).
- Bisa menerima semua data chat dan menampilkannya dengan gaya baru, misalnya kartu neon, retro, minimal, kartun, dan sebagainya.`;

export function formatCustomThemeCode(theme: Pick<CustomChatTheme, 'html' | 'css' | 'js'>): string {
  return `=== HTML ===\n${theme.html}\n\n=== CSS ===\n${theme.css}\n\n=== JS ===\n${theme.js}`;
}

export function buildCustomThemeAiPrompt(theme: Pick<CustomChatTheme, 'name' | 'html' | 'css' | 'js'>): string {
  return `${CUSTOM_THEME_AI_DOCS}\n\nTEMA SAAT INI: ${theme.name}\n${formatCustomThemeCode(theme)}\n\nTUGAS\nBuat perubahan yang diminta pengguna pada kode tema di atas. Kembalikan kode lengkap untuk HTML, CSS, dan JS dalam blok terpisah yang jelas (=== HTML ===, === CSS ===, === JS ===). Jangan mengubah kontrak data dan tetap ikuti aturan keamanan.`;
}
