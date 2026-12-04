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
} from '../config';

export type StingerCanvasHandle = {
  play: () => boolean;
  // Menunggu avatar live selesai dimuat sebentar sebelum mulai, supaya gift
  // pertama tetap memakai foto pengirim (bukan emote bawaan).
  playWhenReady: (onDone?: (played: boolean) => void, maxWaitMs?: number) => void;
  addAvatar: (url: string) => void;
  isAnimating: () => boolean;
  getLiveCount: () => number;
  isReady: () => boolean;
};

type PoolItem = {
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
};

type Props = {
  size: number;
  density: number;
  speed: string;
  direction: string;
  circleAvatar: boolean;
  imageSource: string;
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

export const StingerCanvas = forwardRef<StingerCanvasHandle, Props>(
  function StingerCanvas(
    {
      size,
      density,
      speed,
      direction,
      circleAvatar,
      imageSource,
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
    });
    cfgRef.current = { size, density, speed, direction, circleAvatar, imageSource };

    const play = useCallback((): boolean => {
      if (animatingRef.current) return false;

      const canvas = canvasRef.current;
      if (!canvas) return false;
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;

      const cfg = cfgRef.current;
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

      const timings = STINGER_SPEED_TIMINGS[cfg.speed] || STINGER_SPEED_TIMINGS.normal;
      const particles = generateParticles(pool, cfg, canvas.width, canvas.height, timings);
      if (!particles.length) return false;

      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      animatingRef.current = true;

      const usingLive = cfg.imageSource === 'auto' && liveImgsRef.current.length > 0;
      const circle = cfg.circleAvatar && usingLive;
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
      if (liveImgsRef.current.some((item) => item.img.src === url)) return;
      if (pendingAvatarsRef.current.has(url)) return;

      pendingAvatarsRef.current.add(url);
      const img = new Image();
      const finishPending = () => pendingAvatarsRef.current.delete(url);
      img.onload = () => {
        finishPending();
        if (liveImgsRef.current.some((item) => item.img.src === url)) return;
        liveImgsRef.current.push({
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
      (onDone?: (played: boolean) => void, maxWaitMs = 700) => {
        const finish = (played: boolean) => {
          waitingRef.current = false;
          onDone?.(played);
        };

        if (waitingRef.current) {
          onDone?.(false);
          return;
        }

        const cfg = cfgRef.current;
        const lastAvatar = lastAvatarUrlRef.current;
        const lastAvatarPending =
          !!lastAvatar && pendingAvatarsRef.current.has(lastAvatar);
        const needsReady = !readyRef.current;
        const needsAvatar =
          cfg.imageSource === 'auto' &&
          (lastAvatarPending ||
            (liveImgsRef.current.length === 0 &&
              pendingAvatarsRef.current.size > 0));

        if (!needsReady && !needsAvatar) {
          finish(play());
          return;
        }

        waitingRef.current = true;
        const startedAt = performance.now();
        const tick = () => {
          if (!waitingRef.current) return;
          const waitedTooLong = performance.now() - startedAt >= maxWaitMs;
          const triggeringAvatarReady =
            !lastAvatar || !pendingAvatarsRef.current.has(lastAvatar);
          const avatarReady =
            triggeringAvatarReady &&
            (liveImgsRef.current.length > 0 ||
              pendingAvatarsRef.current.size === 0);
          if ((readyRef.current && avatarReady) || waitedTooLong) {
            finish(play());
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
      autoPlayedRef.current = false;

      Promise.all([
        loadImages(STINGER_DEFAULT_EMOTES),
        loadImages(uploadsRef.current),
      ]).then(([defaults, ups]) => {
        if (cancelled) return;
        defaultImgsRef.current = defaults.map((img) => ({ img }));
        uploadImgsRef.current = ups.map((img) => ({ img }));
        readyRef.current = true;

        if (autoPlay && !autoPlayedRef.current) {
          autoPlayedRef.current = true;
          window.setTimeout(() => {
            // playWhenReady menunggu avatar hasil restore selesai dimuat,
            // supaya refresh OBS langsung menampilkan kerumunan yang tersimpan.
            if (!cancelled) playWhenReady(undefined, 1800);
          }, 350);
        }
      });

      return () => {
        cancelled = true;
      };
    }, [uploadsKey, autoPlay, playWhenReady]);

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
