import { useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Hand, RefreshCw, Target, Users } from 'lucide-react';
import { GamePlayModeBar, type PlayMode } from '../components/GamePlayModeBar.tsx';
import { MultiplayerRoomBar } from '../components/MultiplayerRoomBar.tsx';
import { usePlatform } from '../context/PlatformContext.tsx';
import { soundFx } from '../lib/sound.ts';
import { pickPoolBotShot } from '../shared/gameBots.ts';
import {
  createInitialPoolState,
  executePoolShot,
  isValidCuePosition,
  POOL_BALL_R,
  POOL_HEAD_STRING_X,
  POOL_POCKETS,
  POOL_RAIL,
  POOL_TABLE_H,
  POOL_TABLE_W,
  stepPoolBalls,
  type PoolBall,
  type PoolState,
} from '../shared/poolEngine.ts';

const BALL_COLORS: Record<number, string> = {
  0: '#f8fafc',
  1: '#facc15',
  2: '#2563eb',
  3: '#dc2626',
  4: '#7c3aed',
  5: '#ea580c',
  6: '#16a34a',
  7: '#7f1d1d',
  8: '#0f172a',
  9: '#facc15',
  10: '#2563eb',
  11: '#dc2626',
  12: '#7c3aed',
  13: '#ea580c',
  14: '#16a34a',
  15: '#7f1d1d',
};

export function PoolGame({ entryFee }: { entryFee: number }) {
  const { user, activeRoom, pendingInviteRoomCode, sendWs, showToast } = usePlatform();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const isPoolRoom = Boolean(activeRoom && activeRoom.gameId === 'pool');
  const room = isPoolRoom ? activeRoom! : null;

  const [mode, setMode] = useState<PlayMode>(() =>
    isPoolRoom || pendingInviteRoomCode ? 'online' : 'bot'
  );
  const [localPool, setLocalPool] = useState<PoolState>(() => createInitialPoolState());

  useEffect(() => {
    if (isPoolRoom || pendingInviteRoomCode) {
      setMode('online');
    }
  }, [isPoolRoom, pendingInviteRoomCode]);

  const pool: PoolState = useMemo(() => {
    if (mode === 'online' && room?.gameState && Array.isArray((room.gameState as Partial<PoolState>).balls)) {
      return room.gameState as unknown as PoolState;
    }
    return localPool;
  }, [mode, room, localPool]);

  const myPlayer = room?.players.find((p) => p.uid === user?.uid);
  const mySeat = myPlayer?.seat ?? 0;
  const controlSeat = mode === 'online' ? mySeat : mode === 'bot' ? 0 : pool.turnSeat;
  const isActive = mode === 'online' ? room?.status === 'active' : pool.winnerSeat === null;
  const isMyTurn =
    mode === 'online'
      ? Boolean(room?.status === 'active' && mySeat === pool.turnSeat && pool.winnerSeat === null)
      : mode === 'bot'
        ? pool.turnSeat === 0 && pool.winnerSeat === null
        : pool.winnerSeat === null;

  const [aimAngle, setAimAngle] = useState(0);
  const [shotPower, setShotPower] = useState(0.65);
  const [cuePlacement, setCuePlacement] = useState<{ x: number; y: number } | null>(null);
  const [placeMode, setPlaceMode] = useState(false);
  const [animatingShotId, setAnimatingShotId] = useState<string | null>(null);

  const animBallsRef = useRef<PoolBall[] | null>(null);
  const lastShotIdRef = useRef<string | null>(null);
  const isDraggingAimRef = useRef(false);
  const isDraggingCueRef = useRef(false);

  useEffect(() => {
    setCuePlacement(null);
    setPlaceMode(pool.ballInHand && isMyTurn && !pool.isBreakShot);
  }, [pool.shotCount, pool.ballInHand, pool.isBreakShot, isMyTurn]);

  useEffect(() => {
    const shot = pool.lastShot;
    if (!shot || shot.id === lastShotIdRef.current) return;
    lastShotIdRef.current = shot.id;
    setAnimatingShotId(shot.id);

    const speed = shot.power * 25;
    const sim: PoolBall[] = shot.preBalls.map((b) =>
      b.num === 0
        ? { ...b, vx: Math.cos(shot.angle) * speed, vy: Math.sin(shot.angle) * speed }
        : { ...b }
    );

    let raf = 0;
    const tick = () => {
      const res = stepPoolBalls(sim);
      if (res.pocketedNow.length > 0) {
        soundFx.playCoin();
      }
      animBallsRef.current = sim.map((b) => ({ ...b }));
      if (res.anyMoving) {
        raf = requestAnimationFrame(tick);
      } else {
        animBallsRef.current = null;
        setAnimatingShotId(null);
      }
    };
    soundFx.playClick();
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [pool.lastShot]);

  // Bot automated pool shot after previous shot animation ends
  useEffect(() => {
    if (mode !== 'bot' || localPool.winnerSeat !== null || localPool.turnSeat !== 1 || animatingShotId) {
      return;
    }
    const timer = setTimeout(() => {
      const shot = pickPoolBotShot(localPool, 1);
      const res = executePoolShot(
        localPool,
        1,
        shot.angle,
        shot.power,
        `pbot_${Date.now()}_${localPool.shotCount + 1}`,
        shot.cuePos
      );
      if (res.ok && res.state) {
        setLocalPool(res.state);
      }
    }, 650);
    return () => clearTimeout(timer);
  }, [mode, localPool, animatingShotId]);

  const effectiveCueBall = useMemo(() => {
    const serverCue = pool.balls.find((b) => b.num === 0) || { num: 0, x: 225, y: 240, vx: 0, vy: 0, pocketed: false };
    if (pool.ballInHand && cuePlacement && isMyTurn) {
      return { ...serverCue, x: cuePlacement.x, y: cuePlacement.y };
    }
    return serverCue;
  }, [pool.balls, pool.ballInHand, cuePlacement, isMyTurn]);

  const cuePosValid = isValidCuePosition(
    pool.balls,
    effectiveCueBall.x,
    effectiveCueBall.y,
    pool.isBreakShot
  );

  // Canvas drawing loop
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, POOL_TABLE_W, POOL_TABLE_H);

      // Mahogany wooden outer rails
      ctx.fillStyle = '#4c2411';
      ctx.fillRect(0, 0, POOL_TABLE_W, POOL_TABLE_H);
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, POOL_TABLE_W - 3, POOL_TABLE_H - 3);

      // Diamond rail sights
      ctx.fillStyle = '#fcd34d';
      for (const frac of [0.25, 0.5, 0.75]) {
        const dx = POOL_RAIL + (POOL_TABLE_W - POOL_RAIL * 2) * frac;
        if (frac !== 0.5) {
          ctx.beginPath();
          ctx.arc(dx, 20, 3, 0, Math.PI * 2);
          ctx.arc(dx, POOL_TABLE_H - 20, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Tournament Emerald Green Felt
      const grad = ctx.createRadialGradient(
        POOL_TABLE_W / 2,
        POOL_TABLE_H / 2,
        40,
        POOL_TABLE_W / 2,
        POOL_TABLE_H / 2,
        460
      );
      grad.addColorStop(0, '#0f764b');
      grad.addColorStop(1, '#064028');
      ctx.fillStyle = grad;
      ctx.fillRect(POOL_RAIL, POOL_RAIL, POOL_TABLE_W - POOL_RAIL * 2, POOL_TABLE_H - POOL_RAIL * 2);

      // Head string line & foot spot
      ctx.strokeStyle = 'rgba(236, 253, 245, 0.22)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(POOL_HEAD_STRING_X, POOL_RAIL);
      ctx.lineTo(POOL_HEAD_STRING_X, POOL_TABLE_H - POOL_RAIL);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(620, 240, 4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(236, 253, 245, 0.25)';
      ctx.fill();

      // 6 Pockets
      for (const p of POOL_POCKETS) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = '#05080f';
        ctx.fill();
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      // Draw Balls
      const ballsToDraw = animBallsRef.current || pool.balls;
      for (const rawBall of ballsToDraw) {
        const b = rawBall.num === 0 && !animBallsRef.current ? effectiveCueBall : rawBall;
        if (b.pocketed) continue;

        const baseColor = BALL_COLORS[b.num] || '#f8fafc';
        ctx.save();
        ctx.beginPath();
        ctx.arc(b.x, b.y, POOL_BALL_R, 0, Math.PI * 2);
        ctx.fillStyle = b.num >= 9 ? '#f8fafc' : baseColor;
        ctx.fill();

        if (b.num >= 9) {
          ctx.clip();
          ctx.fillStyle = baseColor;
          ctx.fillRect(b.x - POOL_BALL_R, b.y - POOL_BALL_R * 0.52, POOL_BALL_R * 2, POOL_BALL_R * 1.04);
        }
        ctx.restore();

        ctx.beginPath();
        ctx.arc(b.x, b.y, POOL_BALL_R, 0, Math.PI * 2);
        ctx.strokeStyle = b.num === 0 && pool.ballInHand && isMyTurn && !cuePosValid ? '#ef4444' : 'rgba(15, 23, 42, 0.55)';
        ctx.lineWidth = b.num === 0 && pool.ballInHand && isMyTurn ? 2.5 : 1.2;
        ctx.stroke();

        if (b.num > 0) {
          ctx.beginPath();
          ctx.arc(b.x, b.y, 5.2, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 7px JetBrains Mono, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(b.num), b.x, b.y + 0.5);
        }
      }

      // Aim guide line & wooden Cue Stick
      if (isMyTurn && !animatingShotId && !placeMode) {
        const cx = effectiveCueBall.x;
        const cy = effectiveCueBall.y;

        let hitDist = 260;
        const dx = Math.cos(aimAngle);
        const dy = Math.sin(aimAngle);
        for (let step = 8; step <= 700; step += 4) {
          const px = cx + dx * step;
          const py = cy + dy * step;
          if (
            px <= POOL_RAIL + POOL_BALL_R ||
            px >= POOL_TABLE_W - POOL_RAIL - POOL_BALL_R ||
            py <= POOL_RAIL + POOL_BALL_R ||
            py >= POOL_TABLE_H - POOL_RAIL - POOL_BALL_R
          ) {
            hitDist = step;
            break;
          }
          const hitObj = pool.balls.find(
            (ob) => ob.num !== 0 && !ob.pocketed && Math.hypot(ob.x - px, ob.y - py) <= POOL_BALL_R * 2
          );
          if (hitObj) {
            hitDist = step;
            break;
          }
        }

        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + dx * hitDist, cy + dy * hitDist);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx + dx * hitDist, cy + dy * hitDist, POOL_BALL_R, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
        ctx.stroke();
        ctx.restore();

        const pullBack = 18 + shotPower * 42;
        const stickLen = 220;
        const tipX = cx - dx * pullBack;
        const tipY = cy - dy * pullBack;
        const buttX = cx - dx * (pullBack + stickLen);
        const buttY = cy - dy * (pullBack + stickLen);

        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 6.5;
        ctx.beginPath();
        ctx.moveTo(buttX, buttY);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();

        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(tipX - dx * 24, tipY - dy * 24);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();

        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(tipX - dx * 5, tipY - dy * 5);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();
        ctx.restore();
      }

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [pool, effectiveCueBall, cuePosValid, aimAngle, shotPower, isMyTurn, animatingShotId, placeMode]);

  const toTablePoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 440, y: 240 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * POOL_TABLE_W,
      y: ((clientY - rect.top) / rect.height) * POOL_TABLE_H,
    };
  };

  const restartLocalPool = () => {
    lastShotIdRef.current = null;
    animBallsRef.current = null;
    setAnimatingShotId(null);
    setCuePlacement(null);
    setPlaceMode(false);
    setAimAngle(0);
    setLocalPool(createInitialPoolState());
    soundFx.playClick();
  };

  const handleModeChange = (next: PlayMode) => {
    setMode(next);
    if (next !== 'online') {
      restartLocalPool();
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode === 'online' && !room) {
      showToast('Create or join a Room Code to play online 8 Ball Pool.', 'info');
      return;
    }
    if (!isMyTurn || animatingShotId) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unsupported in WebView
    }
    const pt = toTablePoint(e.clientX, e.clientY);
    if (placeMode && pool.ballInHand) {
      isDraggingCueRef.current = true;
      setCuePlacement(pt);
      return;
    }
    isDraggingAimRef.current = true;
    setAimAngle(Math.atan2(pt.y - effectiveCueBall.y, pt.x - effectiveCueBall.x));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isMyTurn || animatingShotId) return;
    const pt = toTablePoint(e.clientX, e.clientY);
    if (placeMode && pool.ballInHand && isDraggingCueRef.current) {
      setCuePlacement(pt);
      return;
    }
    if (isDraggingAimRef.current) {
      setAimAngle(Math.atan2(pt.y - effectiveCueBall.y, pt.x - effectiveCueBall.x));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    isDraggingAimRef.current = false;
    isDraggingCueRef.current = false;
  };

  const handleShoot = () => {
    if (!isMyTurn || animatingShotId) return;
    if (!cuePosValid) {
      showToast('Place the cue ball cleanly before shooting.', 'error');
      return;
    }
    const cuePos = pool.ballInHand ? { x: effectiveCueBall.x, y: effectiveCueBall.y } : undefined;
    if (mode === 'online') {
      if (!room) return;
      sendWs('pool:shoot', {
        roomCode: room.roomCode,
        angle: aimAngle,
        power: shotPower,
        cuePos,
      });
    } else {
      const res = executePoolShot(
        localPool,
        controlSeat,
        aimAngle,
        shotPower,
        `plocal_${Date.now()}_${localPool.shotCount + 1}`,
        cuePos
      );
      if (res.ok && res.state) {
        setLocalPool(res.state);
      } else if (res.error) {
        showToast(res.error, 'error');
      }
    }
  };

  const solidsLeft = pool.balls.filter((b) => !b.pocketed && b.num >= 1 && b.num <= 7).length;
  const stripesLeft = pool.balls.filter((b) => !b.pocketed && b.num >= 9 && b.num <= 15).length;

  const seatLabels: [string, string] =
    mode === 'online'
      ? [
          `${room?.players[0]?.displayName || 'Seat 1'}${room?.players[0]?.uid === user?.uid ? ' (You)' : ''}`,
          `${room?.players[1]?.displayName || 'Seat 2'}${room?.players[1]?.uid === user?.uid ? ' (You)' : ''}`,
        ]
      : mode === 'bot'
        ? [`${user?.displayName || 'You'}`, 'Pool Bot (AI)']
        : ['Player 1', 'Player 2'];

  return (
    <div>
      <GamePlayModeBar
        mode={mode}
        onModeChange={handleModeChange}
        onRestartLocal={restartLocalPool}
        onlineLabel="2P Online (Room Code)"
        offlineLabel="2P Offline Pass & Play"
      />

      {mode === 'online' && (
        <MultiplayerRoomBar
          gameId="pool"
          entryFee={entryFee}
          playerCount={2}
          stakeOptions={[0, 25, 50, 100, 250, 500]}
          allowPractice={false}
          requireCoins={false}
        />
      )}

      <div className="space-y-4">
        <div className="rounded-2xl border border-emerald-900/60 bg-[#091c13] p-3.5 shadow-xl">
          <canvas
            ref={canvasRef}
            width={POOL_TABLE_W}
            height={POOL_TABLE_H}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="aspect-[11/6] w-full touch-none select-none cursor-crosshair rounded-xl"
          />

          {/* Cue Controls Bar */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-900/60 bg-[#05120c] px-4 py-3">
            <div className="flex flex-1 flex-wrap items-center gap-4">
              <div className="min-w-[180px] flex-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-emerald-300">Shot Power</span>
                  <span className="font-mono font-bold text-amber-300">{Math.round(shotPower * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1.0}
                  step={0.02}
                  value={shotPower}
                  disabled={!isMyTurn || Boolean(animatingShotId)}
                  onChange={(e) => setShotPower(Number(e.target.value))}
                  className="mt-1.5 w-full accent-emerald-400 disabled:opacity-40"
                />
              </div>

              {pool.ballInHand && isMyTurn && !animatingShotId && (
                <button
                  type="button"
                  onClick={() => setPlaceMode((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                    placeMode
                      ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                      : 'border-emerald-700 bg-[#091c13] text-emerald-300'
                  }`}
                >
                  <Hand className="h-3.5 w-3.5" />
                  {placeMode ? 'Done Placing Cue Ball' : 'Move Cue Ball (Ball-in-Hand)'}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {mode !== 'online' && pool.winnerSeat !== null && (
                <button
                  type="button"
                  onClick={restartLocalPool}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Play Again
                </button>
              )}
              <button
                type="button"
                disabled={!isMyTurn || Boolean(animatingShotId) || placeMode || !cuePosValid}
                onClick={handleShoot}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Target className="h-4 w-4" />
                Shoot ({Math.round(shotPower * 100)}%)
              </button>
            </div>
          </div>
        </div>

        {/* Table Status & Player Groups */}
        <div className="grid gap-4 md:grid-cols-3">
          {[0, 1].map((seatIdx) => {
            const grp = pool.seatGroups[seatIdx];
            const isTurn = isActive && pool.turnSeat === seatIdx && pool.winnerSeat === null;
            const rem = grp === 'solid' ? solidsLeft : grp === 'stripe' ? stripesLeft : 7;
            return (
              <div
                key={seatIdx}
                className={`rounded-xl border p-4 text-xs ${
                  isTurn ? 'border-emerald-400 bg-emerald-500/10' : 'border-emerald-900/60 bg-[#091c13]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                    <Users className="h-3.5 w-3.5 text-emerald-400" />
                    {seatLabels[seatIdx]}
                  </span>
                  {pool.winnerSeat === seatIdx && <Crown className="h-4 w-4 text-amber-300" />}
                </div>
                <p className="mt-1.5 font-mono text-amber-300">
                  {grp ? `${grp.toUpperCase()}S (${rem} left)` : 'Open Table'}
                </p>
              </div>
            );
          })}

          <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-4 text-xs">
            <p className="font-mono text-[11px] font-semibold text-emerald-400">
              {pool.winnerSeat !== null
                ? 'MATCH COMPLETE'
                : animatingShotId
                  ? 'SHOT IN MOTION'
                  : mode === 'offline'
                    ? `${pool.turnSeat === 0 ? 'PLAYER 1' : 'PLAYER 2'} TO AIM`
                    : isMyTurn
                      ? 'YOUR TURN TO AIM'
                      : mode === 'online' && room?.status === 'waiting'
                        ? 'WAITING FOR OPPONENT'
                        : mode === 'bot'
                          ? 'BOT AIMING'
                          : 'OPPONENT AIMING'}
            </p>
            <p className="mt-1.5 leading-relaxed text-slate-200">{pool.lastEvent}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
