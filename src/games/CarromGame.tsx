import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { MultiplayerRoomBar } from '../components/MultiplayerRoomBar.tsx';
import { usePlatform } from '../context/PlatformContext.tsx';
import { computeDelta60, prepareCanvas2d } from '../lib/frameLoop.ts';
import { soundFx } from '../lib/sound.ts';
import type { SignedReceipt } from '../shared/types.ts';

interface Puck {
  id: string;
  kind: 'white' | 'black' | 'queen' | 'striker';
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  pocketed: boolean;
}

const BOARD_SIZE = 460;
const MARGIN = 28;
const POCKETS = [
  { x: MARGIN + 14, y: MARGIN + 14 },
  { x: BOARD_SIZE - MARGIN - 14, y: MARGIN + 14 },
  { x: MARGIN + 14, y: BOARD_SIZE - MARGIN - 14 },
  { x: BOARD_SIZE - MARGIN - 14, y: BOARD_SIZE - MARGIN - 14 },
];

function createInitialPucks(): Puck[] {
  const cx = BOARD_SIZE / 2;
  const cy = BOARD_SIZE / 2;
  const pucks: Puck[] = [{ id: 'queen', kind: 'queen', x: cx, y: cy, vx: 0, vy: 0, r: 10.5, pocketed: false }];

  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    pucks.push({
      id: `in_${i}`,
      kind: i % 2 === 0 ? 'white' : 'black',
      x: cx + Math.cos(a) * 23,
      y: cy + Math.sin(a) * 23,
      vx: 0,
      vy: 0,
      r: 10.5,
      pocketed: false,
    });
  }
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    pucks.push({
      id: `out_${i}`,
      kind: i % 2 === 0 ? 'white' : 'black',
      x: cx + Math.cos(a) * 45,
      y: cy + Math.sin(a) * 45,
      vx: 0,
      vy: 0,
      r: 10.5,
      pocketed: false,
    });
  }
  pucks.push({ id: 'striker', kind: 'striker', x: cx, y: BOARD_SIZE - 78, vx: 0, vy: 0, r: 14, pocketed: false });
  return pucks;
}

export function CarromGame({ entryFee }: { entryFee: number }) {
  const { user, activeRoom, sendWs, apiFetch, applyServerReceipt } = usePlatform();
  const isOnline = Boolean(activeRoom && activeRoom.gameId === 'carrom');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pucksRef = useRef<Puck[]>(createInitialPucks());
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });
  const movingRef = useRef(false);
  const scoresRef = useRef({ p1: 0, p2: 0 });

  const [strikerX, setStrikerX] = useState(BOARD_SIZE / 2);
  const [scores, setScores] = useState({ p1: 0, p2: 0 });
  const [turn, setTurn] = useState<0 | 1>(0);
  const [queenOwner, setQueenOwner] = useState<string>('Unclaimed');
  const [statusText, setStatusText] = useState('Position striker along baseline, then drag back on striker to shoot.');
  const [winner, setWinner] = useState<string | null>(null);

  const envRef = useRef({
    turn: 0 as 0 | 1,
    isOnline,
    activeRoom,
    entryFee,
    user,
    apiFetch,
    applyServerReceipt,
    sendWs,
  });
  envRef.current = { turn, isOnline, activeRoom, entryFee, user, apiFetch, applyServerReceipt, sendWs };

  const resetBoard = useCallback(() => {
    pucksRef.current = createInitialPucks();
    movingRef.current = false;
    scoresRef.current = { p1: 0, p2: 0 };
    setStrikerX(BOARD_SIZE / 2);
    setScores({ p1: 0, p2: 0 });
    setTurn(0);
    setQueenOwner('Unclaimed');
    setWinner(null);
    setStatusText('Fresh Carrom board ready. Your strike!');
  }, []);

  useEffect(() => {
    if (!isOnline || !activeRoom?.gameState?.pucks) return;
    const gs = activeRoom.gameState as {
      pucks?: Puck[];
      scores?: { p1: number; p2: number };
      statusText?: string;
    };
    if (gs.pucks) pucksRef.current = gs.pucks;
    if (gs.scores) {
      scoresRef.current = gs.scores;
      setScores(gs.scores);
    }
    if (gs.statusText) setStatusText(gs.statusText);
    setTurn(activeRoom.turnSeat === 0 ? 0 : 1);
  }, [isOnline, activeRoom]);

  useEffect(() => {
    if (movingRef.current) return;
    const striker = pucksRef.current.find((p) => p.kind === 'striker');
    if (striker) {
      striker.x = strikerX;
      striker.y = turn === 0 ? BOARD_SIZE - 78 : 78;
      striker.pocketed = false;
    }
  }, [strikerX, turn]);

  // Persistent uninterrupted 120Hz+ rAF physics + HiDPI desynchronized render loop
  useEffect(() => {
    let raf = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = computeDelta60(now, lastTime);
      lastTime = now;

      const env = envRef.current;
      const pucks = pucksRef.current;
      let anyMoving = false;
      const pocketedThisFrame: Puck[] = [];

      const SUBSTEPS = 2;
      const subDt = dt / SUBSTEPS;
      const friction = Math.pow(0.976, subDt);

      for (let s = 0; s < SUBSTEPS; s++) {
        for (const p of pucks) {
          if (p.pocketed) continue;
          p.x += p.vx * subDt;
          p.y += p.vy * subDt;
          p.vx *= friction;
          p.vy *= friction;

          if (Math.hypot(p.vx, p.vy) < 0.14) {
            p.vx = 0;
            p.vy = 0;
          } else {
            anyMoving = true;
          }

          if (p.x - p.r < MARGIN) {
            p.x = MARGIN + p.r;
            p.vx = Math.abs(p.vx) * 0.86;
          } else if (p.x + p.r > BOARD_SIZE - MARGIN) {
            p.x = BOARD_SIZE - MARGIN - p.r;
            p.vx = -Math.abs(p.vx) * 0.86;
          }
          if (p.y - p.r < MARGIN) {
            p.y = MARGIN + p.r;
            p.vy = Math.abs(p.vy) * 0.86;
          } else if (p.y + p.r > BOARD_SIZE - MARGIN) {
            p.y = BOARD_SIZE - MARGIN - p.r;
            p.vy = -Math.abs(p.vy) * 0.86;
          }

          for (const pk of POCKETS) {
            if (Math.hypot(p.x - pk.x, p.y - pk.y) < 17) {
              p.pocketed = true;
              p.vx = 0;
              p.vy = 0;
              pocketedThisFrame.push(p);
              break;
            }
          }
        }

        for (let i = 0; i < pucks.length; i++) {
          const a = pucks[i];
          if (a.pocketed) continue;
          for (let j = i + 1; j < pucks.length; j++) {
            const b = pucks[j];
            if (b.pocketed) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.hypot(dx, dy);
            const minDist = a.r + b.r;
            if (dist > 0 && dist < minDist) {
              const nx = dx / dist;
              const ny = dy / dist;
              const overlap = minDist - dist;
              a.x -= nx * (overlap / 2);
              a.y -= ny * (overlap / 2);
              b.x += nx * (overlap / 2);
              b.y += ny * (overlap / 2);

              const dvx = a.vx - b.vx;
              const dvy = a.vy - b.vy;
              const impact = dvx * nx + dvy * ny;
              if (impact > 0) {
                a.vx -= impact * nx * 0.93;
                a.vy -= impact * ny * 0.93;
                b.vx += impact * nx * 0.93;
                b.vy += impact * ny * 0.93;
              }
            }
          }
        }
      }

      if (pocketedThisFrame.length > 0) {
        soundFx.playCapture();
        let d1 = 0;
        let d2 = 0;
        for (const pk of pocketedThisFrame) {
          if (pk.kind === 'white') d1 += 10;
          else if (pk.kind === 'black') d2 += 10;
          else if (pk.kind === 'queen') {
            if (env.turn === 0) d1 += 50;
            else d2 += 50;
            setQueenOwner(env.turn === 0 ? 'Player 1 (+50)' : 'Opponent (+50)');
          } else if (pk.kind === 'striker') {
            if (env.turn === 0) d1 -= 10;
            else d2 -= 10;
          }
        }
        const nextScores = {
          p1: Math.max(0, scoresRef.current.p1 + d1),
          p2: Math.max(0, scoresRef.current.p2 + d2),
        };
        scoresRef.current = nextScores;
        setScores(nextScores);
      }

      if (movingRef.current && !anyMoving) {
        movingRef.current = false;
        const striker = pucks.find((p) => p.kind === 'striker');
        if (striker) {
          striker.pocketed = false;
          striker.x = BOARD_SIZE / 2;
          striker.y = env.turn === 0 ? 78 : BOARD_SIZE - 78;
        }
        const remainingCoins = pucks.filter((p) => (p.kind === 'white' || p.kind === 'black') && !p.pocketed);
        if (remainingCoins.length === 0) {
          setWinner('Match Complete');
          const finalScores = scoresRef.current;
          if (env.user) {
            void env
              .apiFetch<{ receipt: SignedReceipt }>('/api/match/settle', {
                method: 'POST',
                body: JSON.stringify({
                  gameId: 'carrom',
                  won: finalScores.p1 >= finalScores.p2,
                  entryFee: env.isOnline ? env.entryFee : 0,
                  summary: `Carrom Striker finished (${finalScores.p1} - ${finalScores.p2})`,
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
        } else {
          const nextT = env.turn === 0 ? 1 : 0;
          setTurn(nextT);
          setStatusText(nextT === 0 ? 'Your turn to strike!' : env.isOnline ? 'Opponent turn' : 'Arena Bot aiming...');
          if (env.isOnline && env.activeRoom) {
            env.sendWs('room:sync_state', {
              roomCode: env.activeRoom.roomCode,
              nextTurnSeat: nextT,
              gameState: { pucks: pucksRef.current, scores: scoresRef.current, statusText: 'Shot resolved' },
            });
          }
        }
      }

      const ctx = prepareCanvas2d(canvasRef.current, BOARD_SIZE, BOARD_SIZE, true);
      if (ctx) {
        ctx.fillStyle = '#3e2723';
        ctx.fillRect(0, 0, BOARD_SIZE, BOARD_SIZE);
        ctx.strokeStyle = '#5d4037';
        ctx.lineWidth = 2;
        ctx.strokeRect(4, 4, BOARD_SIZE - 8, BOARD_SIZE - 8);

        ctx.fillStyle = '#ecd8b1';
        ctx.fillRect(MARGIN, MARGIN, BOARD_SIZE - MARGIN * 2, BOARD_SIZE - MARGIN * 2);

        ctx.strokeStyle = '#991b1b';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(BOARD_SIZE / 2, BOARD_SIZE / 2, 54, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(BOARD_SIZE / 2, BOARD_SIZE / 2, 16, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = '#7c2d12';
        ctx.strokeRect(86, 70, BOARD_SIZE - 172, 16);
        ctx.strokeRect(86, BOARD_SIZE - 86, BOARD_SIZE - 172, 16);

        for (const pk of POCKETS) {
          ctx.fillStyle = '#1e293b';
          ctx.beginPath();
          ctx.arc(pk.x, pk.y, 19, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#060918';
          ctx.beginPath();
          ctx.arc(pk.x, pk.y, 16.5, 0, Math.PI * 2);
          ctx.fill();
        }

        const striker = pucks.find((p) => p.kind === 'striker');
        if (dragRef.current.active && striker && !movingRef.current) {
          const dx = striker.x - dragRef.current.x;
          const dy = striker.y - dragRef.current.y;
          const pullDist = Math.hypot(dx, dy);
          const powerPct = Math.min(1, pullDist / 72);

          ctx.strokeStyle = `rgba(56, 189, 248, ${0.4 + powerPct * 0.5})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(striker.x, striker.y, striker.r + 6 + powerPct * 10, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = '#0284c7';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(striker.x, striker.y);
          ctx.lineTo(striker.x + dx * 2.1, striker.y + dy * 2.1);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        for (const p of pucks) {
          if (p.pocketed) continue;
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.beginPath();
          ctx.arc(p.x + 1.5, p.y + 2, p.r, 0, Math.PI * 2);
          ctx.fill();

          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fillStyle =
            p.kind === 'white'
              ? '#f8fafc'
              : p.kind === 'black'
                ? '#1e293b'
                : p.kind === 'queen'
                  ? '#dc2626'
                  : '#f59e0b';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = p.kind === 'striker' ? '#38bdf8' : '#475569';
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 0.52, 0, Math.PI * 2);
          ctx.lineWidth = 1;
          ctx.strokeStyle =
            p.kind === 'white'
              ? 'rgba(148,163,184,0.65)'
              : p.kind === 'striker'
                ? 'rgba(255,255,255,0.6)'
                : 'rgba(255,255,255,0.25)';
          ctx.stroke();
        }
      }

      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Bot strike in practice mode
  useEffect(() => {
    if (isOnline || winner || turn !== 1 || movingRef.current) return;
    const timer = setTimeout(() => {
      const striker = pucksRef.current.find((p) => p.kind === 'striker');
      const target = pucksRef.current.find((p) => (p.kind === 'black' || p.kind === 'white') && !p.pocketed);
      if (!striker || !target) return;
      striker.x = BOARD_SIZE / 2 + (Math.random() * 80 - 40);
      striker.y = 78;
      const dx = target.x - striker.x;
      const dy = target.y - striker.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const power = 16 + Math.random() * 5;
      striker.vx = (dx / len) * power;
      striker.vy = (dy / len) * power;
      movingRef.current = true;
      soundFx.playMove();
    }, 240);
    return () => clearTimeout(timer);
  }, [isOnline, winner, turn]);

  const getPointerPos = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: ((clientX - rect.left) / rect.width) * BOARD_SIZE,
      y: ((clientY - rect.top) / rect.height) * BOARD_SIZE,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (movingRef.current || winner) return;
    if (!isOnline && turn !== 0) return;
    const pos = getPointerPos(e.clientX, e.clientY);
    const striker = pucksRef.current.find((p) => p.kind === 'striker');
    if (striker && Math.hypot(pos.x - striker.x, pos.y - striker.y) < 38) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      dragRef.current = { active: true, x: pos.x, y: pos.y };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const pos = getPointerPos(e.clientX, e.clientY);
    dragRef.current.x = pos.x;
    dragRef.current.y = pos.y;
  };

  const handlePointerUp = () => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    const striker = pucksRef.current.find((p) => p.kind === 'striker');
    if (!striker) return;
    const dx = striker.x - dragRef.current.x;
    const dy = striker.y - dragRef.current.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 8) return;
    const scale = Math.min(25, dist * 0.35) / dist;
    striker.vx = dx * scale;
    striker.vy = dy * scale;
    movingRef.current = true;
    soundFx.playMove();
  };

  return (
    <div>
      <MultiplayerRoomBar gameId="carrom" entryFee={entryFee} onPracticeStart={resetBoard} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,480px)_1fr]">
        <div className="rounded-xl border border-slate-800 bg-[#0b1128] p-3">
          <canvas
            ref={canvasRef}
            width={BOARD_SIZE}
            height={BOARD_SIZE}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="mx-auto aspect-square w-full max-w-[460px] touch-none rounded-lg"
          />
          <div className="mt-3 px-2">
            <label className="flex items-center justify-between text-xs text-slate-400">
              <span>Striker Baseline Position</span>
              <span className="font-mono text-sky-400">{Math.round(strikerX)}px</span>
            </label>
            <input
              type="range"
              min={105}
              max={BOARD_SIZE - 105}
              value={strikerX}
              onChange={(e) => setStrikerX(Number(e.target.value))}
              className="mt-1.5 w-full accent-sky-400"
            />
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-[#0d142f] p-5">
          <div>
            <h3 className="font-display text-lg font-semibold text-white">Carrom Striker Arena</h3>
            <p className="mt-1.5 text-sm text-slate-300">{statusText}</p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-slate-800 bg-[#080d22] p-3">
                <p className="text-xs text-slate-400">Your Score (White)</p>
                <p className="mt-1 font-mono text-2xl font-bold text-white">{scores.p1}</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#080d22] p-3">
                <p className="text-xs text-slate-400">Opponent (Black)</p>
                <p className="mt-1 font-mono text-2xl font-bold text-amber-300">{scores.p2}</p>
              </div>
            </div>
            <div className="mt-3 rounded-lg border border-slate-800 bg-[#080d22] px-3 py-2 text-xs text-slate-300">
              Red Queen Status: <span className="font-semibold text-rose-400">{queenOwner}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={resetBoard}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset Carrom Board
          </button>
        </div>
      </div>
    </div>
  );
}
