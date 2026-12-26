'use client';

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import {
  STINGER_DEFAULT_EMOTES,
  STINGER_MAX_LIVE_AVATARS,
  STINGER_SPEED_TIMINGS,
  stingerThemeUsesFont,
  stingerThemeUsesImages,
} from '../config';

export type StingerCanvasHandle = {
  play: (force?: boolean) => boolean;
  // Menunggu avatar live selesai dimuat sebentar sebelum mulai, supaya gift
  // pertama atau avatar hasil restore saat refresh tetap tampil.
  playWhenReady: (onDone?: (played: boolean) => void, maxWaitMs?: number, force?: boolean) => void;
  addAvatar: (url: string) => void;
  isAnimating: () => boolean;
  getLiveCount: () => number;
  isReady: () => boolean;
};

type PoolItem = {
  url: string;
  img: HTMLImageElement;
  // Versi bulat + border putih yang sudah di-render sekali, supaya render loop
  // tidak perlu clip path untuk setiap partikel setiap frame.
  circle?: HTMLCanvasElement;
};

type Particle = {
  img: PoolItem;
  size: number;
  targetX: number;
  targetY: number;
  startX: number;
  startY: number;
  enterOrder: number;
  spawnStart: number;
  riseDuration: number;
  fallDelay: number;
  crossDrift: number;
  rotation: number;
  rotSpeed: number;
};

type CanvasConfig = {
  size: number;
  density: number;
  speed: string;
  direction: string;
  circleAvatar: boolean;
  imageSource: string;
  // Disiapkan untuk tema berikutnya (mis. tema teks memakai font ini).
  theme: string;
  font: string;
};

type Props = {
  size: number;
  density: number;
  speed: string;
  direction: string;
  circleAvatar: boolean;
  imageSource: string;
  theme: string;
  font: string;
  uploads: string[];
  autoPlay?: boolean;
};

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function loadImages(srcs: string[]): Promise<HTMLImageElement[]> {
  return Promise.all(srcs.map(loadImage)).then(
    (imgs) => imgs.filter((img): img is HTMLImageElement => img !== null),
  );
}

// Easing pantulan lembut saat emote tiba di posisinya.
function easeOutBack(x: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function generateParticles(
  pool: PoolItem[],
  cfg: CanvasConfig,
  W: number,
  H: number,
  timings: { risePhaseDuration: number; fallPhaseDuration: number },
): Particle[] {
  if (!pool.length) return [];

  const particles: Particle[] = [];
  const total = Math.max(1, Math.round(cfg.density));
  const dir = cfg.direction;
  const pick = () => pool[Math.floor(Math.random() * pool.length)] || pool[0];

  const computeKinematics = (targetX: number, targetY: number, size: number) => {
    let startX = targetX;
    let startY = targetY;
    let enterOrder = 0;

    if (dir === 'bottom') {
      startX = targetX + (Math.random() - 0.5) * 180;
      startY = H + size + Math.random() * 240;
      enterOrder = 1 - Math.max(0, Math.min(1, targetY / H));
    } else if (dir === 'top') {
      startX = targetX + (Math.random() - 0.5) * 180;
      startY = -size - Math.random() * 240;
      enterOrder = Math.max(0, Math.min(1, targetY / H));
    } else if (dir === 'left') {
      startX = -size - Math.random() * 280;
      startY = targetY + (Math.random() - 0.5) * 180;
      enterOrder = Math.max(0, Math.min(1, targetX / W));
    } else {
      startX = W + size + Math.random() * 280;
      startY = targetY + (Math.random() - 0.5) * 180;
      enterOrder = 1 - Math.max(0, Math.min(1, targetX / W));
    }

    const exitOrder = enterOrder;
    const riseDuration = timings.risePhaseDuration * 0.38;
    // Pastikan semua partikel selesai naik sebelum fase hold, agar tidak
    // melompat ke posisi akhir saat tumpukan sudah penuh.
    const spawnStart = Math.min(
      Math.max(0, timings.risePhaseDuration - riseDuration),
      (enterOrder * 0.62 + Math.random() * 0.14) * timings.risePhaseDuration,
    );
    const fallDelay =
      exitOrder * ((timings.fallPhaseDuration * 0.35) / 1000) +
      Math.random() * 0.08;
    const crossDrift = (Math.random() - 0.5) * 320;

    return {
      startX,
      startY,
      enterOrder,
      spawnStart,
      riseDuration,
      fallDelay,
      crossDrift,
    };
  };

  // Lapisan dasar: grid rapat dengan margin luar agar layar tertutup penuh.
  const baseCount = Math.max(1, Math.floor(total * 0.72));
  const cols = Math.max(1, Math.ceil(Math.sqrt(baseCount * (W / H))));
  const rows = Math.max(1, Math.ceil(baseCount / cols));
  const pad = 110;
  const cellW = (W + pad * 2) / cols;
  const cellH = (H + pad * 2) / rows;

  let index = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (index >= baseCount) break;

      const img = pick();
      const scale = 1.05 + Math.random() * 0.45;
      const size = cfg.size * scale;

      // Jitter dibatasi agar antar-sel tetap saling menimpa.
      const jitterX = (Math.random() - 0.5) * cellW * 0.45;
      const jitterY = (Math.random() - 0.5) * cellH * 0.45;
      const targetX = -pad + (c + 0.5) * cellW + jitterX;
      const targetY = -pad + (r + 0.5) * cellH + jitterY;

      const kin = computeKinematics(targetX, targetY, size);

      particles.push({
        img,
        size,
        targetX,
        targetY,
        ...kin,
        rotation: (Math.random() - 0.5) * 0.75,
        rotSpeed: (Math.random() - 0.5) * 3.5,
      });

      index++;
    }
  }

  // Lapisan tambahan untuk menutup sisa celah.
  const extraCount = total - particles.length;
  for (let i = 0; i < extraCount; i++) {
    const img = pick();
    const scale = 1.05 + Math.random() * 0.5;
    const size = cfg.size * scale;

    const targetX = -pad + Math.random() * (W + pad * 2);
    const targetY = -pad + Math.random() * (H + pad * 2);

    const kin = computeKinematics(targetX, targetY, size);
    kin.spawnStart = Math.min(
      Math.max(0, timings.risePhaseDuration - kin.riseDuration),
      kin.spawnStart + timings.risePhaseDuration * 0.12,
    );

    particles.push({
      img,
      size,
      targetX,
      targetY,
      ...kin,
      rotation: (Math.random() - 0.5) * 0.85,
      rotSpeed: (Math.random() - 0.5) * 4.0,
    });
  }

  // Partikel yang masuk belakangan menumpuk di atas.
  particles.sort((a, b) => a.enterOrder - b.enterOrder);
  return particles;
}

function makeCircleAvatar(img: HTMLImageElement): HTMLCanvasElement | null {
  const size = 256;
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const border = Math.max(6, size * 0.035);
  const r = (size - border) / 2;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.save();
  ctx.clip();

  const cover = Math.max(size / iw, size / ih);
  const dw = iw * cover;
  const dh = ih * cover;
  ctx.drawImage(img, size / 2 - dw / 2, size / 2 - dh / 2, dw, dh);
  ctx.restore();

  ctx.lineWidth = border;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  return canvas;
}

function drawParticle(
  ctx: CanvasRenderingContext2D,
  item: PoolItem,
  size: number,
  circle: boolean,
) {
  const img = item.img;
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;

  if (circle) {
    if (item.circle) {
      ctx.drawImage(item.circle, -size / 2, -size / 2, size, size);
      return;
    }

    const r = size / 2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.closePath();
    ctx.save();
    ctx.clip();
    const cover = Math.max(size / iw, size / ih);
    const dw = iw * cover;
    const dh = ih * cover;
    ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();

    ctx.lineWidth = Math.max(4, size * 0.035);
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    return;
  }

  const fit = Math.min(size / iw, size / ih);
  const dw = iw * fit;
  const dh = ih * fit;
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
}

function easeInCubic(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * t;
}

function easeOutCubic(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return 1 - Math.pow(1 - t, 3);
}

// Tema "Orbit Spotlight": avatar berputar mengelilingi teks ucapan di tengah.
// Memakai font tema (Google Fonts) yang sudah dimuat oleh halaman display.
function startSpotlightLoop(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  pool: PoolItem[],
  cfg: CanvasConfig,
  timings: {
    totalDuration: number;
    risePhaseDuration: number;
    holdDuration: number;
    fallPhaseDuration: number;
  },
  rafRef: { current: number | null },
  animatingRef: { current: boolean },
  circle: boolean,
): void {
  const W = canvas.width;
  const H = canvas.height;
  const cx = W / 2;
  const cy = H / 2 + 10;

  const count = Math.max(14, Math.min(38, Math.round(cfg.density / 12)));
  // Orbit dibuat besar supaya avatar melintasi seluruh layar, bukan cuma
  // cincin kecil di tengah. Radius sedikit melewati tepi kanvas.
  const rx = W * 0.55;
  const ry = H * 0.5;
  const enterDuration = Math.max(320, timings.risePhaseDuration * 0.7);

  const ring = Array.from({ length: count }, (_, i) => {
    const item = pool[i % pool.length];
    const angle =
      (i / count) * Math.PI * 2 - Math.PI / 2 + (Math.random() - 0.5) * 0.16;
    const size = cfg.size * (0.62 + Math.random() * 0.3);
    const radiusScale = 0.94 + Math.random() * 0.14;
    const fromLeft = i % 2 === 0;
    return {
      item,
      angle,
      radiusScale,
      fromLeft,
      // Titik awal slide: di luar layar kiri/kanan, bergantian.
      startX: fromLeft ? -size * 1.2 - 120 : W + size * 1.2 + 120,
      startY: cy + Math.sin(angle) * ry * radiusScale + (Math.random() - 0.5) * 140,
      size,
      rotation: (Math.random() - 0.5) * 0.5,
      spin: (Math.random() - 0.5) * 0.9,
      delay: (i / count) * 0.5 + Math.random() * 0.06,
    };
  });

  const caption = 'TERIMA KASIH';
  let fontSize = Math.min(190, W * 0.09);
  ctx.save();
  ctx.font = `900 ${fontSize}px "${cfg.font}", sans-serif`;
  const measured = ctx.measureText(caption).width;
  ctx.restore();
  if (measured > W * 0.44) {
    fontSize = Math.max(64, fontSize * ((W * 0.44) / measured));
  }

  const startTime = performance.now();
  const holdEnd = timings.risePhaseDuration + timings.holdDuration;

  const drawText = (scale: number, alpha: number, elapsed: number) => {
    if (alpha <= 0.01) return;

    // Glow gelap lembut supaya teks tetap terbaca di atas gameplay ramai.
    const glowR = Math.max(W, H) * 0.32;
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowR);
    glow.addColorStop(0, `rgba(5, 6, 12, ${0.5 * alpha})`);
    glow.addColorStop(0.55, `rgba(5, 6, 12, ${0.24 * alpha})`);
    glow.addColorStop(1, 'rgba(5, 6, 12, 0)');
    ctx.save();
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Label kecil dengan font yang sama.
    ctx.font = `700 ${Math.round(fontSize * 0.19)}px "${cfg.font}", sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.fillText('S T I N G E R', 0, -fontSize * 0.78);

    // Teks utama: putih dengan garis luar gelap + shadow.
    ctx.font = `900 ${Math.round(fontSize)}px "${cfg.font}", sans-serif`;
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(6, fontSize * 0.075);
    ctx.strokeStyle = 'rgba(6, 8, 16, 0.72)';
    ctx.strokeText(caption, 0, 0);
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = fontSize * 0.22;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(caption, 0, 0);
    ctx.shadowBlur = 0;

    // Garis aksen + dot berdenyut di bawah teks.
    const lineW = fontSize * 2.2;
    const pulse = 0.72 + 0.28 * Math.sin(elapsed * 0.004);
    ctx.globalAlpha = alpha * 0.85;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(3, fontSize * 0.025);
    ctx.beginPath();
    ctx.moveTo(-lineW / 2, fontSize * 0.74);
    ctx.lineTo(-lineW * 0.08, fontSize * 0.74);
    ctx.moveTo(lineW * 0.08, fontSize * 0.74);
    ctx.lineTo(lineW / 2, fontSize * 0.74);
    ctx.stroke();

    ctx.globalAlpha = alpha * pulse;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, fontSize * 0.74, Math.max(4, fontSize * 0.035), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const render = (now: number) => {
    const elapsed = now - startTime;
    ctx.clearRect(0, 0, W, H);

    // Rotasi ring sepanjang animasi; karena radius besar, avatar terlihat
    // meluncur melintasi layar penuh secara bergantian.
    const globalSpin = elapsed * 0.00045;

    // Fase teks: pop masuk → tahan saat transisi OBS → membesar & memudar.
    let textScale = 0.72;
    let textAlpha = 0;
    if (elapsed < timings.risePhaseDuration) {
      const t = Math.max(
        0,
        Math.min(1, (elapsed - enterDuration * 0.12) / (enterDuration * 0.7)),
      );
      textScale = 0.72 + 0.28 * easeOutBack(t);
      textAlpha = t;
    } else if (elapsed < holdEnd) {
      textScale = 1 + 0.012 * Math.sin((elapsed - timings.risePhaseDuration) * 0.006);
      textAlpha = 1;
    } else {
      const t = Math.max(
        0,
        Math.min(1, (elapsed - holdEnd) / timings.fallPhaseDuration),
      );
      textScale = 1 + 0.16 * easeInCubic(t);
      textAlpha = 1 - t;
    }

    for (const p of ring) {
      const spawn = p.delay * timings.risePhaseDuration;
      const inT = Math.max(0, Math.min(1, (elapsed - spawn) / enterDuration));
      if (inT <= 0) continue;

      // Slide masuk dari kiri/kanan bergantian, melintasi layar penuh menuju
      // posisi orbitnya.
      const slide = easeOutCubic(inT);
      const angle = p.angle + globalSpin;
      const orbitX = cx + Math.cos(angle) * rx * p.radiusScale;
      const orbitY = cy + Math.sin(angle) * ry * p.radiusScale;

      let x = p.startX + (orbitX - p.startX) * slide;
      let y = p.startY + (orbitY - p.startY) * slide;
      let alpha = Math.min(1, inT * 1.8);
      let scale = 0.82 + 0.18 * slide;

      if (elapsed >= holdEnd) {
        const out = Math.max(
          0,
          Math.min(1, (elapsed - holdEnd) / timings.fallPhaseDuration),
        );
        const outEase = easeInCubic(out);
        const outDir = p.fromLeft ? -1 : 1;
        // Slide keluar melewati seluruh layar, arah bergantian.
        x = orbitX + outDir * (W + p.size * 2) * outEase;
        y = orbitY + Math.sin(outEase * Math.PI) * (p.fromLeft ? -90 : 90);
        alpha *= 1 - out;
        scale *= 1 - out * 0.25;
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.rotate(p.rotation + p.spin * (elapsed / 1000));
      ctx.scale(scale, scale);
      drawParticle(ctx, p.item, p.size, circle);
      ctx.restore();
    }

    drawText(textScale, textAlpha, elapsed);

    if (elapsed < timings.totalDuration) {
      rafRef.current = requestAnimationFrame(render);
    } else {
      ctx.clearRect(0, 0, W, H);
      animatingRef.current = false;
      rafRef.current = null;
    }
  };

  rafRef.current = requestAnimationFrame(render);
}

// ---- Preset stinger geometris (simpel): Swipe Bars, Iris Wipe, Split Curtain, Flash Pulse ----
type OverlayTimings = {
  totalDuration: number;
  risePhaseDuration: number;
  holdDuration: number;
  fallPhaseDuration: number;
};

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

function overlayPhase(
  elapsed: number,
  timings: OverlayTimings,
): { phase: 'in' | 'hold' | 'out'; p: number } {
  if (elapsed < timings.risePhaseDuration) {
    return { phase: 'in', p: clamp01(elapsed / Math.max(1, timings.risePhaseDuration)) };
  }
  if (elapsed < timings.risePhaseDuration + timings.holdDuration) {
    return { phase: 'hold', p: 1 };
  }
  return {
    phase: 'out',
    p: clamp01(
      (elapsed - timings.risePhaseDuration - timings.holdDuration) /
        Math.max(1, timings.fallPhaseDuration),
    ),
  };
}

function drawOverlayCaption(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  font: string,
  text: string,
  y: number,
  fontSize: number,
  color: string,
  alpha: number,
): void {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `900 ${Math.round(fontSize)}px "${font}", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = fontSize * 0.18;
  ctx.fillText(text.split('').join(' '), W / 2, y);
  ctx.restore();
}

// Swipe Bars: tiga bar diagonal biru menyapu layar dari kiri ke kanan.
function drawWipeFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  elapsed: number,
  timings: OverlayTimings,
): void {
  const { phase, p } = overlayPhase(elapsed, timings);
  const colors = ['#005ea6', '#3b9fe0', '#8ecbf5'];
  const slant = H * 0.3;
  const pad = Math.max(W, H) * 0.25;
  const span = (W + 2 * pad + 2 * slant) / 3;
  const barW = span + 70;
  const travel = W + 2 * pad + 2 * slant + 160;
  const dir = phase === 'in' ? -1 : 1;

  for (let i = 0; i < 3; i++) {
    const order = phase === 'in' ? i : 2 - i;
    const localP =
      phase === 'hold' ? 0 : clamp01((p - order * 0.06) / Math.max(0.01, 1 - order * 0.06));
    const localE =
      phase === 'in' ? 1 - easeOutCubic(localP) : phase === 'out' ? easeInCubic(localP) : 0;
    const offset = dir * travel * localE;
    const x0 = -slant - pad + i * span + offset;
    ctx.save();
    ctx.fillStyle = colors[i];
    ctx.beginPath();
    ctx.moveTo(x0, -20);
    ctx.lineTo(x0 + barW, -20);
    ctx.lineTo(x0 + barW - slant, H + 20);
    ctx.lineTo(x0 - slant, H + 20);
    ctx.closePath();
    ctx.fill();
    // Aksen tepi terang di sisi kiri bar.
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = Math.max(2, W * 0.002);
    ctx.beginPath();
    ctx.moveTo(x0, -20);
    ctx.lineTo(x0 - slant, H + 20);
    ctx.stroke();
    ctx.restore();
  }
}

// Iris Wipe: lingkaran biru menutup dari tengah layar lalu membuka kembali.
function drawIrisFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  cfg: CanvasConfig,
  elapsed: number,
  timings: OverlayTimings,
): void {
  const { phase, p } = overlayPhase(elapsed, timings);
  const cx = W / 2;
  const cy = H / 2;
  const maxR = Math.hypot(W / 2, H / 2) + 8;
  const makeFill = () => {
    const g = ctx.createRadialGradient(cx, cy, Math.min(W, H) * 0.05, cx, cy, maxR);
    g.addColorStop(0, '#0d3557');
    g.addColorStop(0.6, '#062036');
    g.addColorStop(1, '#03101c');
    return g;
  };

  if (phase === 'hold') {
    ctx.save();
    ctx.fillStyle = makeFill();
    ctx.fillRect(0, 0, W, H);
    const t = elapsed - timings.risePhaseDuration;
    for (let i = 0; i < 2; i++) {
      const rp = ((t + i * 550) % 1100) / 1100;
      const r = W * 0.05 + easeOutCubic(rp) * maxR * 0.42;
      ctx.globalAlpha = (1 - rp) * 0.55;
      ctx.strokeStyle = '#8ecbf5';
      ctx.lineWidth = Math.max(3, W * 0.003);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(142,203,245,0.85)';
    ctx.lineWidth = Math.max(4, W * 0.004);
    ctx.beginPath();
    ctx.arc(cx, cy, W * 0.062, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#8ecbf5';
    ctx.beginPath();
    ctx.arc(cx, cy, W * 0.012, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    drawOverlayCaption(ctx, W, H, cfg.font, 'STINGER', cy + W * 0.12, W * 0.042, '#ffffff', 0.95);
    return;
  }

  const r = phase === 'in' ? maxR * (1 - easeOutCubic(p)) : maxR * easeInCubic(p);
  const hole = Math.max(0.01, r);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.arc(cx, cy, hole, 0, Math.PI * 2, true);
  ctx.fillStyle = makeFill();
  ctx.fill('evenodd');
  const ringAlpha = phase === 'in' ? p : 1 - p;
  if (ringAlpha > 0.01) {
    ctx.globalAlpha = ringAlpha * 0.9;
    ctx.strokeStyle = '#8ecbf5';
    ctx.lineWidth = Math.max(4, W * 0.006);
    ctx.beginPath();
    ctx.arc(cx, cy, hole, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = ringAlpha * 0.45;
    ctx.strokeStyle = '#3b9fe0';
    ctx.lineWidth = Math.max(3, W * 0.004);
    ctx.beginPath();
    ctx.arc(cx, cy, hole + W * 0.02, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

// Split Curtain: panel atas & bawah menutup lalu membuka seperti tirai.
function drawCurtainFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  cfg: CanvasConfig,
  elapsed: number,
  timings: OverlayTimings,
): void {
  const { phase, p } = overlayPhase(elapsed, timings);
  const half = H / 2;
  let topEdge: number;
  let bottomTop: number;
  let textAlpha = 0;

  if (phase === 'in') {
    const e = easeOutCubic(p);
    topEdge = half * e;
    bottomTop = H - half * e;
    textAlpha = clamp01((p - 0.7) / 0.3);
  } else if (phase === 'hold') {
    topEdge = half;
    bottomTop = half;
    textAlpha = 1;
  } else {
    const e = easeInCubic(p);
    topEdge = half * (1 - e);
    bottomTop = half + half * e;
    textAlpha = clamp01(1 - p / 0.3);
  }

  const pad = 4;
  const stripe = Math.max(5, H * 0.009);
  ctx.save();
  if (topEdge > 0) {
    const g = ctx.createLinearGradient(0, 0, 0, topEdge);
    g.addColorStop(0, '#03101c');
    g.addColorStop(0.65, '#005ea6');
    g.addColorStop(1, '#0a4f86');
    ctx.fillStyle = g;
    ctx.fillRect(0, -pad, W, topEdge + pad);
    ctx.fillStyle = '#8ecbf5';
    ctx.fillRect(0, Math.max(0, topEdge - stripe), W, stripe);
  }
  if (bottomTop < H) {
    const g = ctx.createLinearGradient(0, bottomTop, 0, H);
    g.addColorStop(0, '#0a4f86');
    g.addColorStop(0.35, '#3b9fe0');
    g.addColorStop(1, '#8ecbf5');
    ctx.fillStyle = g;
    ctx.fillRect(0, bottomTop, W, H - bottomTop + pad);
    ctx.fillStyle = '#eaf6ff';
    ctx.fillRect(0, Math.min(H, bottomTop), W, stripe);
  }
  ctx.restore();
  if (textAlpha > 0.01) {
    drawOverlayCaption(
      ctx,
      W,
      H,
      cfg.font,
      'STINGER',
      half - W * 0.045,
      W * 0.042,
      '#ffffff',
      textAlpha,
    );
  }
}

// Flash Pulse: kilatan putih-biru cepat + cincin berdenyut.
function drawFlashFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  cfg: CanvasConfig,
  elapsed: number,
  timings: OverlayTimings,
): void {
  const { phase, p } = overlayPhase(elapsed, timings);
  const cx = W / 2;
  const cy = H / 2;
  const maxR = Math.hypot(W / 2, H / 2) + 8;
  const alpha = phase === 'in' ? easeOutCubic(p) : phase === 'hold' ? 1 : 1 - easeInCubic(p);
  if (alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.55, '#d9efff');
  g.addColorStop(1, '#3b9fe0');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const ringP =
    phase === 'hold'
      ? ((elapsed - timings.risePhaseDuration) % 700) / 700
      : phase === 'in'
        ? p
        : p;
  ctx.strokeStyle = 'rgba(0, 94, 166, 0.5)';
  ctx.lineWidth = Math.max(4, W * 0.005);
  ctx.beginPath();
  ctx.arc(cx, cy, W * 0.04 + easeOutCubic(ringP) * maxR * 0.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  if (phase === 'hold') {
    drawOverlayCaption(ctx, W, H, cfg.font, 'STINGER', cy, W * 0.05, '#005ea6', 1);
  }
}

function startGeometricLoop(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  cfg: CanvasConfig,
  timings: OverlayTimings,
  rafRef: { current: number | null },
  animatingRef: { current: boolean },
): void {
  const W = canvas.width;
  const H = canvas.height;
  const startTime = performance.now();
  const render = (now: number) => {
    const elapsed = now - startTime;
    ctx.clearRect(0, 0, W, H);
    if (cfg.theme === 'wipe') drawWipeFrame(ctx, W, H, elapsed, timings);
    else if (cfg.theme === 'iris') drawIrisFrame(ctx, W, H, cfg, elapsed, timings);
    else if (cfg.theme === 'curtain') drawCurtainFrame(ctx, W, H, cfg, elapsed, timings);
    else drawFlashFrame(ctx, W, H, cfg, elapsed, timings);

    if (elapsed < timings.totalDuration) {
      rafRef.current = requestAnimationFrame(render);
    } else {
      ctx.clearRect(0, 0, W, H);
      animatingRef.current = false;
      rafRef.current = null;
    }
  };
  rafRef.current = requestAnimationFrame(render);
}

export const StingerCanvas = forwardRef<StingerCanvasHandle, Props>(
  function StingerCanvas(
    {
      size,
      density,
      speed,
      direction,
      circleAvatar,
      imageSource,
      theme,
      font,
      uploads,
      autoPlay = false,
    },
    ref,
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const defaultImgsRef = useRef<PoolItem[]>([]);
    const uploadImgsRef = useRef<PoolItem[]>([]);
    const liveImgsRef = useRef<PoolItem[]>([]);
    const readyRef = useRef(false);
    const animatingRef = useRef(false);
    const rafRef = useRef<number | null>(null);
    const autoPlayedRef = useRef(false);
    const pendingAvatarsRef = useRef<Set<string>>(new Set());
    const lastAvatarUrlRef = useRef<string | null>(null);
    const waitingRef = useRef(false);
    const uploadsRef = useRef(uploads);
    uploadsRef.current = uploads;

    const cfgRef = useRef<CanvasConfig>({
      size,
      density,
      speed,
      direction,
      circleAvatar,
      imageSource,
      theme,
      font,
    });
    cfgRef.current = { size, density, speed, direction, circleAvatar, imageSource, theme, font };

    const play = useCallback((force = false): boolean => {
      if (animatingRef.current) {
        if (!force) return false;
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        animatingRef.current = false;
      }

      const canvas = canvasRef.current;
      if (!canvas) return false;
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;

      const cfg = cfgRef.current;
      const timings = STINGER_SPEED_TIMINGS[cfg.speed] || STINGER_SPEED_TIMINGS.normal;

      // Preset geometris simpel (wipe/iris/curtain/flash): tidak butuh pool gambar.
      if (!stingerThemeUsesImages(cfg.theme)) {
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
        animatingRef.current = true;
        startGeometricLoop(canvas, ctx, cfg, timings, rafRef, animatingRef);
        return true;
      }

      let pool: PoolItem[];
      if (cfg.imageSource === 'default') {
        pool = defaultImgsRef.current;
      } else if (cfg.imageSource === 'upload') {
        pool = uploadImgsRef.current.length
          ? uploadImgsRef.current
          : defaultImgsRef.current;
      } else {
        pool = liveImgsRef.current.length
          ? liveImgsRef.current
          : uploadImgsRef.current.length
            ? uploadImgsRef.current
            : defaultImgsRef.current;
      }

      if (!pool.length) return false;

      const usingLive = cfg.imageSource === 'auto' && liveImgsRef.current.length > 0;
      const circle = cfg.circleAvatar && usingLive;

      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      animatingRef.current = true;

      // Tema kedua: avatar mengorbit teks ucapan di tengah.
      if (cfg.theme === 'spotlight') {
        startSpotlightLoop(canvas, ctx, pool, cfg, timings, rafRef, animatingRef, circle);
        return true;
      }

      const particles = generateParticles(pool, cfg, canvas.width, canvas.height, timings);
      if (!particles.length) {
        animatingRef.current = false;
        return false;
      }

      const dir = cfg.direction;
      const startTime = performance.now();
      const holdEndTime = timings.risePhaseDuration + timings.holdDuration;
      const fallStartTime = holdEndTime;

      const renderLoop = (now: number) => {
        const elapsed = now - startTime;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          let curX = p.targetX;
          let curY = p.targetY;
          let curRot = p.rotation;
          let scale = 1;

          if (elapsed < timings.risePhaseDuration) {
            // Fase 1: muncul dari arah terpilih dan menumpuk.
            if (elapsed < p.spawnStart) continue;

            const t = Math.min(1, (elapsed - p.spawnStart) / p.riseDuration);
            const eased = easeOutBack(t);
            curX = p.startX + (p.targetX - p.startX) * eased;
            curY = p.startY + (p.targetY - p.startY) * eased;
            curRot = p.rotation * eased;
            scale = 0.7 + 0.3 * eased;
          } else if (elapsed < holdEndTime) {
            // Fase 2: tumpukan penuh (titik transisi OBS).
            const wiggle = Math.sin((elapsed - timings.risePhaseDuration) * 0.02 + i) * 1.5;
            if (dir === 'left' || dir === 'right') {
              curX = p.targetX + wiggle;
            } else {
              curY = p.targetY + wiggle;
            }
          } else {
            // Fase 3: keluar ke arah asal.
            const fallElapsed = (elapsed - fallStartTime) / 1000 - p.fallDelay;
            if (fallElapsed > 0) {
              const isHorizontal = dir === 'left' || dir === 'right';
              const initialV = isHorizontal ? 950 : 650;
              const accel = isHorizontal ? 8200 : 5200;
              const displacement =
                initialV * fallElapsed + 0.5 * accel * (fallElapsed * fallElapsed);

              if (dir === 'bottom') {
                curY = p.targetY + displacement;
                curX = p.targetX + p.crossDrift * fallElapsed;
              } else if (dir === 'top') {
                curY = p.targetY - displacement;
                curX = p.targetX + p.crossDrift * fallElapsed;
              } else if (dir === 'left') {
                curX = p.targetX - displacement;
                curY = p.targetY + p.crossDrift * fallElapsed;
              } else {
                curX = p.targetX + displacement;
                curY = p.targetY + p.crossDrift * fallElapsed;
              }
              curRot = p.rotation + p.rotSpeed * fallElapsed;
            }
          }

          if (
            curY - p.size > canvas.height + 150 ||
            curY + p.size < -150 ||
            curX - p.size > canvas.width + 150 ||
            curX + p.size < -150
          ) {
            continue;
          }

          ctx.save();
          ctx.translate(curX, curY);
          ctx.rotate(curRot);
          ctx.scale(scale, scale);
          drawParticle(ctx, p.img, p.size, circle);
          ctx.restore();
        }

        if (elapsed < timings.totalDuration) {
          rafRef.current = requestAnimationFrame(renderLoop);
        } else {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          animatingRef.current = false;
          rafRef.current = null;
        }
      };

      rafRef.current = requestAnimationFrame(renderLoop);
      return true;
    }, []);

    const addAvatar = useCallback((url: string) => {
      if (!url) return;
      if (!/^(https?:\/\/|data:image\/)/i.test(url)) return;
      lastAvatarUrlRef.current = url;
      if (liveImgsRef.current.some((item) => item.url === url)) return;
      if (pendingAvatarsRef.current.has(url)) return;

      pendingAvatarsRef.current.add(url);
      const img = new Image();
      const finishPending = () => pendingAvatarsRef.current.delete(url);
      img.onload = () => {
        finishPending();
        if (liveImgsRef.current.some((item) => item.url === url)) return;
        liveImgsRef.current.push({
          url,
          img,
          circle: makeCircleAvatar(img) ?? undefined,
        });
        if (liveImgsRef.current.length > STINGER_MAX_LIVE_AVATARS) {
          liveImgsRef.current.shift();
        }
      };
      img.onerror = finishPending;
      img.src = url;
    }, []);

    const playWhenReady = useCallback(
      (onDone?: (played: boolean) => void, maxWaitMs = 700, force = false) => {
        const finish = (played: boolean) => {
          waitingRef.current = false;
          onDone?.(played);
        };

        if (waitingRef.current) {
          if (!force) {
            onDone?.(false);
            return;
          }
          waitingRef.current = false;
        }

        const cfg = cfgRef.current;
        const needsReady = !readyRef.current;
        const needsAvatar =
          cfg.imageSource === 'auto' && pendingAvatarsRef.current.size > 0;

        if (!needsReady && !needsAvatar) {
          finish(play(force));
          return;
        }

        waitingRef.current = true;
        const startedAt = performance.now();
        const tick = () => {
          if (!waitingRef.current) return;
          const waitedTooLong = performance.now() - startedAt >= maxWaitMs;
          const avatarReady =
            cfg.imageSource !== 'auto' || pendingAvatarsRef.current.size === 0;
          if ((readyRef.current && avatarReady) || waitedTooLong) {
            finish(play(force));
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      },
      [play],
    );

    useImperativeHandle(
      ref,
      () => ({
        play,
        playWhenReady,
        addAvatar,
        isAnimating: () => animatingRef.current,
        getLiveCount: () => liveImgsRef.current.length,
        isReady: () => readyRef.current,
      }),
      [play, playWhenReady, addAvatar],
    );

    const uploadsKey = JSON.stringify(uploads);

    useEffect(() => {
      let cancelled = false;
      readyRef.current = false;

      Promise.all([
        loadImages(STINGER_DEFAULT_EMOTES),
        loadImages(uploadsRef.current),
      ]).then(([defaults, ups]) => {
        if (cancelled) return;
        defaultImgsRef.current = defaults.map((img, i) => ({
          url: STINGER_DEFAULT_EMOTES[i] || img.src,
          img,
        }));
        uploadImgsRef.current = ups.map((img, i) => ({
          url: uploadsRef.current[i] || img.src,
          img,
        }));
        readyRef.current = true;
      });

      return () => {
        cancelled = true;
      };
    }, [uploadsKey]);

    useEffect(() => {
      if (!autoPlay || autoPlayedRef.current) return;
      let cancelled = false;
      const timer = window.setTimeout(async () => {
        // Tema teks butuh font siap supaya frame pertama tidak memakai fallback.
        if (stingerThemeUsesFont(theme) && typeof document !== 'undefined' && document.fonts) {
          try {
            await document.fonts.load(`900 100px "${font}"`);
          } catch {}
        }
        if (cancelled) return;
        // Tandai baru setelah timer benar-benar jalan supaya Strict Mode (dev)
        // yang membersihkan effect pertama tidak membatalkan autoplay selamanya.
        autoPlayedRef.current = true;
        // playWhenReady menunggu emote dasar + avatar hasil restore selesai dimuat.
        playWhenReady(undefined, 2000, true);
      }, 150);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }, [autoPlay, playWhenReady, theme, font]);

    useEffect(
      () => () => {
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      },
      [],
    );

    return (
      <canvas
        ref={canvasRef}
        width={1920}
        height={1080}
        className="block h-full w-full"
      />
    );
  },
);

StingerCanvas.displayName = 'StingerCanvas';
