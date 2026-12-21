import { useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Crosshair, RefreshCw, RotateCw, Users } from 'lucide-react';
import { GamePlayModeBar, type PlayMode } from '../components/GamePlayModeBar.tsx';
import { MultiplayerRoomBar } from '../components/MultiplayerRoomBar.tsx';
import { usePlatform } from '../context/PlatformContext.tsx';
import { soundFx } from '../lib/sound.ts';
import {
  CARROM_BASELINE_MAX_X,
  CARROM_BASELINE_MIN_X,
  CARROM_BOARD_SIZE,
  CARROM_COIN_R,
  CARROM_POCKETS,
  CARROM_POCKET_R,
  CARROM_STRIKER_R,
  CARROM_WALL,
  createCarromSimBodies,
  createInitialCarromState,
  executeCarromShot,
  getCarromBaselineY,
  isCarromStrikerValid,
  stepCarromBodies,
  type CarromPuck,
  type CarromState,
} from '../shared/carromEngine.ts';
import { pickCarromBotShot } from '../shared/gameBots.ts';

export function CarromGame({ entryFee }: { entryFee: number }) {
  const { user, activeRoom, pendingInviteRoomCode, sendWs, showToast } = usePlatform();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const isCarromRoom = Boolean(activeRoom && activeRoom.gameId === 'carrom');
  const room = isCarromRoom ? activeRoom! : null;

  const [mode, setMode] = useState<PlayMode>(() =>
    isCarromRoom || pendingInviteRoomCode ? 'online' : 'bot'
  );
  const [localCarrom, setLocalCarrom] = useState<CarromState>(() => createInitialCarromState());

  useEffect(() => {
    if (isCarromRoom || pendingInviteRoomCode) {
      setMode('online');
    }
  }, [isCarromRoom, pendingInviteRoomCode]);

  const carrom: CarromState = useMemo(() => {
    if (mode === 'online' && room?.gameState && Array.isArray((room.gameState as Partial<CarromState>).pucks)) {
      return room.gameState as unknown as CarromState;
    }
    return localCarrom;
  }, [mode, room, localCarrom]);

  const myPlayer = room?.players.find((p) => p.uid === user?.uid);
  const mySeat = myPlayer?.seat ?? 0;
  const controlSeat = mode === 'online' ? mySeat : mode === 'bot' ? 0 : carrom.turnSeat;
  const flipped = mode === 'online' && Boolean(room && mySeat === 1);
  const isActive = mode === 'online' ? room?.status === 'active' : carrom.winnerSeat === null;
  const isMyTurn =
    mode === 'online'
      ? Boolean(room?.status === 'active' && mySeat === carrom.turnSeat && carrom.winnerSeat === null)
      : mode === 'bot'
        ? carrom.turnSeat === 0 && carrom.winnerSeat === null
        : carrom.winnerSeat === null;

  const [strikerX, setStrikerX] = useState(300);
  const [aimDrag, setAimDrag] = useState<{ angle: number; power: number } | null>(null);
  const [animatingShotId, setAnimatingShotId] = useState<string | null>(null);

  const animPucksRef = useRef<CarromPuck[] | null>(null);
  const animStrikerRef = useRef<{ x: number; y: number; visible: boolean } | null>(null);
  const lastPlayedShotIdRef = useRef<string | null>(null);

  // Trigger smooth 60fps replay when a new shot arrives (online or local)
  useEffect(() => {
    const shot = carrom.lastShot;
    if (!shot || shot.id === lastPlayedShotIdRef.current) return;
    lastPlayedShotIdRef.current = shot.id;
    setAnimatingShotId(shot.id);

    const bodies = createCarromSimBodies(shot.prePucks, shot.seat, shot.strikerX, shot.angle, shot.power);
    let raf = 0;

    const tick = () => {
      const stepRes = stepCarromBodies(bodies);
      if (stepRes.pocketedNow.length > 0) {
        soundFx.playCoin();
      }
      animPucksRef.current = bodies
        .filter((b) => b.color !== 'striker')
        .map((b) => ({
          id: b.id,
          color: b.color as CarromPuck['color'],
          x: b.x,
          y: b.y,
          vx: 0,
          vy: 0,
          pocketed: b.pocketed,
        }));
      const st = bodies.find((b) => b.color === 'striker');
      animStrikerRef.current = st ? { x: st.x, y: st.y, visible: !st.pocketed } : null;

      if (stepRes.anyMoving) {
        raf = requestAnimationFrame(tick);
      } else {
        animPucksRef.current = null;
        animStrikerRef.current = null;
        setAnimatingShotId(null);
      }
    };
    soundFx.playClick();
    raf = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(raf);
  }, [carrom.lastShot]);

  // Bot automated striker shot after previous animation settles
  useEffect(() => {
    if (mode !== 'bot' || localCarrom.winnerSeat !== null || localCarrom.turnSeat !== 1 || animatingShotId) {
      return;
    }
    const timer = setTimeout(() => {
      const shot = pickCarromBotShot(localCarrom, 1);
      const res = executeCarromShot(
        localCarrom,
        1,
        shot.strikerX,
        shot.angle,
        shot.power,
        `cbot_${Date.now()}_${localCarrom.shotCount + 1}`
      );
      if (res.ok && res.state) {
        setLocalCarrom(res.state);
      }
    }, 650);
    return () => clearTimeout(timer);
  }, [mode, localCarrom, animatingShotId]);

  const activeSeat = carrom.turnSeat;
  const activeBaselineY = getCarromBaselineY(activeSeat);
  const validPlacement = isCarromStrikerValid(carrom.pucks, controlSeat, strikerX);

  // Canvas rendering loop
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.clearRect(0, 0, CARROM_BOARD_SIZE, CARROM_BOARD_SIZE);

      if (flipped) {
        ctx.translate(CARROM_BOARD_SIZE, CARROM_BOARD_SIZE);
        ctx.rotate(Math.PI);
      }

      // Outer teak wooden border
      ctx.fillStyle = '#4c2411';
      ctx.fillRect(0, 0, CARROM_BOARD_SIZE, CARROM_BOARD_SIZE);
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, CARROM_BOARD_SIZE - 3, CARROM_BOARD_SIZE - 3);

      // Playable wood surface
      const pad = CARROM_WALL;
      const playSize = CARROM_BOARD_SIZE - pad * 2;
      ctx.fillStyle = '#f3e1bd';
      ctx.fillRect(pad, pad, playSize, playSize);
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2;
      ctx.strokeRect(pad, pad, playSize, playSize);

      // Center decorative star circle
      ctx.save();
      ctx.translate(300, 300);
      ctx.beginPath();
      ctx.arc(0, 0, 74, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(180, 83, 9, 0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(220, 38, 38, 0.2)';
      ctx.fill();
      ctx.strokeStyle = '#b91c1c';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      for (let i = 0; i < 8; i++) {
        ctx.rotate(Math.PI / 4);
        ctx.beginPath();
        ctx.moveTo(0, -18);
        ctx.lineTo(7, -64);
        ctx.lineTo(0, -74);
        ctx.lineTo(-7, -64);
        ctx.closePath();
        ctx.fillStyle = i % 2 === 0 ? 'rgba(16, 185, 129, 0.25)' : 'rgba(180, 83, 9, 0.25)';
        ctx.fill();
      }
      ctx.restore();

      const drawBaseline = (y: number, highlight: boolean) => {
        ctx.strokeStyle = highlight ? '#059669' : 'rgba(120, 53, 15, 0.55)';
        ctx.lineWidth = highlight ? 2.4 : 1.6;
        ctx.beginPath();
        ctx.moveTo(CARROM_BASELINE_MIN_X, y - 13);
        ctx.lineTo(CARROM_BASELINE_MAX_X, y - 13);
        ctx.moveTo(CARROM_BASELINE_MIN_X, y + 13);
        ctx.lineTo(CARROM_BASELINE_MAX_X, y + 13);
        ctx.stroke();
        for (const endX of [CARROM_BASELINE_MIN_X, CARROM_BASELINE_MAX_X]) {
          ctx.beginPath();
          ctx.arc(endX, y, 13, 0, Math.PI * 2);
          ctx.fillStyle = '#dc2626';
          ctx.fill();
          ctx.strokeStyle = '#7f1d1d';
          ctx.stroke();
        }
      };
      drawBaseline(486, activeSeat === 0 && !animatingShotId);
      drawBaseline(114, activeSeat === 1 && !animatingShotId);

      // Foul diagonal arrows
      ctx.strokeStyle = 'rgba(120, 53, 15, 0.45)';
      ctx.lineWidth = 1.6;
      for (const [sx, sy, ex, ey] of [
        [155, 155, 86, 86],
        [445, 155, 514, 86],
        [155, 445, 86, 514],
        [445, 445, 514, 514],
      ]) {
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }

      // Corner Pockets
      for (const p of CARROM_POCKETS) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, CARROM_POCKET_R, 0, Math.PI * 2);
        ctx.fillStyle = '#090d16';
        ctx.fill();
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      // Draw Pucks
      const pucksToDraw = animPucksRef.current || carrom.pucks;
      for (const p of pucksToDraw) {
        if (p.pocketed) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, CARROM_COIN_R, 0, Math.PI * 2);
        if (p.color === 'white') {
          ctx.fillStyle = '#fffbeb';
          ctx.strokeStyle = '#b45309';
        } else if (p.color === 'black') {
          ctx.fillStyle = '#1e293b';
          ctx.strokeStyle = '#64748b';
        } else {
          ctx.fillStyle = '#e11d48';
          ctx.strokeStyle = '#fda4af';
        }
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(p.x, p.y, CARROM_COIN_R * 0.56, 0, Math.PI * 2);
        ctx.strokeStyle = p.color === 'white' ? 'rgba(180,83,9,0.45)' : 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }

      // Draw Striker & Aim Slingshot
      const animSt = animStrikerRef.current;
      const sx = animSt ? animSt.x : isMyTurn ? strikerX : 300;
      const sy = animSt ? animSt.y : activeBaselineY;
      const showStriker = animSt ? animSt.visible : carrom.winnerSeat === null;

      if (showStriker) {
        if (aimDrag && isMyTurn && !animatingShotId) {
          ctx.save();
          ctx.setLineDash([7, 7]);
          ctx.strokeStyle = '#059669';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + Math.cos(aimDrag.angle) * (130 + aimDrag.power * 210), sy + Math.sin(aimDrag.angle) * (130 + aimDrag.power * 210));
          ctx.stroke();
          ctx.restore();

          ctx.beginPath();
          ctx.arc(sx, sy, CARROM_STRIKER_R + aimDrag.power * 52, 0, Math.PI * 2);
          ctx.strokeStyle = aimDrag.power > 0.7 ? '#f59e0b' : '#10b981';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(sx, sy, CARROM_STRIKER_R, 0, Math.PI * 2);
        ctx.fillStyle = isMyTurn && !validPlacement && !animatingShotId ? '#fca5a5' : '#10b981';
        ctx.fill();
        ctx.strokeStyle = isMyTurn && !validPlacement && !animatingShotId ? '#dc2626' : '#ecfdf5';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(sx, sy, CARROM_STRIKER_R * 0.48, 0, Math.PI * 2);
        ctx.fillStyle = '#fbbf24';
        ctx.fill();
      }

      ctx.restore();
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [carrom, flipped, isMyTurn, strikerX, activeBaselineY, activeSeat, aimDrag, animatingShotId, validPlacement]);

  const toCanonicalPoint = (clientX: number, clientY: number): { x: number; y: number } => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 300, y: 300 };
    const rect = canvas.getBoundingClientRect();
    let x = ((clientX - rect.left) / rect.width) * CARROM_BOARD_SIZE;
    let y = ((clientY - rect.top) / rect.height) * CARROM_BOARD_SIZE;
    if (flipped) {
      x = CARROM_BOARD_SIZE - x;
      y = CARROM_BOARD_SIZE - y;
    }
    return { x, y };
  };

  const restartLocalCarrom = () => {
    lastPlayedShotIdRef.current = null;
    animPucksRef.current = null;
    animStrikerRef.current = null;
    setAnimatingShotId(null);
    setAimDrag(null);
    setStrikerX(300);
    setLocalCarrom(createInitialCarromState());
    soundFx.playClick();
  };

  const handleModeChange = (next: PlayMode) => {
    setMode(next);
    if (next !== 'online') {
      restartLocalCarrom();
    }
  };

  const dispatchShot = (angle: number, power: number) => {
    if (mode === 'online') {
      if (!room) return;
      sendWs('carrom:shoot', {
        roomCode: room.roomCode,
        strikerX,
        angle,
        power,
      });
    } else {
      const res = executeCarromShot(
        localCarrom,
        controlSeat,
        strikerX,
        angle,
        power,
        `clocal_${Date.now()}_${localCarrom.shotCount + 1}`
      );
      if (res.ok && res.state) {
        setLocalCarrom(res.state);
      } else if (res.error) {
        showToast(res.error, 'error');
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode === 'online' && !room) {
      showToast('Create or join a Room Code to play online Carrom.', 'info');
      return;
    }
    if (!isMyTurn || animatingShotId) return;
    if (!validPlacement) {
      showToast('Move the striker slider to an unobstructed spot on your baseline.', 'error');
      return;
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unsupported in WebView
    }
    const pt = toCanonicalPoint(e.clientX, e.clientY);
    const dx = pt.x - strikerX;
    const dy = pt.y - getCarromBaselineY(controlSeat);
    const dist = Math.hypot(dx, dy);
    if (dist <= 95) {
      setAimDrag({
        angle: controlSeat === 0 ? -Math.PI / 2 : Math.PI / 2,
        power: 0.35,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!aimDrag || !isMyTurn || animatingShotId) return;
    const pt = toCanonicalPoint(e.clientX, e.clientY);
    const sy = getCarromBaselineY(controlSeat);
    const pullDx = strikerX - pt.x;
    const pullDy = sy - pt.y;
    const dist = Math.hypot(pullDx, pullDy);
    if (dist < 10) return;
    const angle = Math.atan2(pullDy, pullDx);
    const power = Math.max(0.12, Math.min(1.0, dist / 120));
    setAimDrag({ angle, power });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!aimDrag || !isMyTurn || animatingShotId) {
      setAimDrag(null);
      return;
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    const shot = aimDrag;
    setAimDrag(null);
    dispatchShot(shot.angle, shot.power);
  };

  const whiteLeft = carrom.pucks.filter((p) => p.color === 'white' && !p.pocketed).length;
  const blackLeft = carrom.pucks.filter((p) => p.color === 'black' && !p.pocketed).length;

  const seatLabels: [string, string] =
    mode === 'online'
      ? [
          `${room?.players[0]?.displayName || 'Seat 1'}${room?.players[0]?.uid === user?.uid ? ' (You)' : ''}`,
          `${room?.players[1]?.displayName || 'Seat 2'}${room?.players[1]?.uid === user?.uid ? ' (You)' : ''}`,
        ]
      : mode === 'bot'
        ? [`${user?.displayName || 'You'}`, 'Carrom Bot (AI)']
        : ['Player 1 (Bottom)', 'Player 2 (Top)'];

  return (
    <div>
      <GamePlayModeBar
        mode={mode}
        onModeChange={handleModeChange}
        onRestartLocal={restartLocalCarrom}
        onlineLabel="2P Online (Room Code)"
        offlineLabel="2P Offline Pass & Play"
      />

      {mode === 'online' && (
        <MultiplayerRoomBar
          gameId="carrom"
          entryFee={entryFee}
          playerCount={2}
          stakeOptions={[0, 25, 50, 100, 250, 500]}
          allowPractice={false}
          requireCoins={false}
        />
      )}

      <div className="flex flex-col items-start gap-6 lg:flex-row">
        {/* Square Carrom Canvas */}
        <div className="w-full max-w-[540px] shrink-0 space-y-3 rounded-2xl border border-emerald-900/60 bg-[#091c13] p-3.5 shadow-xl">
          <canvas
            ref={canvasRef}
            width={CARROM_BOARD_SIZE}
            height={CARROM_BOARD_SIZE}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={() => setAimDrag(null)}
            className="aspect-square w-full touch-none select-none cursor-crosshair rounded-xl"
          />

          {/* Striker Baseline Slider */}
          <div className="rounded-xl border border-emerald-900/60 bg-[#05120c] px-4 py-3">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-300">
                <Crosshair className="h-3.5 w-3.5" />
                Position Striker on {controlSeat === 0 ? 'Bottom' : 'Top'} Baseline
              </span>
              <span className={`font-mono text-[11px] ${validPlacement ? 'text-emerald-400' : 'text-rose-400'}`}>
                {validPlacement ? 'Clear Spot' : 'Blocked by Coin'}
              </span>
            </div>
            <input
              type="range"
              min={CARROM_BASELINE_MIN_X}
              max={CARROM_BASELINE_MAX_X}
              value={flipped ? CARROM_BOARD_SIZE - strikerX : strikerX}
              disabled={!isMyTurn || Boolean(animatingShotId)}
              onChange={(e) => {
                const raw = Number(e.target.value);
                setStrikerX(flipped ? CARROM_BOARD_SIZE - raw : raw);
              }}
              className="mt-2 w-full accent-emerald-400 disabled:opacity-40"
            />
          </div>
        </div>

        {/* Match HUD */}
        <div className="w-full flex-1 space-y-4">
          <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-emerald-400" />
                <span className="font-display text-sm font-bold text-white">
                  {mode === 'online'
                    ? room
                      ? `Room ${room.roomCode}`
                      : 'Online Carrom'
                    : mode === 'bot'
                      ? 'Carrom vs Bot (Free)'
                      : '2P Offline Carrom (Free)'}
                </span>
              </div>
              <span
                className={`rounded-md px-2.5 py-1 font-mono text-xs font-semibold ${
                  carrom.winnerSeat !== null
                    ? 'bg-amber-400/20 text-amber-300'
                    : isMyTurn
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-[#05120c] text-slate-300'
                }`}
              >
                {carrom.winnerSeat !== null
                  ? 'MATCH FINISHED'
                  : animatingShotId
                    ? 'STRIKER IN MOTION'
                    : mode === 'offline'
                      ? `${carrom.turnSeat === 0 ? 'PLAYER 1' : 'PLAYER 2'} SHOT`
                      : isMyTurn
                        ? 'YOUR SHOT'
                        : mode === 'online' && room?.status === 'waiting'
                          ? 'WAITING FOR OPPONENT'
                          : mode === 'bot'
                            ? 'BOT AIMING'
                            : 'OPPONENT TURN'}
              </span>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {[0, 1].map((seatIdx) => {
                const isTurn = isActive && carrom.turnSeat === seatIdx && carrom.winnerSeat === null;
                const coinLabel = seatIdx === 0 ? 'White Coins' : 'Black Coins';
                const remaining = seatIdx === 0 ? whiteLeft : blackLeft;
                return (
                  <div
                    key={seatIdx}
                    className={`rounded-lg border p-3.5 text-xs ${
                      isTurn ? 'border-emerald-400 bg-emerald-500/10' : 'border-emerald-900/60 bg-[#05120c]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{seatLabels[seatIdx]}</span>
                      {carrom.winnerSeat === seatIdx && <Crown className="h-4 w-4 text-amber-300" />}
                    </div>
                    <p className="mt-1 text-slate-400">{coinLabel} · {9 - remaining}/9 pocketed</p>
                    <p className="mt-1 font-mono font-bold text-amber-300">Score: {carrom.scores[seatIdx]}</p>
                  </div>
                );
              })}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-900/60 bg-[#05120c] px-3 py-2 text-xs">
              <span className="text-slate-200">{carrom.lastEvent}</span>
              <span className="font-mono text-rose-300">
                Queen: {carrom.queenStatus.replace('_', ' ')}
              </span>
            </div>

            {isMyTurn && validPlacement && !animatingShotId && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-900/60 pt-3 text-xs text-slate-300">
                <span>Drag back from the green Striker to aim &amp; shoot, or quick-shoot ahead:</span>
                <button
                  type="button"
                  onClick={() => dispatchShot(controlSeat === 0 ? -Math.PI / 2 : Math.PI / 2, 0.85)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  <RotateCw className="h-3.5 w-3.5" /> Quick Straight Shot
                </button>
              </div>
            )}

            {mode !== 'online' && carrom.winnerSeat !== null && (
              <div className="mt-3 border-t border-emerald-900/60 pt-3">
                <button
                  type="button"
                  onClick={restartLocalCarrom}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Play Again
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
