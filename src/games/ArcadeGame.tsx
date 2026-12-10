import { useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext.tsx';
import { computeDelta60, prepareCanvas2d } from '../lib/frameLoop.ts';
import { soundFx } from '../lib/sound.ts';
import type { SignedReceipt } from '../shared/types.ts';

const CW = 540;
const CH = 360;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

export function ArcadeGame({ entryFee }: { entryFee: number }) {
  const { user, deductEntryCoins, apiFetch, applyServerReceipt, showToast } = usePlatform();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sessionRef = useRef<string | null>(null);
  const runningRef = useRef(false);
  const paddleXRef = useRef(CW / 2 - 46);
  const targetPaddleXRef = useRef<number | null>(null);
  const keysRef = useRef<{ left: boolean; right: boolean }>({ left: false, right: false });

  const [playing, setPlaying] = useState(false);
  const [score, setScore] = useState(0);
  const [bricksLeft, setBricksLeft] = useState(32);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keysRef.current.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keysRef.current.right = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keysRef.current.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keysRef.current.right = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  const startArcade = async () => {
    if (!user) {
      showToast('Sign in with Google to enter Neon Breaker Arcade.', 'error');
      return;
    }
    const ok = await deductEntryCoins(entryFee, 'arcade', 'game_entry', 'Neon Breaker Arcade Entry');
    if (!ok) return;
    try {
      const res = await apiFetch<{ sessionId: string }>('/api/arcade/start', {
        method: 'POST',
        body: JSON.stringify({ entryFee }),
      });
      sessionRef.current = res.sessionId;
      runningRef.current = true;
      setScore(0);
      setBricksLeft(32);
      setPlaying(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not start arcade session', 'error');
    }
  };

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let lastTime = performance.now();

    let bx = CW / 2;
    let by = CH - 52;
    let vx = 3.6;
    let vy = -4.0;
    const paddleW = 92;
    const paddleH = 11;
    let localScore = 0;
    let cleared = 0;
    const particles: Particle[] = [];
    const trail: Array<{ x: number; y: number }> = [];

    const bricks: Array<{ x: number; y: number; w: number; h: number; alive: boolean; color: string }> = [];
    const palette = ['#10b981', '#34d399', '#fbbf24', '#22c55e'];
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 8; col++) {
        bricks.push({
          x: 24 + col * 62,
          y: 34 + row * 24,
          w: 54,
          h: 15,
          alive: true,
          color: palette[row],
        });
      }
    }

    const spawnBurst = (x: number, y: number, color: string) => {
      for (let i = 0; i < 8; i++) {
        const angle = (Math.PI * 2 * i) / 8 + Math.random() * 0.4;
        const speed = 1.6 + Math.random() * 2.4;
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 1,
          color,
        });
      }
    };

    const finishGame = () => {
      if (!runningRef.current) return;
      runningRef.current = false;
      setPlaying(false);
      const sid = sessionRef.current;
      sessionRef.current = null;
      if (sid && user) {
        void apiFetch<{ ok: boolean; receipt: SignedReceipt }>('/api/arcade/submit', {
          method: 'POST',
          body: JSON.stringify({ sessionId: sid, score: localScore, bricksCleared: cleared }),
        })
          .then((res) => applyServerReceipt(res.receipt, 'practice', 'NEON_BREAKER'))
          .catch((err) => showToast(err instanceof Error ? err.message : 'Verification error', 'error'));
      }
    };

    const step = (now: number) => {
      if (!runningRef.current) return;
      const dt = computeDelta60(now, lastTime);
      lastTime = now;

      // Sub-frame smooth paddle tracking at 120Hz+
      if (keysRef.current.left) {
        targetPaddleXRef.current = null;
        paddleXRef.current = Math.max(8, paddleXRef.current - 7.8 * dt);
      }
      if (keysRef.current.right) {
        targetPaddleXRef.current = null;
        paddleXRef.current = Math.min(CW - paddleW - 8, paddleXRef.current + 7.8 * dt);
      }
      if (targetPaddleXRef.current !== null) {
        const alpha = 1 - Math.pow(0.42, dt);
        paddleXRef.current += (targetPaddleXRef.current - paddleXRef.current) * alpha;
      }

      const SUBSTEPS = 2;
      const subDt = dt / SUBSTEPS;

      for (let s = 0; s < SUBSTEPS; s++) {
        bx += vx * subDt;
        by += vy * subDt;

        if (bx < 8) {
          bx = 8;
          vx = Math.abs(vx);
        } else if (bx > CW - 8) {
          bx = CW - 8;
          vx = -Math.abs(vx);
        }
        if (by < 8) {
          by = 8;
          vy = Math.abs(vy);
        }

        // Paddle bounce
        const px = paddleXRef.current;
        if (by > CH - 34 && by < CH - 20 && bx >= px - 4 && bx <= px + paddleW + 4 && vy > 0) {
          const hitPos = (bx - (px + paddleW / 2)) / (paddleW / 2);
          vx = hitPos * 5.4;
          vy = -Math.min(7.2, Math.abs(vy) * 1.015);
          spawnBurst(bx, CH - 28, '#10b981');
          soundFx.playClick();
        }

        // Bricks
        for (const b of bricks) {
          if (!b.alive) continue;
          if (bx + 6 > b.x && bx - 6 < b.x + b.w && by + 6 > b.y && by - 6 < b.y + b.h) {
            b.alive = false;
            vy = -vy;
            localScore += 30;
            cleared += 1;
            setScore(localScore);
            setBricksLeft(32 - cleared);
            spawnBurst(b.x + b.w / 2, b.y + b.h / 2, b.color);
            soundFx.playCoin();
            if (cleared === 32) {
              finishGame();
              return;
            }
            break;
          }
        }

        if (by > CH + 12) {
          finishGame();
          return;
        }
      }

      // Smooth motion trail & particles calibrated for 120Hz+
      trail.push({ x: bx, y: by });
      if (trail.length > 10) trail.shift();
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= 0.045 * dt;
        if (p.life <= 0) particles.splice(i, 1);
      }

      const ctx = prepareCanvas2d(canvasRef.current, CW, CH, true);
      if (ctx) {
        ctx.fillStyle = '#05150d';
        ctx.fillRect(0, 0, CW, CH);

        for (const b of bricks) {
          if (!b.alive) continue;
          ctx.fillStyle = b.color;
          ctx.fillRect(b.x, b.y, b.w, b.h);
          ctx.fillStyle = 'rgba(255,255,255,0.2)';
          ctx.fillRect(b.x, b.y, b.w, 3);
        }

        for (const p of particles) {
          ctx.globalAlpha = Math.max(0, p.life);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        for (let i = 0; i < trail.length; i++) {
          ctx.globalAlpha = ((i + 1) / trail.length) * 0.22;
          ctx.fillStyle = '#34d399';
          ctx.beginPath();
          ctx.arc(trail[i].x, trail[i].y, 5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.roundRect(paddleXRef.current, CH - 28, paddleW, paddleH, 5);
        ctx.fill();

        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(bx, by, 7, 0, Math.PI * 2);
        ctx.fill();
      }

      raf = requestAnimationFrame(step);
    };

    raf = requestAnimationFrame(step);
    return () => {
      runningRef.current = false;
      cancelAnimationFrame(raf);
    };
  }, [playing, user, apiFetch, applyServerReceipt, showToast]);

  const movePaddle = (clientX: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = ((clientX - rect.left) / rect.width) * CW - 46;
    targetPaddleXRef.current = Math.max(8, Math.min(CW - 100, x));
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4 rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold text-white">Neon Breaker Arcade</h3>
          <p className="text-xs text-slate-400">
            Pointer, touch, or Arrow / A-D keys · Clear 15+ bricks (450+ pts) for coin reward
          </p>
        </div>
        <div className="flex items-center gap-4 font-mono text-xs">
          <span className="text-amber-300">Score: {score}</span>
          <span className="text-emerald-400">Bricks: {bricksLeft}</span>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-emerald-900/60 bg-[#05120c]">
        <canvas
          ref={canvasRef}
          width={CW}
          height={CH}
          onPointerMove={(e) => movePaddle(e.clientX)}
          className="mx-auto aspect-[540/360] w-full max-w-[540px] touch-none"
        />
        {!playing && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#04110b]/85 p-6 text-center">
            <p className="font-display text-xl font-bold text-white">
              {score > 0 ? `Final Score: ${score} pts` : 'Ready to Launch'}
            </p>
            <button
              type="button"
              onClick={startArcade}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
            >
              <Play className="h-4 w-4" /> Start Game ({entryFee} Coins)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
