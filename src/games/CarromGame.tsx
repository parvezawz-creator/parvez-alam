import { useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Crosshair, RotateCw, Users } from 'lucide-react';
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
  getCarromBaselineY,
  isCarromStrikerValid,
  stepCarromBodies,
  type CarromPuck,
  type CarromState,
} from '../shared/carromEngine.ts';

export function CarromGame({ entryFee }: { entryFee: number }) {
  const { user, activeRoom, sendWs, showToast } = usePlatform();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const isCarromRoom = Boolean(activeRoom && activeRoom.gameId === 'carrom');
  const room = isCarromRoom ? activeRoom! : null;

  const carrom: CarromState = useMemo(() => {
    if (room?.gameState && Array.isArray((room.gameState as Partial<CarromState>).pucks)) {
      return room.gameState as unknown as CarromState;
    }
    return createInitialCarromState();
  }, [room]);

  const myPlayer = room?.players.find((p) => p.uid === user?.uid);
  const mySeat = myPlayer?.seat ?? 0;
  const flipped = Boolean(room && mySeat === 1);
  const isActive = room?.status === 'active';
  const isMyTurn = isActive && mySeat === carrom.turnSeat && carrom.winnerSeat === null;

  const [strikerX, setStrikerX] = useState(300);
  const [aimDrag, setAimDrag] = useState<{ angle: number; power: number } | null>(null);
  const [animatingShotId, setAnimatingShotId] = useState<string | null>(null);

  const animPucksRef = useRef<CarromPuck[] | null>(null);
  const animStrikerRef = useRef<{ x: number; y: number; visible: boolean } | null>(null);
  const lastPlayedShotIdRef = useRef<string | null>(null);

  // Trigger smooth 60fps replay when server sends a new shot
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

  const activeSeat = carrom.turnSeat;
  const activeBaselineY = getCarromBaselineY(activeSeat);
  const validPlacement = isCarromStrikerValid(carrom.pucks, mySeat, strikerX);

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

      // Baselines (Top & Bottom + Left/Right decorative lines)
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

      // Foul diagonal arrows toward corner pockets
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

      // Draw Carrom Pucks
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

        // Inner ring detail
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
          // Dotted forward aim path
          ctx.save();
          ctx.setLineDash([7, 7]);
          ctx.strokeStyle = '#059669';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + Math.cos(aimDrag.angle) * (130 + aimDrag.power * 210), sy + Math.sin(aimDrag.angle) * (130 + aimDrag.power * 210));
          ctx.stroke();
          ctx.restore();

          // Power pull ring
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

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!room) {
      showToast('Create or join a coin room code to play Carrom.', 'info');
      return;
    }
    if (!isMyTurn || animatingShotId) return;
    if (!validPlacement) {
      showToast('Move the striker slider to an unobstructed spot on your baseline.', 'error');
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toCanonicalPoint(e.clientX, e.clientY);
    const dx = pt.x - strikerX;
    const dy = pt.y - getCarromBaselineY(mySeat);
    const dist = Math.hypot(dx, dy);
    if (dist <= 95) {
      setAimDrag({
        angle: mySeat === 0 ? -Math.PI / 2 : Math.PI / 2,
        power: 0.35,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!aimDrag || !isMyTurn || animatingShotId) return;
    const pt = toCanonicalPoint(e.clientX, e.clientY);
    const sy = getCarromBaselineY(mySeat);
    // Slingshot: pulling back aims forward (opposite of drag vector)
    const pullDx = strikerX - pt.x;
    const pullDy = sy - pt.y;
    const dist = Math.hypot(pullDx, pullDy);
    if (dist < 10) return;
    const angle = Math.atan2(pullDy, pullDx);
    const power = Math.max(0.12, Math.min(1.0, dist / 120));
    setAimDrag({ angle, power });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!aimDrag || !room || !isMyTurn || animatingShotId) {
      setAimDrag(null);
      return;
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const shot = aimDrag;
    setAimDrag(null);
    sendWs('carrom:shoot', {
      roomCode: room.roomCode,
      strikerX,
      angle: shot.angle,
      power: shot.power,
    });
  };

  const whiteLeft = carrom.pucks.filter((p) => p.color === 'white' && !p.pocketed).length;
  const blackLeft = carrom.pucks.filter((p) => p.color === 'black' && !p.pocketed).length;

  return (
    <div>
      <MultiplayerRoomBar
        gameId="carrom"
        entryFee={entryFee}
        playerCount={2}
        stakeOptions={[25, 50, 100, 250, 500]}
        allowPractice={false}
        requireCoins={true}
      />

      {!room && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-800/60 bg-[#091c13] px-4 py-3 text-xs text-slate-300">
          <span>
            <strong className="text-emerald-300">Real Player vs Player Carrom:</strong> Slide striker on your baseline, drag back from striker to aim &amp; release to shoot. No bots!
          </span>
          <span className="font-mono text-amber-300">90% Pot Winner</span>
        </div>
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
            className="aspect-square w-full touch-none cursor-crosshair rounded-xl"
          />

          {/* Striker Baseline Slider */}
          <div className="rounded-xl border border-emerald-900/60 bg-[#05120c] px-4 py-3">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-300">
                <Crosshair className="h-3.5 w-3.5" />
                Position Striker on Baseline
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
                  {room ? `Room ${room.roomCode}` : 'Carrom Table'}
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
                    : isMyTurn
                      ? 'YOUR SHOT'
                      : room?.status === 'waiting'
                        ? 'WAITING FOR OPPONENT'
                        : 'OPPONENT TURN'}
              </span>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {[0, 1].map((seatIdx) => {
                const p = room?.players[seatIdx];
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
                      <span className="font-semibold text-white">
                        {p ? p.displayName : `Seat ${seatIdx + 1}`}
                        {p?.uid === user?.uid ? ' (You)' : ''}
                      </span>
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
                <span>Drag back from the green Striker to aim &amp; shoot, or quick-shoot straight ahead:</span>
                <button
                  type="button"
                  onClick={() => {
                    if (!room) return;
                    sendWs('carrom:shoot', {
                      roomCode: room.roomCode,
                      strikerX,
                      angle: mySeat === 0 ? -Math.PI / 2 : Math.PI / 2,
                      power: 0.85,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  <RotateCw className="h-3.5 w-3.5" /> Quick Straight Shot
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
