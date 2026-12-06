import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { MultiplayerRoomBar } from '../components/MultiplayerRoomBar.tsx';
import { usePlatform } from '../context/PlatformContext.tsx';
import { computeDelta60, prepareCanvas2d } from '../lib/frameLoop.ts';
import { soundFx } from '../lib/sound.ts';
import type { SignedReceipt } from '../shared/types.ts';

interface Ball {
  num: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  pocketed: boolean;
}

const W = 560;
const H = 310;
const RAIL = 22;
const R = 9;
const POCKETS = [
  { x: RAIL + 6, y: RAIL + 6 },
  { x: W / 2, y: RAIL + 2 },
  { x: W - RAIL - 6, y: RAIL + 6 },
  { x: RAIL + 6, y: H - RAIL - 6 },
  { x: W / 2, y: H - RAIL - 2 },
  { x: W - RAIL - 6, y: H - RAIL - 6 },
];

const BALL_COLORS = [
  '#f8fafc', '#eab308', '#2563eb', '#dc2626', '#7c3aed', '#f97316', '#16a34a', '#991b1b',
  '#0f172a', '#eab308', '#2563eb', '#dc2626', '#7c3aed', '#f97316', '#16a34a', '#991b1b',
];

function rackBalls(): Ball[] {
  const balls: Ball[] = [{ num: 0, x: 145, y: H / 2, vx: 0, vy: 0, color: BALL_COLORS[0], pocketed: false }];
  let idx = 1;
  const startX = 375;
  const startY = H / 2;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col <= row; col++) {
      const x = startX + row * (R * 1.82);
      const y = startY + (col - row / 2) * (R * 2.08);
      const num = idx === 5 ? 8 : idx === 8 ? 5 : idx;
      balls.push({ num, x, y, vx: 0, vy: 0, color: BALL_COLORS[num], pocketed: false });
      idx++;
    }
  }
  return balls;
}

export function PoolGame({ entryFee }: { entryFee: number }) {
  const { user, activeRoom, apiFetch, applyServerReceipt } = usePlatform();
  const isOnline = Boolean(activeRoom && activeRoom.gameId === 'pool');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ballsRef = useRef<Ball[]>(rackBalls());
  const aimRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 145, y: H / 2 });
  const movingRef = useRef(false);

  const [pocketedNums, setPocketedNums] = useState<number[]>([]);
  const [shots, setShots] = useState(0);
  const [status, setStatus] = useState('Click and drag back from the white cue ball to aim and shoot.');

  const envRef = useRef({
    user,
    isOnline,
    entryFee,
    shots,
    activeRoom,
    apiFetch,
    applyServerReceipt,
  });
  envRef.current = { user, isOnline, entryFee, shots, activeRoom, apiFetch, applyServerReceipt };

  const resetTable = useCallback(() => {
    ballsRef.current = rackBalls();
    movingRef.current = false;
    setPocketedNums([]);
    setShots(0);
    setStatus('8 Ball Pool racked. Break shot ready!');
  }, []);

  useEffect(() => {
    let raf = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = computeDelta60(now, lastTime);
      lastTime = now;

      const env = envRef.current;
      const balls = ballsRef.current;
      let moving = false;

      const SUBSTEPS = 2;
      const subDt = dt / SUBSTEPS;
      const friction = Math.pow(0.978, subDt);

      for (let s = 0; s < SUBSTEPS; s++) {
        for (const b of balls) {
          if (b.pocketed) continue;
          b.x += b.vx * subDt;
          b.y += b.vy * subDt;
          b.vx *= friction;
          b.vy *= friction;

          if (Math.hypot(b.vx, b.vy) < 0.14) {
            b.vx = 0;
            b.vy = 0;
          } else {
            moving = true;
          }

          if (b.x - R < RAIL) {
            b.x = RAIL + R;
            b.vx = Math.abs(b.vx) * 0.87;
          } else if (b.x + R > W - RAIL) {
            b.x = W - RAIL - R;
            b.vx = -Math.abs(b.vx) * 0.87;
          }
          if (b.y - R < RAIL) {
            b.y = RAIL + R;
            b.vy = Math.abs(b.vy) * 0.87;
          } else if (b.y + R > H - RAIL) {
            b.y = H - RAIL - R;
            b.vy = -Math.abs(b.vy) * 0.87;
          }

          for (const pk of POCKETS) {
            if (Math.hypot(b.x - pk.x, b.y - pk.y) < 15.5) {
              b.pocketed = true;
              b.vx = 0;
              b.vy = 0;
              soundFx.playCapture();
              if (b.num === 0) {
                setStatus('Scratch foul! Cue ball returned to head spot.');
                setTimeout(() => {
                  b.pocketed = false;
                  b.x = 145;
                  b.y = H / 2;
                }, 150);
              } else {
                setPocketedNums((prev) => (prev.includes(b.num) ? prev : [...prev, b.num]));
                if (b.num === 8) {
                  const solidsLeft = balls.some((x) => x.num >= 1 && x.num <= 7 && !x.pocketed);
                  const won = !solidsLeft;
                  setStatus(won ? '8-Ball pocketed legally! Rack Cleared!' : 'Early 8-Ball foul! Rack reset to play again.');
                  if (env.user) {
                    void env
                      .apiFetch<{ receipt: SignedReceipt }>('/api/match/settle', {
                        method: 'POST',
                        body: JSON.stringify({
                          gameId: 'pool',
                          won,
                          entryFee: env.isOnline ? env.entryFee : 0,
                          summary: won ? `Cleared 8 Ball Pool in ${env.shots} shots` : 'Early 8-Ball scratch',
                        }),
                      })
                      .then((res) =>
                        env.applyServerReceipt(
                          res.receipt,
                          env.isOnline ? 'multiplayer' : 'practice',
                          env.activeRoom?.roomCode || 'PRACTICE'
                        )
                      )
                      .catch(() => {});
                  }
                }
              }
              break;
            }
          }
        }

        for (let i = 0; i < balls.length; i++) {
          const a = balls[i];
          if (a.pocketed) continue;
          for (let j = i + 1; j < balls.length; j++) {
            const b = balls[j];
            if (b.pocketed) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 0 && dist < R * 2) {
              const nx = dx / dist;
              const ny = dy / dist;
              const overlap = R * 2 - dist;
              a.x -= nx * (overlap / 2);
              a.y -= ny * (overlap / 2);
              b.x += nx * (overlap / 2);
              b.y += ny * (overlap / 2);
              const dvx = a.vx - b.vx;
              const dvy = a.vy - b.vy;
              const impact = dvx * nx + dvy * ny;
              if (impact > 0) {
                a.vx -= impact * nx * 0.945;
                a.vy -= impact * ny * 0.945;
                b.vx += impact * nx * 0.945;
                b.vy += impact * ny * 0.945;
              }
            }
          }
        }
      }

      movingRef.current = moving;

      const ctx = prepareCanvas2d(canvasRef.current, W, H, true);
      if (ctx) {
        ctx.fillStyle = '#451a03';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#064e3b';
        ctx.fillRect(RAIL, RAIL, W - RAIL * 2, H - RAIL * 2);

        ctx.strokeStyle = 'rgba(16, 185, 129, 0.32)';
        ctx.lineWidth = 2;
        ctx.strokeRect(RAIL, RAIL, W - RAIL * 2, H - RAIL * 2);

        ctx.fillStyle = '#fbbf24';
        for (const dx of [W * 0.25, W * 0.5, W * 0.75]) {
          ctx.beginPath();
          ctx.arc(dx, RAIL / 2, 2, 0, Math.PI * 2);
          ctx.arc(dx, H - RAIL / 2, 2, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(145, RAIL);
        ctx.lineTo(145, H - RAIL);
        ctx.stroke();

        for (const pk of POCKETS) {
          ctx.fillStyle = '#020617';
          ctx.beginPath();
          ctx.arc(pk.x, pk.y, 14, 0, Math.PI * 2);
          ctx.fill();
        }

        const cue = balls[0];
        if (aimRef.current.active && !cue.pocketed && !movingRef.current) {
          const dx = cue.x - aimRef.current.x;
          const dy = cue.y - aimRef.current.y;
          const aimX = cue.x + dx * 2.5;
          const aimY = cue.y + dy * 2.5;

          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(cue.x, cue.y);
          ctx.lineTo(aimX, aimY);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(aimX, aimY, R, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(cue.x - dx * 0.2, cue.y - dy * 0.2);
          ctx.lineTo(aimRef.current.x, aimRef.current.y);
          ctx.stroke();
          ctx.lineCap = 'butt';
        }

        for (const b of balls) {
          if (b.pocketed) continue;
          ctx.fillStyle = 'rgba(0,0,0,0.28)';
          ctx.beginPath();
          ctx.arc(b.x + 1.4, b.y + 1.8, R, 0, Math.PI * 2);
          ctx.fill();

          ctx.beginPath();
          ctx.arc(b.x, b.y, R, 0, Math.PI * 2);
          ctx.fillStyle = b.color;
          ctx.fill();

          if (b.num >= 9) {
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(b.x - R + 2, b.y - 3, (R - 2) * 2, 6);
          }

          ctx.fillStyle = 'rgba(255,255,255,0.28)';
          ctx.beginPath();
          ctx.arc(b.x - R * 0.32, b.y - R * 0.32, R * 0.28, 0, Math.PI * 2);
          ctx.fill();

          if (b.num > 0) {
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(b.x, b.y, 4.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#0f172a';
            ctx.font = 'bold 6.5px monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(b.num), b.x, b.y + 0.5);
          }
        }
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const toCanvas = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: ((clientX - rect.left) / rect.width) * W,
      y: ((clientY - rect.top) / rect.height) * H,
    };
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (movingRef.current) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const pos = toCanvas(e.clientX, e.clientY);
    aimRef.current = { active: true, x: pos.x, y: pos.y };
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!aimRef.current.active) return;
    const pos = toCanvas(e.clientX, e.clientY);
    aimRef.current.x = pos.x;
    aimRef.current.y = pos.y;
  };

  const onUp = () => {
    if (!aimRef.current.active) return;
    aimRef.current.active = false;
    const cue = ballsRef.current[0];
    if (cue.pocketed) return;
    const dx = cue.x - aimRef.current.x;
    const dy = cue.y - aimRef.current.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 6) return;
    const power = Math.min(25, dist * 0.34);
    cue.vx = (dx / dist) * power;
    cue.vy = (dy / dist) * power;
    movingRef.current = true;
    setShots((s) => s + 1);
    soundFx.playMove();
  };

  return (
    <div>
      <MultiplayerRoomBar gameId="pool" entryFee={entryFee} onPracticeStart={resetTable} />

      <div className="space-y-4 rounded-xl border border-slate-800 bg-[#0b1128] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-semibold text-white">8 Ball Pool Arena</h3>
            <p className="text-xs text-slate-300">{status}</p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="font-mono text-sky-400">Shots: {shots}</span>
            <span className="font-mono text-amber-300">Pocketed: {pocketedNums.length}/15</span>
            <button
              type="button"
              onClick={resetTable}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 font-medium text-slate-200 hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Re-Rack
            </button>
          </div>
        </div>

        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          className="mx-auto aspect-[560/310] w-full max-w-[680px] touch-none rounded-lg"
        />

        {pocketedNums.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>Pocketed Balls:</span>
            {pocketedNums.map((n) => (
              <span
                key={n}
                className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-800 font-mono font-bold text-slate-100"
              >
                {n}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
